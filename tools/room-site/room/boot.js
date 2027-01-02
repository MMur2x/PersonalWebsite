  // room/boot.js: boot and the public API (window.Room). A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ boot */
  resize(); setDay();
  if (window.pageYOffset > 4) { intro = 1; }          // arriving mid-page: skip the intro
  last = performance.now(); kick();

  if (/[?&]debug/.test(q)) window.__room = { SPOT: SPOT, OCC: OCC, blocked: blocked, uW: uW, uL: uL, setClock: function (h) { todStart = h; todT0 = performance.now(); if (todPaused !== null) todPaused = todT0; todFixed = null; }, hour: function () { return hourNow(); }, stats: function () { var l = 0; for (var g in groups) l += groups[g].live.value; return { remixes: remixN, live: l }; }, groups: groups,
    remixAll: function () { for (var g in groups) groups[g].stale = true; updateMix(0, true); }, renderer: renderer, scene: scene, camera: camera, sky: sky, kick: function () { dirty = true; kick(); },
    lightAt: function (x, y, z) { var L = lightAt(new Vector3(x, y, z)); return { dir: L.dir.toArray(), color: L.color.toArray(), sun: L.sun, day: L.day, level: lightLevel(DAYL[0]) }; },   // measure/light-match.mjs
    uses: uses, pickAt: function (x, y) { var U = pickAt(x, y); return U ? U.key : null; }, use: function (k) { var U = uses[k]; if (U && !canInteract(U)) { setFree(true); setLanding(); } return use(U); }, hover: function () { return hoverU ? hoverU.key : null; }, tries: function () { return tryEls.map(function (T) { var r = T.el.getBoundingClientRect(); return { key: T.U.key, on: !!T.shown, tried: !!triedSet[T.U.key], x: T.x, y: T.y, k: T.k, box: { l: r.left, t: r.top, r: r.right, b: r.bottom } }; }); },
    walker: function () { return { pos: fpos.slice(), yaw: yaw, pitch: pitch, free: free, keys: Object.keys(keys).filter(function (k) { return keys[k]; }), joy: joy.slice() }; },
    lazy: function () { return { asked: !!lazyP, done: lazyDone }; },
    cards: function () { return cardEls.map(function (b, n) { var r = b.getBoundingClientRect(); return { on: !!b.shown, hot: cardHot === n, glow: !!(cardFx[n] && cardFx[n].visible), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }); }, boardOpen: function () { return boardOpen; },
    place: function (x, z, yw, pt) { fpos[0] = x; fpos[2] = z; if (yw !== undefined) yaw = yw; if (pt !== undefined) pitch = pt; collide(fpos); kick(); }, collide: function (x, z) { return collide([x, EYE, z]); },
    detail: function () { var mats = {}; scene.traverse(function (o) { if (o.isMesh) [].concat(o.material).forEach(function (m) { if (m.map && m.userData.kind) mats[m.uuid] = m.map.anisotropy; }); }); return { level: DET_LEVEL, on: uDetOn.value, aniso: DET_ANISO, tiles: uDetT.value.image.depth, tilesAniso: uDetT.value.anisotropy, maps: Object.keys(mats).map(function (k) { return mats[k]; }) }; },   // checks/detail-check.mjs
    pixelRatio: function () { return renderer.getPixelRatio(); }, packed: PACKED,
    sound: function () { return { on: SND.on, made: SND.made, gain: SND.made ? SND.output().gain.value : null }; }, layers: function () { return { need: layerNeed.slice(), got: layerGot.slice() }; }, focusPose: focusPose };
  window.Room = {
    lamp: function () { lampOn = !lampOn; kick(); return lampOn; },
    // the day/night switch on the window: Room.daylight() says which it shows, Room.daylight(true / false) flips it as a click does
    daylight: function (d) { if (d !== undefined) dnSet(!!d); return dnIsDay(); },
    goTo: function (stop) { var max = film.offsetHeight - window.innerHeight; window.scrollTo({ top: STOPS[stop] * max, behavior: calm ? 'auto' : 'smooth' }); },
    focus: function (key) { if (SPOT[key]) { focus = key; kick(); } },
    // the Projects drawer is open (site.js): its four cards become buttons of their own; false hides them again
    board: function (v) { if (!!v !== boardOpen) SFX.drawer(!!v); boardOpen = !!v; if (!boardOpen) cardHover(-1); dirty = true; kick(); },
    // closing the drawer: back to where you were. Walking, the place and heading you had when you clicked (fpos, yaw and pitch
    // are left alone while the camera is at the object), so the camera eases back there and the walk bar and stick return with it
    blur: function () { focus = null; kick(); },
    explore: function (v) { setFree(!!v); }, exploring: function () { return free; },
    landing: function () { return landing; },   // the landing page (see setLanding): nothing in the room reacts
    move: function (x, y) { if (playing) { joy[0] = joy[1] = 0; return; } joy[0] = clamp(x, -1, 1); joy[1] = clamp(y, -1, 1); kick(); },   // on-screen stick: x strafes, y walks
    look: function (dx, dy) { if (!free || focus || playing) return; yaw += dx; pitch = clamp(pitch - dy, -PITCH_MAX, PITCH_MAX); kick(); },
    playing: function () { return playing; },
    home: function (key) { var s = SPOT[key]; return s ? s[3][s[3].length - 1] : 0; },
    time: function (h) { todFixed = (h === null || h === undefined) ? null : ((+h % 24) + 24) % 24; dirty = true; kick(); return hourNow(); },
    stops: STOPS, progress: function () { return p; },
    ready: function () { return ready && later; }, profile: PROFILE, held: function () { return HOLD && !loadStarted; },
    sound: function (v) { if (v !== undefined) { SND.set(v); if (v) SND.output(); } return SND.on; },   // the speaker button (site.js): on/off for this visit only; switching on (a click) also unlocks audio (iOS)
    unlock: function () { bonus = true; },                                       // everything found: the guitar's bonus song and the bonus record
    // the "Now playing" pill in the dock (site.js): 'toggle' / 'stop' the record that is still playing, or 'open' the record player again
    record: function (cmd) {
      var R = window.__mrPlay && window.__mrPlay.records, U = uses.records;
      if (cmd === 'open') { if (!ready || !U || playing) return false; if (!free) setFree(true); focus = null; startPlay(U); return true; }
      return R && R.remote ? R.remote(cmd) : false;
    },
    playBonus: function () {   // the reward card's button: walk mode, then the guitar with the bonus song
      var U = uses.guitar; if (!ready || !U || playing) return false;
      bonus = true; if (!free) setFree(true); playSong = 6; startPlay(U); return true;
    },
    // measure: draw continuously for `seconds` and report real frame times
    bench: function (seconds) {
      return new Promise(function (res) {
        frames.length = 0; bench = true; kick();
        setTimeout(function () {
          bench = false; var a = frames.slice(5).sort(function (x, y) { return x - y; }), n = a.length, avg = a.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, n);
          var info = renderer.info.render;
          res({ profile: PROFILE, frames: n, fps: +(1000 / avg).toFixed(1), avgMs: +avg.toFixed(2), p95Ms: +(a[Math.floor(n * .95)] || 0).toFixed(2), worstMs: +(a[n - 1] || 0).toFixed(2), pixelRatio: renderer.getPixelRatio(), tier: tier, drawCalls: info.calls, triangles: info.triangles, gpu: (function () { try { var g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch (e) { return 'unknown'; } })() });
        }, seconds * 1000);
      });
    }
  };
