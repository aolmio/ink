import { watchRemovals, takeRemovals, undelete } from './life.js';

export const kit = { hooks: { toast() { }, pages: async () => [], ents: () => [], openPage: async () => { }, setTags: async () => { }, rerender() { }, openNote() { } } };

export const $ = id => document.getElementById(id);

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function svg(p) {
  return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
}

export function closeSheet() {
  $('lsheet').hidden = true;
  $('lscrim').hidden = true;
}

export function showSheet(title, html, onSave, onDelete, saveLabel) {
  const s = $('lsheet');
  s.innerHTML = '<div class="grab"></div><div class="lsh"><b>' + esc(title) + '</b><button id="lsX" aria-label="Close">' + svg('<path d="M18 6 6 18M6 6l12 12"/>') + '</button></div><div class="lsbody">' + html + '</div><div class="lsfoot">' + (onDelete ? '<button id="lsDel" class="danger">Delete</button>' : '') + (onSave ? '<button id="lsSave" class="primary">' + esc(saveLabel || 'Save') + '</button>' : '') + '</div>';
  s.hidden = false;
  $('lscrim').hidden = false;
  $('lsX').onclick = closeSheet;
  if (onSave) $('lsSave').onclick = async () => { if (await onSave()) closeSheet(); };
  if (onDelete) $('lsDel').onclick = async () => {
    watchRemovals();
    let gone = [];
    try { await onDelete(); } finally { gone = takeRemovals(); }
    closeSheet();
    if (gone.length) {
      kit.hooks.toast('Deleted', 6000, { label: 'Undo', fn: async () => { await undelete(gone); kit.hooks.rerender(); } });
    }
  };
  const f = s.querySelector('input[type=text]');
  if (f && !f.value && onSave) setTimeout(() => f.focus(), 250);
  return s;
}

export function val(name) {
  const el = $('lsheet').querySelector('[name="' + name + '"]');
  return el ? el.value.trim() : '';
}

export function resizeImage(file, max, quality) {
  max = max || 1000;
  quality = quality || 0.72;
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')); };
    img.src = url;
  });
}

export function whereAmI() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is not available here')); return; }
    navigator.geolocation.getCurrentPosition(p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), e => reject(new Error(e && e.code === 1 ? 'Location permission was denied' : 'Could not get your location')), { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  });
}

export function fillPhotos(root, getPhoto) {
  root.querySelectorAll('img[data-ph]').forEach(async img => {
    const d = await getPhoto(img.dataset.ph);
    if (d) img.src = d;
  });
}

export async function shareIcs(name, text) {
  const file = new File([text], name, { type: 'text/calendar' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return true;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
