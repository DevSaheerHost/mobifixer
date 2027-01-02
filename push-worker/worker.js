/**
 * Mobifixer push sender.
 *
 * Three jobs share one cron:
 *   1. Service app reminders from shops/{shop}/reminders in PROJECT_ID.
 *   2. Cashbook staff-edit alerts from users/{shop}/pushQueue in the separate
 *      Cashbook Firebase project (CASHBOOK_PROJECT_ID).
 *   3. Cloudinary photo deletions from shops/{shop}/photoDeleteQueue in PROJECT_ID.
 *
 * FCM does not schedule anything, so something has to wake at the due time,
 * find what is due and send it. That is this Worker, on a cron trigger.
 *
 * Secrets (never in this repo):
 *   FIREBASE_SERVICE_ACCOUNT   the service app's service account JSON
 *   CASHBOOK_SERVICE_ACCOUNT   optional; the Cashbook project's service account
 *   CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET   optional; delete replaced
 *     device photos from the mobifixer/service folder
 * Vars (wrangler.toml):
 *   PROJECT_ID, DATABASE_URL
 *   CASHBOOK_PROJECT_ID, CASHBOOK_DATABASE_URL
 */

const SCOPES = [
  'https://www.googleapis.com/auth/firebase.messaging',
  'https://www.googleapis.com/auth/firebase.database',
  'https://www.googleapis.com/auth/userinfo.email'
].join(' ');

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const pemToArrayBuffer = (pem) => {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
};

// Google's token is good for an hour, but the cron runs every minute - so the
// first version signed a fresh RS256 JWT and made an OAuth round trip 60 times
// more often than it needed to. On Cloudflare's free tier CPU time per
// invocation is the tightest limit and RSA signing is the only real CPU this
// Worker does, so it is worth not repeating.
//
// Cached in a module map keyed by the service account's client_email, because
// two projects (service app + Cashbook) each mint their own token. Cached in a
// module global: a Worker isolate is reused across invocations often, but not
// guaranteed, so this is an optimisation and never a requirement. Refreshed a
// minute early to avoid racing the expiry.
const tokenCaches = new Map();

export function _resetTokenCache() { tokenCaches.clear(); }

export async function getCachedAccessToken(sa, fetchImpl = fetch, now = Date.now()) {
  const cacheKey = (sa && (sa.client_email || sa.project_id)) || 'default';
  const cached = tokenCaches.get(cacheKey);
  if (cached && cached.token && now < cached.expiresAt) return cached.token;
  const token = await getAccessToken(sa, fetchImpl);
  tokenCaches.set(cacheKey, { token, expiresAt: now + 55 * 60 * 1000 });
  return token;
}

// Parse without quoting the credential back into logs or errors. A secret set
// from a multi-line file with `wrangler secret put` is truncated to one line,
// and raw JSON.parse's SyntaxError can echo the beginning of the key.
function parseServiceAccount(raw, envName) {
  if (!raw) throw new Error(`${envName} is not set`);
  let sa;
  try { sa = JSON.parse(raw); }
  catch { throw new Error(
    `${envName} is not valid JSON (${String(raw).length} chars` +
    ' - truncated? set it with `wrangler secret put NAME < key.json`)'); }
  if (!sa.client_email || !sa.private_key) {
    throw new Error(`${envName} is missing client_email or private_key`);
  }
  return sa;
}

/** Exchange the service account for a short-lived Google OAuth token. */
export async function getAccessToken(sa, fetchImpl = fetch) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: SCOPES,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };
  const unsigned =
    b64url(new TextEncoder().encode(JSON.stringify(header))) + '.' +
    b64url(new TextEncoder().encode(JSON.stringify(claim)));

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const jwt = unsigned + '.' + b64url(sig);

  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });
  if (!res.ok) throw new Error(`oauth ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).access_token;
}

/**
 * Which reminders are due right now.
 * Pure, so it can be unit tested without a network.
 */
export function selectDue(reminders, now) {
  return Object.entries(reminders || {})
    .filter(([, r]) => r && r.fired !== true && Number(r.dueAt) > 0 && Number(r.dueAt) <= now)
    .map(([sn, r]) => ({ ...r, sn: r.sn != null ? r.sn : sn }));
}

/** The data-only payload. sw.js draws the notification from this. */
export function buildMessage(token, shop, rem, job, now) {
  const who = (job && job.name) || `#${rem.sn}`;
  const device = job && Array.isArray(job.devices) && job.devices[0] ? job.devices[0].model : '';
  const lateMin = Math.round((now - Number(rem.dueAt)) / 60000);
  const late = lateMin >= 2;
  return {
    message: {
      token,
      // Data-only. A `notification` block would make FCM's own worker draw it
      // and we would lose the icon, badge and tag.
      data: {
        title: `${late ? 'Overdue reminder' : 'Reminder'} - ${who}`,
        body: [`#${rem.sn}${device ? ' - ' + device : ''}`, late ? `Was due ${lateMin} min ago.` : '']
          .filter(Boolean).join(' '),
        tag: `mobifixer-reminder-${rem.sn}`,
        hash: '',
        shop
      },
      webpush: { headers: { Urgency: 'high', TTL: '3600' } }
    }
  };
}

/** FCM answers for a token that no longer exists; prune those. */
export function isDeadToken(status, bodyText) {
  if (status === 404) return true;
  if (status === 400 && /INVALID_ARGUMENT/.test(bodyText || '') && /token/i.test(bodyText || '')) return true;
  return /UNREGISTERED|NOT_FOUND|InvalidRegistration|NotRegistered/.test(bodyText || '');
}

const dbGet = async (env, path, token, q = '', fetchImpl = fetch) => {
  const res = await fetchImpl(`${env.DATABASE_URL}/${path}.json${q}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`db read ${path} ${res.status}`);
  return res.json();
};
const dbPatch = async (env, path, token, body, fetchImpl = fetch) => {
  await fetchImpl(`${env.DATABASE_URL}/${path}.json`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
};
const dbDelete = async (env, path, token, fetchImpl = fetch) => {
  await fetchImpl(`${env.DATABASE_URL}/${path}.json`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
};

export async function sweepReminders(env, now = Date.now()) {
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT, 'FIREBASE_SERVICE_ACCOUNT');
  const access = await getCachedAccessToken(sa, fetch, now);
  const sent = { shops: 0, due: 0, pushes: 0, pruned: 0 };

  // shallow=true returns only the shop names, so this stays tiny however
  // much data the shops hold.
  const shops = await dbGet(env, 'shops', access, '?shallow=true');
  for (const shop of Object.keys(shops || {})) {
    sent.shops++;
    const reminders = await dbGet(env, `shops/${shop}/reminders`, access);
    const due = selectDue(reminders, now);
    if (!due.length) continue;
    sent.due += due.length;

    const tokens = (await dbGet(env, `shops/${shop}/pushTokens`, access)) || {};
    const entries = Object.entries(tokens).filter(([, t]) => t && t.token);

    for (const rem of due) {
      const job = await dbGet(env, `shops/${shop}/service/${rem.sn}`, access).catch(() => null);
      for (const [id, t] of entries) {
        const res = await fetch(
          `https://fcm.googleapis.com/v1/projects/${env.PROJECT_ID}/messages:send`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${access}`, 'content-type': 'application/json' },
            body: JSON.stringify(buildMessage(t.token, shop, rem, job, now))
          }
        );
        if (res.ok) { sent.pushes++; continue; }
        const text = await res.text();
        if (isDeadToken(res.status, text)) {
          await dbDelete(env, `shops/${shop}/pushTokens/${id}`, access);
          sent.pruned++;
        } else {
          console.log(`fcm ${res.status} for ${shop}/${rem.sn}: ${text.slice(0, 160)}`);
        }
      }
      // Mark fired regardless of delivery: the in-app path will still surface
      // it, and a reminder that retries forever would become spam.
      await dbPatch(env, `shops/${shop}/reminders/${rem.sn}`, access, {
        fired: true, firedAt: now, firedBy: 'push'
      });
    }
  }
  return sent;
}

// ── Cashbook staff-edit alerts ───────────────────────────────────────────
// Cashbook lives in its own Firebase project (recat-auth-test). Owner devices
// register tokens at users/<shop>/pushTokens/<device>, and a staff edit
// appends a small note at users/<shop>/pushQueue/<id>. Both live under the
// existing /users/<shop> node so current database rules keep allowing them.
// This worker sends
// those notes and clears them, reusing the same one-minute cron.

const CASHBOOK_DEFAULT_PROJECT = 'recat-auth-test';
const CASHBOOK_DEFAULT_DATABASE = 'https://recat-auth-test-default-rtdb.firebaseio.com';

export function selectCashbookNotifications(queue) {
  return Object.entries(queue || {})
    .filter(([, n]) => n && typeof n === 'object')
    .map(([id, n]) => ({ ...n, id }))
    .sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
}

/** Data-only FCM payload for a staff edit; cashbook/sw.js draws it. */
export function buildCashbookMessage(token, shop, note) {
  const editor = String((note && note.editor) || 'Staff').trim() || 'Staff';
  const type = String((note && note.entryType) || '').toUpperCase();
  const date = String((note && note.dateISO) || '');
  const changes = String((note && note.changes) || '').trim();
  const reason = String((note && note.reason) || '').trim();

  const head = [type, date].filter(Boolean).join(' ');
  const body = [
    head,
    changes,
    reason ? `Reason: ${reason}` : '',
  ].filter(Boolean).join(' • ') || `Entry edited by ${editor}`;

  const rawTag = `cashbook-edit-${shop}-${note?.dateISO || 'day'}-${note?.entryType || 'entry'}-${note?.entryKey || note?.id || note?.at || 'edit'}`;
  const tag = rawTag.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);

  return {
    message: {
      token,
      data: {
        title: `Cashbook edit by ${editor}`,
        body: body.slice(0, 240),
        tag,
        hash: '#home',
        shop: String(shop || ''),
        kind: 'cashbook-edit',
      },
      webpush: { headers: { Urgency: 'high', TTL: '3600' } },
    },
  };
}

/**
 * Send queued Cashbook edit alerts to each shop's owner devices.
 * The service account must be for the Cashbook Firebase project.
 */
export async function sweepCashbook(env, now = Date.now()) {
  const sa = parseServiceAccount(env.CASHBOOK_SERVICE_ACCOUNT, 'CASHBOOK_SERVICE_ACCOUNT');
  const projectId = env.CASHBOOK_PROJECT_ID || CASHBOOK_DEFAULT_PROJECT;
  const databaseUrl = String(env.CASHBOOK_DATABASE_URL || CASHBOOK_DEFAULT_DATABASE).replace(/\/+$/, '');
  const cbEnv = { ...env, DATABASE_URL: databaseUrl };
  const access = await getCachedAccessToken(sa, fetch, now);
  const sent = { shops: 0, queued: 0, pushes: 0, pruned: 0 };

  // Shallow shop list first, then the queue per user record. The queue and
  // tokens live under /users/<shop>, the path the app already writes to.
  const shops = await dbGet(cbEnv, 'users', access, '?shallow=true');
  for (const shop of Object.keys(shops || {})) {
    sent.shops++;
    const queue = await dbGet(cbEnv, `users/${shop}/pushQueue`, access);
    const notes = selectCashbookNotifications(queue);
    if (!notes.length) continue;
    sent.queued += notes.length;

    const tokens = (await dbGet(cbEnv, `users/${shop}/pushTokens`, access)) || {};
    // Only owner devices are eligible; staff sessions never register a token.
    let owners = Object.entries(tokens).filter(([, t]) => t && t.token && t.role === 'owner');

    for (const note of notes) {
      for (const [id, t] of owners) {
        const res = await fetch(
          `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${access}`, 'content-type': 'application/json' },
            body: JSON.stringify(buildCashbookMessage(t.token, shop, note)),
          }
        );
        if (res.ok) { sent.pushes++; continue; }
        const text = await res.text();
        if (isDeadToken(res.status, text)) {
          await dbDelete(cbEnv, `users/${shop}/pushTokens/${id}`, access);
          sent.pruned++;
          owners = owners.filter(([ownerId]) => ownerId !== id);
        } else {
          console.log(`fcm cashbook ${res.status} for ${shop}/${note.id}: ${text.slice(0, 160)}`);
        }
      }
      // Clear the note whether or not a token was reachable: an owner can
      // always see the edit in the entry's history, and a note that never
      // clears would be retried (and eventually spam) forever.
      await dbDelete(cbEnv, `users/${shop}/pushQueue/${note.id}`, access);
    }
  }
  return sent;
}

// The mobile app cannot delete a replaced photo from Cloudinary: an unsigned
// upload preset is public by design and Cloudinary's destroy API needs an API
// secret. Instead the app queues the old public_id in RTDB and this cron calls
// destroy. Queueing means no secret in the APK and automatic retries when a
// shop is offline or Cloudinary is briefly unreachable.
const CLOUDINARY_DESTROY = 'https://api.cloudinary.com/v1_1/saheerbabu/image/destroy';
const CLOUDINARY_UPLOAD = 'https://api.cloudinary.com/v1_1/saheerbabu/image/upload';
const CLOUDINARY_PROBE_ID = 'mobifixer/service/__health_probe__';
// 1x1 transparent PNG, uploaded through the public unsigned preset so /health
// can recreate its own sentinel without any Cloudinary API permission.
const CLOUDINARY_PROBE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const SAFE_PUBLIC_ID = /^mobifixer\/service\/[A-Za-z0-9._\-\/]+$/;

// Proves the key + secret can actually delete a real asset. Cloudinary answers
// 200 "not found" for a missing public_id BEFORE it checks delete permission,
// so probing a nonexistent ID is a false positive: it reports 200 even when
// destroy returns 403 for every real photo. Instead destroy our tiny sentinel;
// if it is absent, recreate it with the unsigned preset and destroy it again.
export async function probeCloudinaryDelete(env, fetchImpl = fetch) {
  const cl = {
    configured: !!(env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
    apiKey: env.CLOUDINARY_API_KEY || null,
    secretLength: env.CLOUDINARY_API_SECRET ? String(env.CLOUDINARY_API_SECRET).length : 0,
    canDelete: false,
  };
  if (!cl.configured) return cl;
  const basic = btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`);
  const destroy = async () => {
    const res = await fetchImpl(CLOUDINARY_DESTROY, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + basic },
      body: new URLSearchParams({ public_id: CLOUDINARY_PROBE_ID }),
    });
    const json = await res.json().catch(() => ({}));
    cl.httpStatus = res.status;
    cl.result = json.result || json.error?.message || null;
    cl.authenticated = res.status !== 401;
    return { ok: res.ok, result: String(json.result || '') };
  };
  try {
    let r = await destroy();
    if (r.result === 'not found') {
      const form = new FormData();
      const bytes = Uint8Array.from(atob(CLOUDINARY_PROBE_PNG), c => c.charCodeAt(0));
      form.append('file', new Blob([bytes], { type: 'image/png' }), 'probe.png');
      form.append('upload_preset', 'mobifixer_service');
      form.append('public_id', '__health_probe__');
      const up = await fetchImpl(CLOUDINARY_UPLOAD, { method: 'POST', body: form });
      const upJson = await up.json().catch(() => ({}));
      cl.sentinelCreated = up.ok && upJson.public_id === CLOUDINARY_PROBE_ID;
      if (!cl.sentinelCreated) {
        cl.uploadStatus = up.status;
        cl.uploadResult = upJson.error?.message || upJson.result || null;
        return cl;
      }
      r = await destroy();
    }
    cl.canDelete = r.ok && r.result === 'ok';
  } catch (e) { cl.error = String(e && e.message || e).slice(0, 200); }
  return cl;
}

export async function sweepPhotoDeletes(env, fetchImpl = fetch) {
  if (!env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    return { configured: false, queued: 0, deleted: 0, rejected: 0, skipped: 0, failed: 0 };
  }
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT, 'FIREBASE_SERVICE_ACCOUNT');
  const access = await getCachedAccessToken(sa, fetchImpl);
  // The queue lives under each shop so the shop's own authenticated write rule
  // permits it; a top-level node is closed by the database rules.
  const shops = await dbGet(env, 'shops', access, '?shallow=true', fetchImpl);
  const out = { configured: true, shops: 0, queued: 0, deleted: 0, rejected: 0, skipped: 0, failed: 0, errors: 0 };
  const basic = btoa(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`);
  // RTDB REST requires orderBy whenever limitToFirst is used, otherwise every
  // queue read returns 400 "orderBy must be defined when other query
  // parameters are defined".
  const queueQuery = '?orderBy=' + encodeURIComponent('"$key"') + '&limitToFirst=50';

  for (const shop of Object.keys(shops || {})) {
    let queue;
    try { queue = await dbGet(env, `shops/${shop}/photoDeleteQueue`, access, queueQuery, fetchImpl); }
    catch (e) {
      // One odd shop node must not stop the other shops' deletions.
      console.log(`photoDeleteQueue read failed for ${shop}: ${String(e && e.message || e)}`);
      out.errors++;
      continue;
    }
    if (!queue || !Object.keys(queue).length) continue;
    out.shops++;
    for (const [id, item] of Object.entries(queue)) {
      const path = `shops/${shop}/photoDeleteQueue/${id}`;
      const publicId = item && typeof item === 'object' ? String(item.publicId || '') : '';
      out.queued++;
      // Only ever delete assets inside this app's folder. A poisoned entry is
      // dropped without calling Cloudinary so it cannot jam the queue.
      if (!SAFE_PUBLIC_ID.test(publicId) || publicId.includes('..') || publicId.includes('//')) {
        await dbDelete(env, path, access, fetchImpl);
        out.rejected++;
        continue;
      }
      // Never delete a photo that a saved job still references. The app stages
      // deletes until save and passes the job's sn; this is a second line of
      // defence against a stale or mistimed queue entry.
      const sn = item && typeof item === 'object' && item.sn ? String(item.sn) : '';
      if (sn && /^\d+$/.test(sn)) {
        let job;
        try { job = await dbGet(env, `shops/${shop}/service/${sn}`, access, '', fetchImpl); }
        catch (e) {
          console.log(`photoDeleteQueue job read failed for ${shop}/${sn}: ${String(e && e.message || e)}`);
          out.failed++;
          continue;
        }
        if (job && JSON.stringify(job).includes(publicId)) {
          await dbDelete(env, path, access, fetchImpl);
          out.skipped++;
          continue;
        }
      }
      try {
        const res = await fetchImpl(CLOUDINARY_DESTROY, {
          method: 'POST',
          headers: { Authorization: 'Basic ' + basic },
          body: new URLSearchParams({ public_id: publicId, invalidate: 'true' }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && /^(ok|not found)$/.test(String(json.result || ''))) {
          await dbDelete(env, path, access, fetchImpl);
          out.deleted++;
        } else {
          console.log(`cloudinary destroy ${res.status} for ${publicId}: ${JSON.stringify(json).slice(0, 160)}`);
          out.failed++;
        }
      } catch (e) {
        console.log(`cloudinary destroy failed for ${publicId}: ${String(e && e.message || e)}`);
        out.failed++;
      }
    }
  }
  return out;
}

export async function sweep(env, now = Date.now()) {
  const reminders = await sweepReminders(env, now);
  const out = { ...reminders };
  if (env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
    try { out.photoDeletes = await sweepPhotoDeletes(env); }
    catch (e) { out.photoDeletes = { error: String(e && e.message || e).slice(0, 200) }; }
  }
  if (!env.CASHBOOK_SERVICE_ACCOUNT) return out;
  const cashbook = await sweepCashbook(env, now);
  return { ...out, cashbook };
}

export default {
  async scheduled(_event, env, ctx) {
    // The .catch matters: without it a rejected sweep is an unhandled rejection
    // inside waitUntil, which is the quietest way for this worker to do nothing
    // once a minute forever. Errors here carry Google's response text and the
    // length of the secret, never the secret.
    ctx.waitUntil(sweep(env)
      .then(r => console.log('sweep', JSON.stringify(r)))
      .catch(e => console.error('sweep failed:', String((e && e.message) || e))));
  },
  // Manual trigger for checking the setup after deploy. Requires the same
  // secret, so it cannot be poked by anyone who finds the URL.
  async fetch(req, env) {
    const url = new URL(req.url);

    // /health answers the only question worth asking from outside: is this
    // thing configured well enough to send anything at all.
    //
    // It reports configuration, never data and never secret material - the
    // longest thing it will say about the service account is whether it parses
    // and which project it names. /run is the one that touches the database,
    // and that still needs RUN_KEY.
    //
    // It exists in this shape because the first deploy set
    // FIREBASE_SERVICE_ACCOUNT from a multi-line JSON file with
    // `wrangler secret put`, which reads a single line, so the secret was
    // truncated - and a truncated secret fails silently once a minute inside
    // ctx.waitUntil, with nothing to see from the outside.
    if (url.pathname === '/health') {
      const out = {
        ok: false,
        serviceAccount: 'missing',
        canMintToken: false,
        runKeySet: !!env.RUN_KEY,
        databaseUrl: !!env.DATABASE_URL,
        projectId: env.PROJECT_ID || null,
      };
      const raw = env.FIREBASE_SERVICE_ACCOUNT;
      if (raw) {
        out.serviceAccountLength = String(raw).length;
        let sa;
        try { sa = JSON.parse(raw); out.serviceAccount = 'parsed'; }
        catch {
          out.serviceAccount = 'not-json (truncated? `wrangler secret put` reads one line)';
        }
        if (out.serviceAccount === 'parsed') {
          out.hasClientEmail = !!sa.client_email;
          out.hasPrivateKey = !!sa.private_key;
          out.saProject = sa.project_id || null;
          if (!sa.client_email || !sa.private_key) {
            out.serviceAccount = 'incomplete';
          } else {
            try { out.canMintToken = !!(await getAccessToken(sa)); }
            catch (e) { out.tokenError = String(e && e.message || e).slice(0, 200); }
          }
        }
      }

      const cb = {
        configured: !!env.CASHBOOK_SERVICE_ACCOUNT,
        serviceAccount: 'missing',
        canMintToken: false,
        projectId: env.CASHBOOK_PROJECT_ID || CASHBOOK_DEFAULT_PROJECT,
        databaseUrl: !!env.CASHBOOK_DATABASE_URL,
      };
      const cbRaw = env.CASHBOOK_SERVICE_ACCOUNT;
      if (cbRaw) {
        cb.serviceAccountLength = String(cbRaw).length;
        let cbSa;
        try { cbSa = JSON.parse(cbRaw); cb.serviceAccount = 'parsed'; }
        catch {
          cb.serviceAccount = 'not-json (truncated? `wrangler secret put` reads one line)';
        }
        if (cb.serviceAccount === 'parsed') {
          cb.hasClientEmail = !!cbSa.client_email;
          cb.hasPrivateKey = !!cbSa.private_key;
          cb.saProject = cbSa.project_id || null;
          if (!cbSa.client_email || !cbSa.private_key) {
            cb.serviceAccount = 'incomplete';
          } else {
            try { cb.canMintToken = !!(await getAccessToken(cbSa)); }
            catch (e) { cb.tokenError = String(e && e.message || e).slice(0, 200); }
          }
        }
      }
      out.cashbook = cb;

      // Cloudinary secrets are strings, not JSON, so parsing cannot catch a
      // truncated or wrong value. Probe the exact API the delete sweep needs,
      // using a dedicated sentinel asset. Never report the secret itself — only
      // its length, status and Cloudinary's result.
      out.cloudinary = await probeCloudinaryDelete(env);
      out.ok = out.canMintToken && (!cb.configured || cb.canMintToken)
        && (!out.cloudinary.configured || out.cloudinary.canDelete);
      return Response.json(out);
    }
    if (url.pathname === '/run' && url.searchParams.get('key') === env.RUN_KEY && env.RUN_KEY) {
      try { return Response.json(await sweep(env)); }
      catch (e) { return new Response(String(e), { status: 500 }); }
    }
    return new Response('not found', { status: 404 });
  }
};
