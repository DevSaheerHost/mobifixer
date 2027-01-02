#!/usr/bin/env node
/**
 * Device photo upload regression tests.
 *
 * The feature stores only Cloudinary URLs in Firebase (never base64), caps each
 * device at 4 photos, compresses in the browser before uploading, and marks a
 * replacement as `edited` while dropping the previous entry from the record.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

globalThis.localStorage = { getItem: () => 'Saheer Babu' };

const src = (f) => readFileSync(f, 'utf8');
const main = src('main.js');
const html = src('index.html');
const card = src('cardLayout.js');
const css = src('style.css');
const sw = src('sw.js');
const mod = src('devicePhotos.js');

const {
  CLOUD_NAME, UPLOAD_PRESET, MAX_PHOTOS_PER_DEVICE, MAX_PHOTO_BYTES, MAX_LONG_EDGE,
  normalizePhotos, photoThumbUrl, isSafePhotoUrl,
} = await import(pathToFileURL(resolve('devicePhotos.js')).href);
const { cardLayout } = await import(pathToFileURL(resolve('cardLayout.js')).href);

let pass = 0, fail = 0;
const ck = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ok    ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '\n          ' + extra : '')); }
};

const CLOUD = 'https://res.cloudinary.com/saheerbabu/image/upload/v1700000000/mobifixer/service/abc.jpg';

console.log('\nCloudinary configuration');
{
  ck('uses the existing shop cloud', CLOUD_NAME === 'saheerbabu');
  ck('uses a dedicated unsigned preset for service photos', UPLOAD_PRESET === 'mobifixer_service');
  ck('preset is not the accessories one', UPLOAD_PRESET !== 'accessories');
  ck('four photos per device', MAX_PHOTOS_PER_DEVICE === 4);
  ck('60KB upload target', MAX_PHOTO_BYTES === 60 * 1024);
  ck('1280px long edge', MAX_LONG_EDGE === 1280);
  ck('no API secret is in the browser module', !/api_secret|apiSecret/i.test(mod));
  ck('uploads with the preset only, no folder override',
     /fd\.append\('upload_preset', UPLOAD_PRESET\)/.test(mod) && !/fd\.append\('folder'/.test(mod));
  ck('upload timeout protects a bad connection', /AbortController/.test(mod) && /UPLOAD_TIMEOUT_MS/.test(mod));
}

console.log('\nPhoto records');
{
  ck('accepts plain URL strings',
     normalizePhotos([CLOUD])[0].url === CLOUD && normalizePhotos([CLOUD])[0].edited === false);
  ck('accepts Firebase keyed objects',
     normalizePhotos({ 0: { url: CLOUD, edited: true, publicId: 'p1' } })[0].edited === true);
  ck('caps at four', normalizePhotos(Array(7).fill(CLOUD)).length === 4);
  ck('drops unsafe URLs',
     normalizePhotos(['javascript:alert(1)', 'data:text/html,x', CLOUD]).length === 1);
  ck('isSafePhotoUrl rejects script URLs', !isSafePhotoUrl('javascript:alert(1)'));
  ck('isSafePhotoUrl accepts https Cloudinary URLs', isSafePhotoUrl(CLOUD));
}

console.log('\nCloudinary display transforms');
{
  ck('adds a small thumbnail transform', photoThumbUrl(CLOUD, 180).includes('f_auto,q_auto:eco,c_limit,w_180/'));
  ck('keeps the original path after the transform',
     photoThumbUrl(CLOUD, 180).endsWith('mobifixer/service/abc.jpg'));
  ck('does not double-transform an already transformed URL',
     photoThumbUrl('https://res.cloudinary.com/saheerbabu/image/upload/f_auto,q_auto/v1/a.jpg', 180)
       === 'https://res.cloudinary.com/saheerbabu/image/upload/f_auto,q_auto/v1/a.jpg');
  ck('leaves non-Cloudinary URLs untouched', photoThumbUrl('https://example.com/a.jpg', 180) === 'https://example.com/a.jpg');
}

console.log('\nBrowser compression');
{
  ck('tries quality before shrinking dimensions',
     mod.indexOf('for (const q of QUALITY_STEPS)') < mod.indexOf('scale *= 0.75'));
  ck('re-encodes to JPEG', /canvas\.toBlob\(resolve, 'image\/jpeg', quality\)/.test(mod));
  ck('paints white behind transparent PNGs', /fillStyle = '#ffffff'/.test(mod));
  ck('respects EXIF orientation', /imageOrientation: 'from-image'/.test(mod));
  ck('only uploads the compressed blob', /fd\.append\('file', blob, 'device\.jpg'\)/.test(mod));
  ck('returns url and publicId', /url: data\.secure_url/.test(mod) && /publicId: data\.public_id/.test(mod));
}

console.log('\nForm integration');
{
  const first = html.slice(html.indexOf('<div class="jf-device" data-device="1">'), html.indexOf('id="more_device_input_container"'));
  ck('device 1 has a photo block', /data-device-photos/.test(first));
  ck('every added device gets a photo block', /photos\.dataset\.devicePhotos = ''/.test(main));
  ck('new device sets load their saved photos', /setDevicePhotos\(photos, data\.photos\)/.test(main));
  ck('save collects photos from added devices', /getDevicePhotos\(set\.querySelector\('\[data-device-photos\]'\)\)/.test(main));
  ck('save collects photos from device 1', /getDevicePhotos\(\$\('\.jf-device\[data-device="1"\] \[data-device-photos\]'\)\)/.test(main));
  ck('save always writes photos so removals persist',
     (main.match(/photos \}\);/g) || []).length === 1 && /photos: firstPhotos/.test(main));
  ck('edit form loads photos for device 1', /setDevicePhotos\(\$\('\.jf-device\[data-device="1"\] \[data-device-photos\]'\), firstDevice\.photos\)/.test(main));
  ck('starting a new job clears photos', /clearAllDevicePhotos\(\)/.test(main));
  ck('the picker uses showNotice for upload errors', /configureDevicePhotos\(\{\s*notify: showNotice,/.test(main));
  ck('replacing a photo marks it edited and drops the old one',
     /state\.photos\[replaceIndex\] = \{ \.\.\.uploaded, edited: true, editedAt: Date\.now\(\) \}/.test(mod));
  ck('the picker buttons hide at four', /btn\.hidden = state\.photos\.length >= MAX_PHOTOS_PER_DEVICE/.test(mod));
  ck('replace stages the old publicId for deletion after save',
     /const previous = state\.photos\[replaceIndex\];[\s\S]{0,400}stageDelete\(previous\?\.publicId\)/.test(mod));
  ck('remove stages the old publicId for deletion after save',
     /const \[removed\] = state\.photos\.splice\(i, 1\);\s*stageDelete\(removed\?\.publicId\)/.test(mod));
  ck('deletions are only queued when the job is saved',
     /flushDevicePhotoDeletes\(snToUse\)/.test(main)
     && /ids\.forEach\(id => enqueueDelete\(id, sn\)\)/.test(mod));
  ck('resetting the form cancels staged deletes instead of deleting uploads',
     /pendingDeletes\.clear\(\);\s*setDevicePhotos\(block, \[\]\)/.test(mod)
     && !/discard: true/.test(main));
  ck('the app queues deletes per shop instead of holding a Cloudinary secret',
     /enqueueDelete: \(publicId, sn = null\) =>/.test(main)
     && /push\(ref\(db, `shops\/\$\{shop\}\/photoDeleteQueue`\)/.test(main)
     && !/CLOUDINARY_API_SECRET/.test(main));
}

console.log('\nCamera option and upload lock');
{
  ck('has a dedicated Camera button alongside Gallery',
     /class="jf-photo-camera"/.test(mod) && /class="jf-photo-add"/.test(mod));
  ck('camera input launches the device camera with capture',
     /<input type="file" accept="image\/\*" capture="environment" hidden class="jf-photo-camera-input">/.test(mod));
  ck('gallery input still allows multiple files',
     /<input type="file" accept="image\/\*" multiple hidden class="jf-photo-input">/.test(mod));
  ck('camera button opens the camera input',
     /const camera = e\.target\.closest\?\.\('\.jf-photo-camera'\);[\s\S]{0,240}cameraInput\.click\(\)/.test(mod));
  ck('both input change events feed the same upload runner',
     /input\.addEventListener\('change', onFileChange\(input\)\);\s*cameraInput\.addEventListener\('change', onFileChange\(cameraInput\)\);/.test(mod));
  ck('camera button disables and hides with the gallery button',
     /for \(const btn of \[add, camera\]\) \{[\s\S]{0,180}btn\.hidden = state\.photos\.length >= MAX_PHOTOS_PER_DEVICE/.test(mod));
  ck('CSS styles both picker buttons', /\.jf-photo-add,\s*\.jf-photo-camera/.test(css));
  ck('uploads are counted across all device blocks',
     /let uploadsInFlight = 0;/.test(mod) && /isUploadingDevicePhotos = \(\) => uploadsInFlight > 0/.test(mod)
     && /beginUpload\(\);/.test(mod) && /endUpload\(\);/.test(mod));
  ck('save button is locked while uploading and its label restored after',
     /onBusyChange: \(busy\) =>/.test(main)
     && /btn\.disabled = true;\s*btn\.textContent = 'Uploading photo…';/.test(main)
     && /btn\.disabled = false;/.test(main));
  ck('keyboard submits are blocked while uploading',
     /if \(isUploadingDevicePhotos\(\)\) \{[\s\S]{0,180}return;/.test(main));
  ck('resetting the form mid-upload drops the late upload without deleting it',
     /state\.epoch\+\+/.test(mod) && /const stale = \(\) => state\.epoch !== epoch/.test(mod)
     && /if \(stale\(\)\) return;/.test(mod)
     && !/if \(stale\(uploaded\)\)/.test(mod));
}

console.log('\nCard + viewer');
{
  const withPhotos = cardLayout({
    sn: 12, name: 'Ravi', number: '9876543210', status: 'pending',
    devices: [{ model: 'iPhone 12', complaints: 'Screen', photos: [
      { url: CLOUD, edited: false },
      { url: CLOUD, edited: true },
    ] }],
  });
  ck('device card renders photo buttons', (withPhotos.match(/class='device-photo-btn'/g) || []).length === 2);
  ck('edited photo gets the edited label', (withPhotos.match(/photo-edited-tag/g) || []).length === 1);
  ck('buttons carry the URL for the viewer', withPhotos.includes(`data-photo-url='${CLOUD}'`));
  ck('card requests a small thumbnail', withPhotos.includes('c_limit,w_180'));
  ck('caps card photos at four',
     (cardLayout({ sn: 1, devices: [{ model: 'X', photos: Array(6).fill(CLOUD) }] })
       .match(/class='device-photo-btn'/g) || []).length === 4);
  ck('escapes a hostile photo URL',
     !cardLayout({ sn: 1, devices: [{ model: 'X', photos: [{ url: "' onerror='alert(1)" }] }] })
       .includes("onerror='alert(1)'"));
  ck('cards without photos render no photo row',
     !cardLayout({ sn: 1, devices: [{ model: 'X' }] }).includes('device-photos'));
  ck('lightbox overlay is in the markup',
     /id="photoViewOverlay"/.test(html) && /id="photoViewImg"/.test(html) && /id="photoViewEdited"/.test(html));
  ck('lightbox opens from card and form thumbs',
     /\.device-photo-btn, \.jf-photo-thumb/.test(mod));
  ck('Android back closes the lightbox',
     /if \(photoViewer\?\.isOpen\(\)\) \{ photoViewer\.close\(\); return true; \}/.test(main));
  ck('CSS styles the form picker, card thumbs and viewer',
     /\.jf-photos-grid/.test(css) && /\.device-photo-btn/.test(css) && /\.photo_view_overlay/.test(css));
  ck('service worker precaches the new module', /"\.\/devicePhotos\.js"/.test(sw));
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
