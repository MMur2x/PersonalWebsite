  // room/load.js: loading the room: the loading bar, the model, the lightmaps, the closet's inside. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ load the room */
  var ready = false, hiMats = {}, model = null, clockHands = null, moons = [];
  var ktx2 = new KTX2Loader().setTranscoderPath('assets/vendor/basis/').detectSupport(renderer);
  var gltfLoader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  /* the loading bar: real bytes of everything the first view needs (the model and the first lightmaps), weighted by their
     expected sizes (manifest.json; the server's Content-Length when it is bigger), so it never goes backwards and is 100 only
     when the room can be drawn. role="progressbar" in index.html. */
  var loaderEl = $('#loader'), loaderPct = $('#loaderPct'), meter = null, glbSeen = null, shownPct = -1;
  function showProgress(v) {
    if (!ready) v = Math.min(v, 99);   // full only when the room can be drawn (its shaders compile after the last byte)
    if (!loaderEl || v === shownPct) return; shownPct = v;
    loaderEl.setAttribute('aria-valuenow', String(v)); loaderEl.style.setProperty('--p', (v / 100).toFixed(3)); if (loaderPct) loaderPct.textContent = v + '%';
    if (v >= 100) { loaderEl.classList.add('is-done'); setTimeout(function () { loaderEl.hidden = true; }, calm ? 0 : 700); }
  }
  function partProgress(k) { return function (e) { if (meter && e && e.loaded) showProgress(meter.update(k, e.loaded, e.lengthComputable ? e.total : 0)); }; }
  /* never stuck: a file that fails, or is still missing after STALL quiet seconds, is asked for once more (under another address,
     or the loader would join the stuck request); if it still does not come, giveUp() shows the page on the still picture with a
     button. Quiet: no bytes and no finished file anywhere, so a file waiting its turn behind others is not taken for a stuck one.
     Counted in one-second ticks, so time in which the page itself was frozen or in the background does not count. */
  var STALL = +((/[?&]stall=(\d+)/.exec(q) || [])[1]) || 25, beats = 0;
  function sure(load) {   // load(extra, onBytes) -> Promise
    return new Promise(function (res, rej) {
      var tries = 0, over = false, tick = null;
      function win(v) { beats++; if (!over) { over = true; clearInterval(tick); res(v); } }
      function go() {
        var n = ++tries, quiet = 0, seen = beats;
        function fail(e) { if (n !== tries || over) return; clearInterval(tick); if (n < 2) go(); else { over = true; rej(e); } }
        tick = setInterval(function () { if (document.hidden || beats !== seen) { seen = beats; quiet = 0; } else if (++quiet >= STALL) fail(new Error('a file did not arrive')); }, 1000);
        load(n > 1 ? '&again=' + n : '', function () { beats++; }).then(win, fail);
      }
      go();
    });
  }
  var gaveUp = false;
  function giveUp(why) {
    if (gaveUp) return; gaveUp = true; var note = $('.hero__hold'); if (note) note.textContent = 'The 3D room could not load just now, so this is a picture of it.';
    root.classList.add('room-hold'); noWebGL(why);
  }
  var lmTex = {};   // file -> Promise<texture>
  function loadLM(file, first) {
    if (!lmTex[file]) lmTex[file] = sure(function (x, bytes) { var pr = first ? partProgress(file) : null; return ktx2.loadAsync(LMDIR + file + MV + x, function (e) { bytes(); if (pr) pr(e); }); }).then(function (t) {
      t.channel = 1; t.flipY = false; t.colorSpace = NoColorSpace; t.minFilter = LinearFilter; t.generateMipmaps = false;
      if (first && meter) showProgress(meter.done(file)); return t;
    });
    return lmTex[file];
  }
  // which lightmap layers have arrived (all areas but the lazy closet): a lamp switches on when its light is here
  var layerNeed = [0, 0, 0, 0], layerGot = [0, 0, 0, 0];
  function layerReady(i) { return layerGot[i] >= layerNeed[i]; }
  function dayNow() { var h = hourNow(); return sstep(5.4, 7.4, h) * (1 - sstep(17.6, 19.6, h)); }
  var loadStarted = false;
  function startLoad() {
  if (loadStarted) return; loadStarted = true;
  var manifestP = sure(function (x) { return fetch(LMDIR + 'manifest.json' + MV + x).then(function (r) { if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); }); }).then(function (m) {
    // the first view: the model and every area's night layer. Sizes from the manifest. Lamps and daylight follow at idle.
    var parts = { glb: (m.glb && m.glb[PROFILE]) || 1 };
    for (var g in m.groups) if (!LAZY_GROUPS[g]) { var e0 = m.groups[g][LAYERS[0]]; if (e0) parts[e0.file] = e0.bytes || 1; }
    meter = progressMeter(parts); if (glbSeen) meter.update('glb', glbSeen[0], glbSeen[1]); showProgress(meter.value());
    // the night lightmaps (and with them the basis decoder) start now, alongside the model, instead of after it has been parsed:
    // on a phone over 4G they used to wait ~6 s for it. loadLM keeps each promise, so the room's own jobs pick these up.
    if (!/[?&]early=0/.test(q)) for (var g1 in parts) if (g1 !== 'glb') loadLM(g1, true);
    return m;
  });
  var glbP = sure(function (x, bytes) { return new Promise(function (res, rej) {
    gltfLoader.load(GLB + x, function (g) { if (meter) showProgress(meter.done('glb')); else glbSeen = [1, 1]; res(g); },
      function (e) { bytes(); if (!e || !e.loaded) return; glbSeen = [e.loaded, e.lengthComputable ? e.total : 0]; if (meter) showProgress(meter.update('glb', glbSeen[0], glbSeen[1])); }, rej);
  }); });
  Promise.all([glbP, manifestP]).then(function (r) {
    var gltf = r[0], man = r[1].groups, vsc = (gltf.parser.json.extras || {}).vertexLightmapScale || {};
    if (!detTable((gltf.parser.json.extras || {}).detail)) DET_LEVEL = 0;   // a model without the detail numbers: the room as before
    uLG.value = r[1].gamma || 2.2;
    model = gltf.scene; uVS.value.set(vsc.night || 0, vsc.practical || 0, vsc.desklamp || 0, vsc.day || 0);
    var cache = {}, solids = [], nightJobs = [], laterJobs = [];
    function makeGroup(e, g) {   // one area of the room: its four lightmap layers and (when pre-mixing) the texture they are mixed into
      var G = { s: new Vector4(), u: [{ value: black }, { value: black }, { value: black }, { value: black }], mats: [], live: { value: 1 }, day: { value: black }, stale: true, w: new Vector3(-1, -1, -1) }, size = 4;
      LAYERS.forEach(function (L, i) {
        if (!e[L]) return; G.s.setComponent(i, e[L].scale); size = Math.max(size, e[L].size || 512);
        var first = !LAZY_GROUPS[g] && i === 0;
        var job = function () { return loadLM(e[L].file, first).then(function (t) { G.u[i].value = t; G.stale = true; if (!LAZY_GROUPS[g]) layerGot[i]++; }); };
        if (!LAZY_GROUPS[g]) layerNeed[i]++;
        if (LAZY_GROUPS[g]) lazyJobs.push(job); else if (first) nightJobs.push(job()); else { job.layer = i; laterJobs.push(job); }   // the closet's inside: only when you come to it
      });
      size = Math.min(size, PREMIX);   // pre-mixed at the lightmaps' own size (room v2: was half size on desktop, which softened every shadow edge)
      if (COMBINE) { G.rt = mixTarget(size); G.rtD = mixTarget(size); G.day.value = G.rtD.texture; }
      return G;
    }
    model.updateMatrixWorld(true);
    model.traverse(function (o) {
      if (/^spot_/.test(o.name)) { var k = o.name.slice(5), w = new Vector3(), pk = /^pin([1-4])$/.exec(k); o.getWorldPosition(w); if (SPOT[k]) { SPOT[k][0] = w.x; SPOT[k][1] = w.y; SPOT[k][2] = w.z; } if (pk) { CARDS[pk[1] - 1][1] = w.y; CARDS[pk[1] - 1][2] = w.z; } }
      if (/^col_/.test(o.name) && o.isMesh) { var b = new Box3().setFromObject(o); solids.push([b.min.x, b.min.z, b.max.x, b.max.z]); OCC.push([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]); o.visible = false; return; }
      if (!o.isMesh) return;
      o.matrixAutoUpdate = false;
      var p = o, g; while (p && (g = p.userData.lm_group) === undefined) p = p.parent;   // multi-material objects keep the tag on their parent
      var hot = null; p = o; while (p) { if (SPOT[p.name]) { hot = p.name; break; } p = p.parent; }
      var useK = null; p = o; while (p) { if (USE_NODES[p.name]) { useK = USE_NODES[p.name]; break; } p = p.parent; }   // the closet doors, the cube, the guitar
      var a = o.geometry.attributes, kind = a._lm_night ? 'vtx' : (man[g] ? 'lm' : 'amb');
      if (kind === 'vtx') [['aLmN', '_lm_night'], ['aLmP', '_lm_practical'], ['aLmL', '_lm_desklamp'], ['aLmD', '_lm_day']].forEach(function (x) { if (a[x[1]]) { o.geometry.setAttribute(x[0], a[x[1]]); o.geometry.deleteAttribute(x[1]); } });
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats = mats.map(function (m0) {
        var src = (m0.emissive && (m0.emissiveMap || m0.emissive.getHex())) ? glowSource(o, m0) : null;
        var key = m0.uuid + '|' + kind + '|' + g + '|' + (hot || '') + '|' + (src === 'desk' || src === 'floor' ? o.name : '') + '|' + (useK || '');
        var m = cache[key];
        if (!m) {
          // glowing things keep the standard shader (they need emission); everything else is albedo x baked light
          m = cache[key] = patch(src ? m0.clone() : toBasic(m0), kind);
          if (m.isMeshStandardMaterial) { m.metalness = 0; m.metalnessMap = null; }   // no reflections (measured: they doubled the cost of every pixel), so metal keeps its baked colour
          if (!/[?&]side=double/.test(q) && !m.transparent && !m.alphaTest) m.side = FrontSide;   // backs of closed objects are never seen (measured: ~25% of GPU time)
          if (kind === 'lm') {
            var G = groups[g] || (groups[g] = makeGroup(man[g], g)), u = m.userData;
            G.mats.push(m); u.uS = { value: G.s }; u.lmN = G.u[0]; u.lmP = G.u[1]; u.lmL = G.u[2]; u.lmD = G.u[3]; u.lmDay = G.day; m.defines = Object.assign({}, m.defines, { MR_LIVE: "" });
            m.lightMap = COMBINE ? G.rt.texture : black; m.lightMapIntensity = 1;
          }
          if (src) GLOWS.push({ m: m, base: src === 'string' ? STRING_GLOW : m.emissiveIntensity, src: src });
          if (hot) (hiMats[hot] = hiMats[hot] || []).push(m);
          if (useK) { (useMats[useK] = useMats[useK] || []).push(m); p = o; while (p && !USE_NODES[p.name]) p = p.parent; if (p) detMoving(m, p); }
          if (m.map && DET_LEVEL) m.map.anisotropy = DET_ANISO;   // surfaces seen at a slant (the floor, the desk) stay sharp
        }
        return m;
      });
      o.material = Array.isArray(o.material) ? mats : mats[0];
      if (o.name === 'moon') moons.push(o);
      // draw order: three.js sorts by distance to each object's centre, and the scenery outside is 170 m wide with its centre near the
      // room, so it was drawn FIRST and then painted over (measured: 3 ms of a 14 ms frame). Things outside go last, the room shell after the furniture.
      var top = o; while (top.parent && top.parent !== model) top = top.parent;
      if (/^(outdoor|moon)/.test(o.name) || /^(outdoor|moon)/.test(top.name)) o.renderOrder = 5;
      else if (/^(walls|floor)_static/.test(o.name) || /^(walls|floor)_static/.test(top.name)) o.renderOrder = 4;
    });
    if (solids.length) SOLID = solids;
    setupUse();
    // the wall clock tells the visitor's time: hands turn about the hub
    var hub = model.getObjectByName('clock_hub');
    if (hub) {
      var hc = new Vector3(); hub.getWorldPosition(hc); clockHands = [];
      ['clock_hand_hour', 'clock_hand_minute', 'clock_hand_second'].forEach(function (n, i) {
        var h = model.getObjectByName(n); if (!h) return;
        var c = new Box3().setFromObject(h).getCenter(new Vector3()), a0 = Math.atan2(c.y - hc.y, c.x - hc.x), piv = new Object3D();
        // the pivot lives in the model's own (unrotated) frame, so it sits on the hub and turns about the wall's normal. (The hands' parent is the
        // rotated 'clock' empty: a pivot there put the hub's world position in the wrong space and swung the hands around the room near the closet.)
        model.updateMatrixWorld(true); piv.position.copy(model.worldToLocal(hc.clone())); model.add(piv); piv.updateMatrixWorld(true); piv.attach(h); h.matrixAutoUpdate = true;
        clockHands.push({ piv: piv, a0: a0, i: i });
      });
    }
    scene.add(model);
    return Promise.all(nightJobs).then(function () { return laterJobs; });
  }).then(function (laterJobs) {
    if (meter) showProgress(meter.value()); setDay(); refreshLights();
    // the shaders compile beside the page, not inside it (it used to freeze for seconds with the bar full); at most 20 s, then draw anyway
    return Promise.race([renderer.compileAsync(scene, camera), new Promise(function (r) { setTimeout(r, 20000); })]).then(function () { return laterJobs; });
  }).then(function (laterJobs) {
    if (gaveUp) return;
    ready = true; showProgress(100); root.classList.remove('room-wait'); kick(); try { performance.mark('room-first-frame'); } catch (e) {}
    setTimeout(loadDetail, 400);   // the surface detail: after the first frames (room/detail.js)
    // the lamp and daylight layers come when the browser is idle after the first frames, one at a time (desk lamp, then the
    // other lamps, then daylight), so the first view is quick; each lamp fades on as its light arrives
    var ORDER = dayNow() > .001 ? [3, 2, 1] : [2, 1, 3];   // by day, daylight comes first of the rest
    laterJobs.sort(function (a, b) { return ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer); });
    var ric = window.requestIdleCallback || function (f) { return setTimeout(f, 120); };
    var i = 0; ric(function next() { if (i >= laterJobs.length) { later = true; dirty = true; kick(); return; } laterJobs[i++]().then(function () { dirty = true; kick(); next(); }, next); }, { timeout: 1500 });
    // the second version of the shaders (pre-mixed light), used once you stand still: now, before anything asks for it
    if (COMBINE) setTimeout(function () {
      var was = {}, g0; for (g0 in groups) { was[g0] = groups[g0].live.value; setLive(groups[g0], 0); }
      var done = renderer.compileAsync(scene, camera); for (g0 in groups) setLive(groups[g0], was[g0]);
      Promise.race([done, new Promise(function (r) { setTimeout(r, 20000); })]).then(function () { mixOk = true; dirty = true; kick(); });
    }, 2800);
  }).catch(function (e) { giveUp(e && e.message ? e.message : String(e)); });
  }
  // after giving up, the button on the still picture starts again from a fresh page (what did arrive is kept, so it is quicker)
  $$('[data-room-load]').forEach(function (b) { b.addEventListener('click', function () { if (gaveUp) { var u = new URL(location.href); u.searchParams.set('room', 'load'); location.replace(u.href); } }); });
  if (!HOLD) startLoad();
  else {   // the still picture until asked; the button sits under the hero text (index.html #roomLoad)
    settle();
    $$('[data-room-load]').forEach(function (b) { b.addEventListener('click', function () {
      if (gaveUp) return;
      root.classList.remove('no-webgl', 'room-hold'); root.classList.add('has-webgl', 'room-loading', 'room-wait'); window.scrollTo(0, 0);
      settled = false;   // the page waits for this load: room:settled fires again once the 3D room's first view is on (site.js whenReady)
      if (loaderEl) { loaderEl.hidden = false; loaderEl.classList.remove('is-done'); }
      dirtySize = true; startLoad(); kick(); document.dispatchEvent(new CustomEvent('room:load'));
    }); });
  }
  var later = false;
  /* the closet's inside (the interior and the backs of the doors) is hidden until a door opens, so its lightmaps are not part
     of the first download: they load when you come near the closet, point at a door or Tab to it (~0.23 MB), and a door
     waits for them (at most 1.5 s) so it never opens onto an unlit inside */
  var LAZY_GROUPS = { closet: 1 }, lazyJobs = [], lazyP = null, lazyDone = false;
  function loadLazy() {
    if (!lazyP) lazyP = Promise.all(lazyJobs.map(function (j) { return j().then(null, function () {}); })).then(function () { lazyDone = true; dirty = true; kick(); });
    return lazyP;
  }

