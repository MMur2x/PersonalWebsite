/* Mayne's Room: service worker (plain JS, registered by assets/js/site.js).
   - The big files that never change under the same address are kept after the first visit and served from here (cache first):
     the models and lightmaps (their addresses carry ?v=, the model version MV in room.src.js), the basis decoder and the font.
     A repeat visit then loads the room without downloading ~10 MB again.
   - Pages, CSS and JS always come from the network when it answers (network first), so an update shows at once; the stored
     copy is only a fallback when offline.
   - Never stored: anything asked for by a ?debug page, partial (206) or range responses, errors, other sites.
   - VERSION names the cache. Bump it when the decoder or the font change (their addresses have no ?v=). A new model version
     needs no bump: storing room.glb?v=8 drops the stored room.glb?v=7, and so on for every file.
   - Fails safe: any error here falls through to a plain network request. ?sw=0 on any page removes the worker. */
var VERSION = 'room-1';
var BIG = /\/assets\/(models\/.+\.(glb|ktx2|json)\?v=|vendor\/basis\/|fonts\/)/;
var CODE = /\/assets\/(css|js)\/|\.html$|\/$/;

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function storable(req, res) {
  return res && res.status === 200 && res.type === 'basic' && !req.headers.has('range');
}
function put(req, res) {   // store a copy; for a versioned file, forget its other versions
  var copy = res.clone();
  return caches.open(VERSION).then(function (c) {
    var path = req.url.split('?')[0];
    return c.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.url !== req.url && k.url.split('?')[0] === path; }).map(function (k) { return c.delete(k); }));
    }).then(function () { return c.put(req, copy); });
  }).catch(function () {});
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (/[?&]debug/.test(url.search) || /[?&]debug/.test(req.referrer || '') || req.headers.has('range')) return;   // the network, untouched
  if (BIG.test(url.pathname + url.search)) {
    e.respondWith(caches.open(VERSION).then(function (c) { return c.match(req); }).then(function (hit) {
      return hit || fetch(req).then(function (res) { if (storable(req, res)) put(req, res); return res; });
    }).catch(function () { return fetch(req); }));
    return;
  }
  if (req.mode === 'navigate' || CODE.test(url.pathname)) {
    e.respondWith(fetch(req).then(function (res) { if (storable(req, res)) put(req, res); return res; }, function () {
      return caches.open(VERSION).then(function (c) { return c.match(req, { ignoreSearch: req.mode === 'navigate' }); }).then(function (hit) { return hit || Response.error(); });
    }));
  }
});
