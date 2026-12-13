const CACHE = 'inkloom-v22';
const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/auth.js',
  'js/config.js',
  'js/crypto.js',
  'js/dialogs.js',
  'js/lifesearch.js',
  'js/bin.js',
  'js/dragplan.js',
  'js/weekly.js',
  'js/pagelinks.js',
  'js/sindex.js',
  'js/quick.js',
  'js/ics.js',
  'js/thumbs.js',
  'js/drive.js',
  'js/ink.js',
  'js/brain.js',
  'js/brainui.js',
  'js/flowui.js',
  'js/learn.js',
  'js/learnui.js',
  'js/journalui.js',
  'js/lifekit.js',
  'js/life.js',
  'js/lifeui.js',
  'js/reader.js',
  'js/md.js',
  'js/nacl.js',
  'js/rcrypt.js',
  'js/s3.js',
  'js/vaultcore.js',
  'js/vaultui.js',
  'js/recog.js',
  'js/store.js',
  'js/sync.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});
