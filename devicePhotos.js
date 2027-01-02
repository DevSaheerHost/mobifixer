// Device photos on a service job.
//
// Photos go straight to Cloudinary with an UNSIGNED upload preset, and only the
// resulting URLs are stored in Firebase under devices[i].photos. Base64 in
// Realtime Database would be copied into every job list download and make the
// whole app slow; Cloudinary also resizes on the fly so a card can show a 180px
// thumbnail while the full view stays sharp.
//
// Every photo is compressed in the browser BEFORE upload. A phone camera easily
// makes a 3-8MB file, and uploading that just to shrink it server-side wastes
// shop mobile data for nothing. Target is <=60KB per photo, max 1280px long edge.
//
// Replacing or removing a photo deletes the previous entry from the job record
// and queues its Cloudinary public_id in `photoDeleteQueue`. The cron Worker
// (which holds the Cloudinary API secret) calls destroy; unsigned presets
// cannot delete assets themselves.

export const CLOUD_NAME = 'saheerbabu';
export const UPLOAD_PRESET = 'mobifixer_service';
export const MAX_PHOTOS_PER_DEVICE = 4;
export const MAX_PHOTO_BYTES = 60 * 1024;
export const MAX_LONG_EDGE = 1280;

const UPLOAD_TIMEOUT_MS = 30000;
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52, 0.42, 0.32, 0.24];

// Let main.js supply showNotice and the Cloudinary delete queue without this
// module importing main.js (which would be a circular dependency).
let notify = () => {};
let enqueueDelete = () => {};
export const configureDevicePhotos = ({ notify: fn, enqueueDelete: del } = {}) => {
  if (typeof fn === 'function') notify = fn;
  if (typeof del === 'function') enqueueDelete = del;
};

export const isSafePhotoUrl = (url) =>
  typeof url === 'string' && /^(https?:\/\/|\.\/|\/)/i.test(url) && !/[\s<>"']/.test(url);

// Firebase returns arrays as arrays for contiguous numeric keys, but an older
// or hand-edited record may come back as a keyed object. String entries from
// early drafts are accepted too.
export const normalizePhotos = (value) => {
  const list = Array.isArray(value) ? value : (value && typeof value === 'object' ? Object.values(value) : []);
  return list.slice(0, MAX_PHOTOS_PER_DEVICE).map(p => {
    if (typeof p === 'string') return isSafePhotoUrl(p) ? { url: p, edited: false } : null;
    if (!p || typeof p !== 'object' || !isSafePhotoUrl(p.url)) return null;
    return {
      url: p.url,
      ...(p.publicId ? { publicId: p.publicId } : {}),
      ...(p.uploadedAt ? { uploadedAt: p.uploadedAt } : {}),
      edited: !!p.edited,
      ...(p.editedAt ? { editedAt: p.editedAt } : {}),
    };
  }).filter(Boolean);
};

// Add Cloudinary's resize/compress transform to a stored upload URL. Already
// transformed URLs and non-Cloudinary URLs are left alone.
export const photoThumbUrl = (url, width = 180) => {
  if (!isSafePhotoUrl(url)) return '';
  const m = url.match(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)([^/]+)\/(.+)$/i);
  if (!m) return url;
  // A segment with a comma or underscore is a transformation, not a version.
  if (/[,_]/.test(m[2])) return url;
  return `${m[1]}f_auto,q_auto:eco,c_limit,w_${Math.round(width)}/${m[3]}`;
};

const loadImageSource = async (file) => {
  if (typeof createImageBitmap === 'function') {
    try {
      // 'from-image' applies EXIF rotation, so a portrait phone photo is not
      // saved sideways after being drawn onto a canvas.
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_) { /* fall through to <img> */ }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Could not read that image'));
      img.src = objectUrl;
    });
    return img;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

const sourceSize = (src) =>
  typeof src.width === 'number' ? { w: src.width, h: src.height }
    : { w: src.naturalWidth, h: src.naturalHeight };

const toJpeg = (canvas, quality) => new Promise(resolve => {
  canvas.toBlob(resolve, 'image/jpeg', quality);
});

// Resize + re-encode until the file fits MAX_PHOTO_BYTES. Quality drops first
// (which keeps the photo readable), then dimensions if quality alone is not
// enough. Returns the smallest blob seen if the device cannot hit the target.
export const compressImage = async (file, {
  maxBytes = MAX_PHOTO_BYTES,
  maxEdge = MAX_LONG_EDGE,
} = {}) => {
  const src = await loadImageSource(file);
  const { w: srcW, h: srcH } = sourceSize(src);
  if (!srcW || !srcH) throw new Error('Could not read that image');

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image compression is not supported on this device');

  let scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  let best = null;

  for (let round = 0; round < 3; round++) {
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    canvas.width = w;
    canvas.height = h;
    // JPEG has no alpha: paint white first so transparent PNGs do not turn black.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);

    for (const q of QUALITY_STEPS) {
      const blob = await toJpeg(canvas, q);
      if (!blob) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= maxBytes) {
        if (typeof src.close === 'function') src.close();
        return blob;
      }
    }
    scale *= 0.75;
  }

  if (typeof src.close === 'function') src.close();
  return best;
};

export const uploadDevicePhoto = async (file) => {
  if (!file || (!/^image\//i.test(file.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || ''))) {
    throw new Error('Choose an image file');
  }
  const blob = await compressImage(file);
  if (!blob) throw new Error('Could not compress that image');

  const fd = new FormData();
  fd.append('file', blob, 'device.jpg');
  fd.append('upload_preset', UPLOAD_PRESET);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  let res, data;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: 'POST',
      body: fd,
      signal: controller.signal,
    });
    data = await res.json();
  } catch (err) {
    throw new Error(err.name === 'AbortError' ? 'Upload timed out — check your connection' : 'Upload failed — check your connection');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok || !data.secure_url) {
    throw new Error(data?.error?.message || `Upload rejected (${res.status})`);
  }

  return {
    url: data.secure_url,
    ...(data.public_id ? { publicId: data.public_id } : {}),
    uploadedAt: Date.now(),
    edited: false,
  };
};

// ---------------------------------------------------------------------------
// Per-device picker UI, mounted inside each .jf-device / .device-set block.
// ---------------------------------------------------------------------------

const uiState = new WeakMap();

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const getState = (block) => uiState.get(block);

const render = (block) => {
  const state = getState(block);
  const grid = block.querySelector('.jf-photos-grid');
  const count = block.querySelector('.jf-photos-count');
  const add = block.querySelector('.jf-photo-add');
  const status = block.querySelector('.jf-photos-status');
  if (!state || !grid) return;

  grid.innerHTML = state.photos.map((p, i) => `
    <div class="jf-photo-item">
      <button type="button" class="jf-photo-thumb"
              data-photo-url="${esc(p.url)}" data-photo-edited="${p.edited ? '1' : '0'}"
              aria-label="View photo ${i + 1}${p.edited ? ', edited' : ''}">
        <img src="${esc(photoThumbUrl(p.url, 180))}" alt="Device photo ${i + 1}" loading="lazy">
        ${p.edited ? '<span class="photo-edited-tag">edited</span>' : ''}
      </button>
      <div class="jf-photo-actions">
        <button type="button" class="jf-photo-replace" data-photo-index="${i}"
                aria-label="Replace photo ${i + 1}" title="Replace photo">Replace</button>
        <button type="button" class="jf-photo-remove" data-photo-index="${i}"
                aria-label="Remove photo ${i + 1}" title="Remove photo">&times;</button>
      </div>
    </div>
  `).join('');

  if (count) count.textContent = `${state.photos.length}/${MAX_PHOTOS_PER_DEVICE}`;
  if (add) {
    add.disabled = state.busy || state.photos.length >= MAX_PHOTOS_PER_DEVICE;
    add.hidden = state.photos.length >= MAX_PHOTOS_PER_DEVICE;
  }
  grid.querySelectorAll('.jf-photo-replace, .jf-photo-remove').forEach(btn => {
    btn.disabled = state.busy;
  });
  if (status) {
    status.textContent = state.busy ? 'Compressing and uploading…' : '';
    status.hidden = !state.busy;
  }
};

export const mountDevicePhotos = (block) => {
  if (!block || uiState.has(block)) return;
  if (!block.querySelector('.jf-photos-grid')) {
    const wrap = document.createElement('div');
    wrap.className = 'jf-photos';
    wrap.innerHTML = `
      <div class="jf-photos-head">
        <span class="jf-photos-label">Photos <span class="jf-optional">max ${MAX_PHOTOS_PER_DEVICE}</span></span>
        <span class="jf-photos-count">0/${MAX_PHOTOS_PER_DEVICE}</span>
      </div>
      <div class="jf-photos-grid"></div>
      <p class="jf-photos-status" hidden></p>
      <div class="jf-photos-footer">
        <button type="button" class="jf-photo-add">
          <i class="fa-solid fa-camera" aria-hidden="true"></i> Add photo
        </button>
      </div>
      <input type="file" accept="image/*" multiple hidden class="jf-photo-input">
    `;
    block.appendChild(wrap);
  }

  const state = { photos: [], busy: false };
  uiState.set(block, state);

  const input = block.querySelector('.jf-photo-input');
  const runUploads = async (files, replaceIndex) => {
    if (!files?.length || state.busy) return;
    state.busy = true;
    render(block);
    try {
      if (replaceIndex != null) {
        const previous = state.photos[replaceIndex];
        const uploaded = await uploadDevicePhoto(files[0]);
        // Replace removes the previous entry from the job's photos array and
        // queues its Cloudinary file for deletion by the cron Worker.
        state.photos[replaceIndex] = { ...uploaded, edited: true, editedAt: Date.now() };
        if (previous?.publicId) enqueueDelete(previous.publicId);
        render(block);
        return;
      }
      for (const file of files) {
        if (state.photos.length >= MAX_PHOTOS_PER_DEVICE) break;
        const uploaded = await uploadDevicePhoto(file);
        state.photos.push(uploaded);
        render(block);
      }
    } catch (err) {
      notify({ title: 'Photo upload failed', body: err.message || 'Could not upload photo', type: 'error', delay: 8 });
    } finally {
      state.busy = false;
      render(block);
    }
  };

  block.addEventListener('click', (e) => {
    const add = e.target.closest?.('.jf-photo-add');
    if (add) {
      input.multiple = true;
      delete input.dataset.replaceIndex;
      input.value = '';
      input.click();
      return;
    }
    const replace = e.target.closest?.('.jf-photo-replace');
    if (replace) {
      input.multiple = false;
      input.dataset.replaceIndex = replace.dataset.photoIndex;
      input.value = '';
      input.click();
      return;
    }
    const remove = e.target.closest?.('.jf-photo-remove');
    if (remove && !state.busy) {
      const i = Number(remove.dataset.photoIndex);
      if (Number.isInteger(i) && i >= 0 && i < state.photos.length) {
        const [removed] = state.photos.splice(i, 1);
        if (removed?.publicId) enqueueDelete(removed.publicId);
        render(block);
      }
    }
  });

  input.addEventListener('change', () => {
    const replaceIndex = input.dataset.replaceIndex != null ? Number(input.dataset.replaceIndex) : null;
    delete input.dataset.replaceIndex;
    const files = [...(input.files || [])];
    input.value = '';
    runUploads(files, replaceIndex);
  });

  render(block);
};

export const mountAllDevicePhotos = () =>
  document.querySelectorAll('[data-device-photos]').forEach(mountDevicePhotos);

export const setDevicePhotos = (block, photos) => {
  mountDevicePhotos(block);
  const state = getState(block);
  if (!state) return;
  state.photos = normalizePhotos(photos);
  render(block);
};

export const getDevicePhotos = (block) => {
  const state = block && getState(block);
  return state ? normalizePhotos(state.photos) : [];
};

// discard: true also queues any uploaded-but-unsaved files for deletion, used
// when the form is reset without saving (New Entry / switching to an edit).
export const clearDevicePhotos = (block, { discard = false } = {}) => {
  if (discard) {
    const state = getState(block);
    if (state) state.photos.forEach(p => { if (p.publicId) enqueueDelete(p.publicId); });
  }
  setDevicePhotos(block, []);
};

export const clearAllDevicePhotos = (opts = {}) =>
  document.querySelectorAll('[data-device-photos]').forEach(b => clearDevicePhotos(b, opts));

// ---------------------------------------------------------------------------
// Full-size viewer, opened from a job card or from the form's thumbnail.
// ---------------------------------------------------------------------------

export const initPhotoLightbox = () => {
  const overlay = document.querySelector('#photoViewOverlay');
  if (!overlay) return null;
  const img = overlay.querySelector('#photoViewImg');
  const badge = overlay.querySelector('#photoViewEdited');

  const close = () => {
    overlay.classList.remove('active');
    document.body.classList.remove('no-scroll');
  };
  const isOpen = () => overlay.classList.contains('active');

  overlay.querySelector('#photoViewClose')?.addEventListener('click', close);
  overlay.querySelector('#photoViewDone')?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target === img) close();
  });

  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('.device-photo-btn, .jf-photo-thumb');
    if (!el) return;
    const url = el.dataset.photoUrl;
    if (!isSafePhotoUrl(url)) return;
    e.preventDefault();
    e.stopPropagation();          // don't collapse the card behind it
    img.src = photoThumbUrl(url, 1000);
    badge.hidden = el.dataset.photoEdited !== '1' && !el.querySelector('.photo-edited-tag');
    overlay.classList.add('active');
    document.body.classList.add('no-scroll');
  });

  return { close, isOpen };
};
