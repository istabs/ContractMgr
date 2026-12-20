// @relation(UI-0015, scope=file)
/* Service worker: network first, the cache when the network is down. It keeps only the application's own files,
 * listed below (tests/shell.test.js checks the list against index.html); never anything of the data folder. */
var CACHE = 'contractmgr-v1';
var FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'app/css/app.css',
  'app/css/toast.css',
  'app/js/theme.js',
  'vendor/smol-toml/smol-toml.js',
  'app/js/version.js',
  'app/js/storage.js',
  'app/js/example-data.js',
  'app/js/proof.js',
  'app/js/main.js',
  'app/js/sw-register.js',
  'assets/icons/favicon.svg',
  'assets/icons/favicon-32.png',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys()
    .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  var path = url.pathname.slice(new URL('./', location.href).pathname.length);
  if (FILES.indexOf(path || './') < 0) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
});
