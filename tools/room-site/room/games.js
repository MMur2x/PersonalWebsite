  // room/games.js: the games, loaded the first time you start one. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* the games: loaded the first time you start one (assets/js/play-cube.js, play-guitar.js) */
  var PLAY_V = '13';
  function loadPlay(k) {
    var P = window.__mrPlay = window.__mrPlay || {};
    if (P[k]) return Promise.resolve(P[k]);
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'assets/js/play-' + k + '.js?v=' + PLAY_V; s.async = true;
      s.onload = function () { P[k] ? res(P[k]) : rej(new Error('play-' + k)); }; s.onerror = function () { rej(new Error('play-' + k)); };
      document.head.appendChild(s);
    });
  }
  var playOpen = false, playFrom = null, bonus = false, playSong, refocus = null;
  var music = new MusicLock(), musicH = {};   // one music source at a time: a guitar song pauses a record (it carries on afterwards); a record stops the guitar
  function claimMusic(src, h) { if (h) musicH[src] = h; var p = music.claim(src); if (p && musicH[p] && musicH[p].pause) musicH[p].pause(); }
  function releaseMusic(src) { var r = music.release(src); if (r && musicH[r] && musicH[r].resume) musicH[r].resume(); }
  function litLike(m0, opt) {   // a new material lit exactly like m0 (the same baked light, lamps and daylight), for a game's own parts: no seam at any hour
    var m = patch(new MeshBasicMaterial(opt || {}), m0.userData.kind || 'amb'), s = m0.userData, u = m.userData;
    if (s.kind === 'lm') {
      u.uS = s.uS; u.lmN = s.lmN; u.lmP = s.lmP; u.lmL = s.lmL; u.lmD = s.lmD; u.lmDay = s.lmDay; m.defines = Object.assign({}, m0.defines); m.lightMap = m0.lightMap; m.lightMapIntensity = 1;
      for (var g in groups) if (groups[g].mats.indexOf(m0) >= 0) { groups[g].mats.push(m); break; }
    }
    m.side = FrontSide; return m;
  }
  function startPlay(U) {
    if (playing) return;
    playing = U.kind; markTried(U.kind); playFrom = document.activeElement; keys = {}; joy[0] = joy[1] = 0; vel[0] = vel[1] = 0; setHover(null);
    var kind = U.kind; root.classList.add('playing', 'playing-' + U.kind); document.dispatchEvent(new CustomEvent('room:play', { detail: { on: true, kind: U.kind } }));
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var ctx = {
      T: { Group: Group, Mesh: Mesh, BufferGeometry: BufferGeometry, BufferAttribute: BufferAttribute, MeshMatcapMaterial: MeshMatcapMaterial, CanvasTexture: CanvasTexture, SRGBColorSpace: SRGBColorSpace,
           MeshBasicMaterial: MeshBasicMaterial, Vector3: Vector3, Vector2: Vector2, Quaternion: Quaternion, Matrix4: Matrix4, Raycaster: Raycaster, Color: Color, Box3: Box3 },
      scene: scene, camera: camera, calm: calm, node: U.node, rest: U.rest, parts: U.parts, kick: function () { kick(); }, audio: audio, sfx: SFX,
      out: function () { return SND.output(); }, sound: function (v) { if (v !== undefined) SND.set(!!v); return SND.on; },   // the site's master switch: sound() reads it, sound(true/false) sets it (a song switches it on). Calling it with nothing used to switch it off.
      unlocked: function () { return bonus; }, song: playSong,                          // the bonus song (everything found), and one to start straight away
      dim: function (a) { playDimTo = a; kick(); },
      view: function (v) { playView = v; kick(); },   // { e: [x, y, z], t: [x, y, z] } or null: where the camera should stand while playing
      hook: function (f) { if (f) hooks[kind] = f; else delete hooks[kind]; kick(); },   // f(dt) is called every frame (one per game, kept after the game closes until it passes null); return true while anything is still moving
      music: { claim: function (h) { claimMusic(kind, h); }, release: function () { releaseMusic(kind); } },   // h: { pause(), resume() }, called when another source starts / stops
      lit: function (m0, opt) { var m = litLike(m0, opt); U.mats.push(m); return m; },   // a material for the game's own parts, lit like m0 (glows with the rest on hover)
      light: function () { return lightLevel(DAYL[1]); },   // how bright the desk is right now, for objects with no baked light
      lightAt: function (P) { return lightAt(P); },   // the light's direction and colour at P (see lightAt)
      exit: function () { stopPlay(); }
    };
    playSong = undefined;
    loadPlay(U.kind).then(function (mod) { if (playing === U.kind) { playOpen = true; mod.open(ctx); } }, function (e) { if (window.console) console.warn('Mayne\'s Room:', e.message); stopPlay(); });
    kick();
  }
  /* leaving walk mode with something open: the game closes itself the way its own Done / Esc does (its listeners and sounds go,
     the cube or the guitar goes back in its place, then it calls exit); one still loading never opens */
  function closePlay() {
    if (!playing) return; var m = window.__mrPlay && window.__mrPlay[playing];
    if (playOpen && m && m.close) m.close(); else stopPlay();
  }
  function stopPlay() {
    if (!playing) return;
    var k = playing; playing = null; playOpen = false; playView = null; playDimTo = 0; keys = {}; joy[0] = joy[1] = 0; vel[0] = vel[1] = 0;
    root.classList.remove('playing', 'playing-' + k); document.dispatchEvent(new CustomEvent('room:play', { detail: { on: false, kind: k } }));
    var back = chips.filter(function (c) { return c.U.kind === k; })[0];
    if (!free) { refocus = null; var W = $('#dock [data-explore]'); if (W) W.focus({ preventScroll: true }); }   // it closed because you left walk mode: its chip is gone, so focus goes to the button that brings you back
    else if (back && back.shown) back.el.focus({ preventScroll: true });
    else if (back) { refocus = { c: back, until: performance.now() + 3000 }; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }   // its chip shows once the camera is back: focus goes there then
    else if (playFrom && playFrom.focus && document.contains(playFrom)) playFrom.focus({ preventScroll: true });
    kick();
  }
