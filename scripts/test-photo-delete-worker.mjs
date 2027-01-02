#!/usr/bin/env node
/**
 * Cloudinary photo-delete sweep tests.
 *
 * The app queues replaced/removed public_ids in RTDB; the cron Worker deletes
 * them with its API secret. These tests exercise the whole sweep with a mocked
 * fetch (OAuth, RTDB read/delete, Cloudinary destroy) including poisoned queue
 * entries and retries.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const worker = await import(pathToFileURL(resolve('push-worker/worker.js')).href);
const { sweepPhotoDeletes, probeCloudinaryDelete, _resetTokenCache } = worker;

let pass = 0, fail = 0;
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok    ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '\n          ' + extra : '')); }
};

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const env = {
  DATABASE_URL: 'https://c24o-c038b-default-rtdb.firebaseio.com',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
    client_email: 'test@c24o-c038b.iam.gserviceaccount.com',
    private_key: privateKey,
    project_id: 'c24o-c038b',
  }),
  CLOUDINARY_API_KEY: '874813415147829',
  CLOUDINARY_API_SECRET: 'not-a-real-secret-in-a-test',
};

const jsonRes = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const makeFetch = (queue, { destroyResult = () => jsonRes({ result: 'ok' }), failDestroy = false, jobs = {} } = {}) => {
  const calls = [];
  const impl = async (url, opts = {}) => {
    const u = String(url);
    calls.push({ url: u, opts });
    if (u === 'https://oauth2.googleapis.com/token') return jsonRes({ access_token: 'fake-token' });
    if (u.endsWith('/shops.json?shallow=true')) return jsonRes({ mobifixer: true });
    if (u.includes('/shops/mobifixer/photoDeleteQueue.json')) {
      if (!u.includes('orderBy=') || !u.includes('limitToFirst=50')) {
        return jsonRes({ error: 'orderBy must be defined when other query parameters are defined' }, 400);
      }
      return jsonRes(queue);
    }
    if (u.includes('/photoDeleteQueue/') && opts.method === 'DELETE') return jsonRes(null);
    const jobMatch = u.match(/\/shops\/mobifixer\/service\/(\d+)\.json/);
    if (jobMatch) return jsonRes(jobs[jobMatch[1]] || null);
    if (u.endsWith('/image/destroy')) {
      if (failDestroy) throw new Error('network down');
      const id = new URLSearchParams(opts.body).get('public_id');
      return destroyResult(id);
    }
    throw new Error('unexpected fetch: ' + u + ' ' + opts.method);
  };
  return { impl, calls };
};

const destroyed = (calls) => calls.filter(c => c.url.endsWith('/image/destroy'));
const deletedQueue = (calls) => calls.filter(c => c.url.includes('/photoDeleteQueue/') && c.opts.method === 'DELETE');

console.log('\nCloudinary delete sweep');
{
  _resetTokenCache();
  const q = { a: { publicId: 'mobifixer/service/old1' }, b: { publicId: 'mobifixer/service/old2' } };
  const { impl, calls } = makeFetch(q);
  const out = await sweepPhotoDeletes(env, impl);
  ck('deletes every queued photo', out.deleted === 2 && out.queued === 2);
  ck('sends Basic auth with the API key + secret',
     destroyed(calls).every(c => c.opts.headers.Authorization === 'Basic ' + btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`)));
  ck('passes the public_id and invalidates the CDN',
     new URLSearchParams(destroyed(calls)[0].opts.body).get('public_id') === 'mobifixer/service/old1'
     && new URLSearchParams(destroyed(calls)[0].opts.body).get('invalidate') === 'true');
  ck('clears the queue entries after success', deletedQueue(calls).length === 2);
}

console.log('\n"not found" still clears the queue');
{
  _resetTokenCache();
  const { impl, calls } = makeFetch({ a: { publicId: 'mobifixer/service/already-gone' } },
    { destroyResult: () => jsonRes({ result: 'not found' }) });
  const out = await sweepPhotoDeletes(env, impl);
  ck('treats not found as deleted', out.deleted === 1 && deletedQueue(calls).length === 1);
}

console.log('\nPoisoned or malformed queue entries');
{
  _resetTokenCache();
  const q = {
    a: { publicId: 'someone-elses/folder/photo' },
    b: { publicId: 'mobifixer/service/../../other/a' },
    c: { publicId: 'javascript:alert(1)' },
    d: { noPublicId: true },
    e: null,
  };
  const { impl, calls } = makeFetch(q);
  const out = await sweepPhotoDeletes(env, impl);
  ck('never calls Cloudinary for anything outside mobifixer/service', destroyed(calls).length === 0);
  ck('drops them from the queue', out.rejected === 5 && deletedQueue(calls).length === 5);
}

console.log('\nNever deletes a photo still referenced by a saved job');
{
  _resetTokenCache();
  const q = {
    a: { publicId: 'mobifixer/service/still-used', sn: 42, createdAt: 1 },
    b: { publicId: 'mobifixer/service/now-unused', sn: 43, createdAt: 2 },
  };
  const jobs = {
    42: { devices: [{ photos: [{ url: 'https://x/still-used', publicId: 'mobifixer/service/still-used' }] }] },
    43: { devices: [{ photos: [{ url: 'https://x/replacement', publicId: 'mobifixer/service/replacement' }] }] },
  };
  const { impl, calls } = makeFetch(q, { jobs });
  const out = await sweepPhotoDeletes(env, impl);
  ck('skips the publicId still present in the saved job', out.skipped === 1 && out.deleted === 1);
  ck('only calls destroy for the unreferenced photo',
     destroyed(calls).length === 1
     && new URLSearchParams(destroyed(calls)[0].opts.body).get('public_id') === 'mobifixer/service/now-unused');
  ck('clears both queue entries', deletedQueue(calls).length === 2);
}

console.log('\nFailures keep the queue item for retry');
{
  _resetTokenCache();
  const { impl, calls } = makeFetch({ a: { publicId: 'mobifixer/service/retry-me' } },
    { destroyResult: () => jsonRes({ error: { message: 'temporarily unavailable' } }, 503) });
  const out = await sweepPhotoDeletes(env, impl);
  ck('counts the failure', out.failed === 1 && out.deleted === 0);
  ck('keeps the queue entry', deletedQueue(calls).length === 0);
}
{
  _resetTokenCache();
  const { impl, calls } = makeFetch({ a: { publicId: 'mobifixer/service/offline' } }, { failDestroy: true });
  const out = await sweepPhotoDeletes(env, impl);
  ck('survives a network error', out.failed === 1 && deletedQueue(calls).length === 0);
}

console.log('\nOne bad shop does not block the rest');
{
  _resetTokenCache();
  const impl = async (url, opts = {}) => {
    const u = String(url);
    if (u === 'https://oauth2.googleapis.com/token') return jsonRes({ access_token: 'fake-token' });
    if (u.endsWith('/shops.json?shallow=true')) return jsonRes({ broken: true, good: true });
    if (u.includes('/shops/broken/photoDeleteQueue.json')) return jsonRes({ error: 'bad node' }, 400);
    if (u.includes('/shops/good/photoDeleteQueue.json')) return jsonRes({ a: { publicId: 'mobifixer/service/good1' } });
    if (u.includes('/photoDeleteQueue/') && opts.method === 'DELETE') return jsonRes(null);
    if (u.endsWith('/image/destroy')) return jsonRes({ result: 'ok' });
    throw new Error('unexpected fetch: ' + u);
  };
  const out = await sweepPhotoDeletes(env, impl);
  ck('counts the bad shop read as an error', out.errors === 1);
  ck('still deletes the other shop\'s queued photo', out.deleted === 1 && out.queued === 1);
}

console.log('\nMissing configuration');
{
  _resetTokenCache();
  const out = await sweepPhotoDeletes({ ...env, CLOUDINARY_API_SECRET: '' }, async () => { throw new Error('should not fetch'); });
  ck('does nothing when secrets are absent', out.configured === false && out.queued === 0);
}

console.log('\nHealth probe');
{
  const src = readFileSync('push-worker/worker.js', 'utf8');
  ck('sweep calls sweepPhotoDeletes', /out\.photoDeletes = await sweepPhotoDeletes\(env\)/.test(src));

  const makeProbeFetch = ({ exists = true, destroyResult, uploadOk = true } = {}) => {
    const calls = [];
    const impl = async (url, opts = {}) => {
      const u = String(url);
      calls.push({ url: u, opts });
      if (u.endsWith('/image/upload')) {
        if (!uploadOk) return jsonRes({ error: { message: 'upload forbidden' } }, 403);
        return jsonRes({ public_id: 'mobifixer/service/__health_probe__' });
      }
      if (u.endsWith('/image/destroy')) {
        const id = new URLSearchParams(opts.body).get('public_id');
        if (id !== 'mobifixer/service/__health_probe__') throw new Error('wrong probe id');
        if (typeof destroyResult === 'function') return destroyResult();
        if (destroyResult) return destroyResult;
        if (!exists) return jsonRes({ result: 'not found' });
        return jsonRes({ result: 'ok' });
      }
      throw new Error('unexpected fetch: ' + u);
    };
    return { impl, calls };
  };

  // The bug this replaces: destroy("nonexistent") returns 200 "not found"
  // BEFORE Cloudinary checks delete permission, so /health said canDelete:true
  // while every real replacement photo failed with 403 actions=["delete"].
  const denied = makeProbeFetch({ destroyResult: () => jsonRes({ error: { message:
    'Request forbidden due to missing permissions (actions=["delete"])' } }, 403) });
  const deniedOut = await probeCloudinaryDelete(env, denied.impl);
  ck('detects missing delete permission on an existing sentinel',
     deniedOut.canDelete === false && /delete/.test(deniedOut.result));

  const deniedAbsent = makeProbeFetch({ exists: false, destroyResult: (() => {
    let n = 0;
    return () => ++n === 1 ? jsonRes({ result: 'not found' })
      : jsonRes({ error: { message: 'missing delete permission' } }, 403);
  })() });
  const deniedAbsentOut = await probeCloudinaryDelete(env, deniedAbsent.impl);
  ck('recreates the sentinel and still catches missing permission',
     deniedAbsentOut.canDelete === false && deniedAbsentOut.sentinelCreated === true);

  const working = makeProbeFetch({ exists: false, destroyResult: (() => {
    let n = 0;
    return () => ++n === 1 ? jsonRes({ result: 'not found' }) : jsonRes({ result: 'ok' });
  })() });
  const workingOut = await probeCloudinaryDelete(env, working.impl);
  ck('reports canDelete when the sentinel is really deleted',
     workingOut.canDelete === true && workingOut.sentinelCreated === true
     && working.calls.filter(c => c.url.endsWith('/image/destroy')).length === 2);

  const existing = makeProbeFetch({ destroyResult: () => jsonRes({ result: 'ok' }) });
  const existingOut = await probeCloudinaryDelete(env, existing.impl);
  ck('deletes an existing sentinel without an upload',
     existingOut.canDelete === true && !existing.calls.some(c => c.url.endsWith('/image/upload')));

  const badKey = makeProbeFetch({ destroyResult: () =>
    jsonRes({ error: { message: 'Invalid API key or secret' } }, 401) });
  const badKeyOut = await probeCloudinaryDelete(env, badKey.impl);
  ck('reports bad credentials as unauthenticated',
     badKeyOut.authenticated === false && badKeyOut.canDelete === false);

  const unconfigured = await probeCloudinaryDelete({ ...env, CLOUDINARY_API_SECRET: '' },
    async () => { throw new Error('should not fetch'); });
  ck('does nothing when secrets are absent', unconfigured.configured === false);
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
