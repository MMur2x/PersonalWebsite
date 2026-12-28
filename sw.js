/* Mayne's Room: service worker (plain JS, registered by assets/js/site.js).
   - The big files that never change under the same address are kept after the first visit and served from here (cache first):
     the models and lightmaps (their addresses carry ?v=, the model version MV in tools/room-site/room/renderer.js), the basis decoder and the font.
     A repeat visit then loads the room without downloading ~10 MB again.
   - Pages, CSS and JS always come from the network when it answers (network first), so an update shows at once; the stored
     copy is only a fallback when offline.
   - Never stored: anything asked for by a ?debug page, partial (206) or range responses, errors, other sites.
   - The record player's records (assets/audio/records/*.mp3?v=) stream from the network, and are kept only once a visitor has
     played one (the page sends 'keep-audio' after about 15 s of it): nothing is downloaded ahead. A kept record is then played
     from here, range requests included (the audio element seeks with them).
   - VERSION names the cache. Bump it when the decoder or the font change (their addresses have no ?v=). A new model version
     needs no bump: storing room.glb?v=8 drops the stored room.glb?v=7, and so on for every file.
   - Fails safe: any error here falls through to a plain network request. ?sw=0 on any page removes the worker. */
var VERSION = 'room-1';
var BIG = /\/assets\/(models\/.+\.(glb|ktx2|webp|json)\?v=|vendor\/basis\/|fonts\/)/;
var CODE = /\/assets\/(css|js)\/|\.html$|\/$/;
var AUDIO = /\/assets\/audio\/records\/[\w-]+\.mp3\?v=/;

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

self.addEventListener('message', function (e) {   // a record was played: keep it (a full download, separate from the stream)
  var d = e.data, url;
  if (!d || d.type !== 'keep-audio') return;
  try { url = new URL(d.url); } catch (err) { return; }
  if (url.origin !== self.location.origin || !AUDIO.test(url.pathname + url.search)) return;
  var req = new Request(url.href);
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.match(req); }).then(function (hit) {
    return hit || fetch(req).then(function (res) { if (storable(req, res)) return put(req, res); });
  }).catch(function () {}));
});
function ranged(req, res) {   // answer a range request from a stored file (206 with the part asked for)
  var m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m) return res;
  return res.arrayBuffer().then(function (buf) {
    var n = buf.byteLength, s = m[1] === '' ? Math.max(0, n - +m[2]) : +m[1], end = m[1] === '' || m[2] === '' ? n - 1 : Math.min(n - 1, +m[2]);
    if (s >= n || s > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + n } });
    return new Response(buf.slice(s, end + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(end - s + 1), 'Content-Range': 'bytes ' + s + '-' + end + '/' + n, 'Accept-Ranges': 'bytes' } });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (AUDIO.test(url.pathname + url.search) && !/[?&]debug/.test(req.referrer || '')) {   // a record: from here once it has been kept, otherwise the network as is
    e.respondWith(caches.open(VERSION).then(function (c) { return c.match(req.url); }).then(function (hit) {
      return hit ? ranged(req, hit) : fetch(req);
    }).catch(function () { return fetch(req); }));
    return;
  }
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
