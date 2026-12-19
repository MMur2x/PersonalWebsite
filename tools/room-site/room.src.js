/* Mayne's Room: the fixed 3D scene behind the page (three.js).
   You stand INSIDE a photoreal bedroom baked in Blender (assets/models/room.glb) and never leave it.
   Scrolling walks you from the doorway to the desk, the shelf, the wall of frames and the bed;
   clicking an object walks you up to it. All lighting is baked into four lightmap layers
   (night, lamps, desk lamp, day) that are blended live, so a frame is cheap and is only drawn
   when something actually changes.
   Build: tools/room-site -> npm run build -> assets/js/room.js. Public API (window.Room) is the same
   as the old hand-written renderer, so site.js does not care which one is running. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector3, Vector4, Box3, Color, DataTexture, RGBAFormat,
  UnsignedByteType, LinearFilter, NoColorSpace, RGBFormat, MeshBasicMaterial, FrontSide, OrthographicCamera, WebGLRenderTarget, HalfFloatType, PlaneGeometry, AgXToneMapping, SRGBColorSpace, ShaderChunk, Mesh, SphereGeometry,
  ShaderMaterial, BackSide, Object3D, MathUtils, CustomBlending, OneFactor, OneMinusSrcAlphaFactor,
  Raycaster, Vector2, Quaternion, Matrix4, Group, BufferGeometry, BufferAttribute, MeshMatcapMaterial, CanvasTexture, SrcAlphaFactor, AdditiveBlending,
  MeshStandardMaterial, AnimationMixer, LoopOnce, LoopRepeat
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { progressMeter, soundMaster, MusicLock } from './lib/core.js';
import { makeSfx } from './lib/sfx.js';

(function () {
  'use strict';
  var canvas = document.getElementById('stage'), root = document.documentElement;
  if (!canvas) return;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  var settled = false;
  function settle() { root.classList.remove('room-wait'); if (settled) return; settled = true; root.classList.remove('room-loading'); document.dispatchEvent(new CustomEvent('room:settled')); }
  function noWebGL(why) {
    if (why && window.console) console.warn('Mayne\'s Room:', why);
    root.classList.remove('has-webgl', 'room-loading'); root.classList.add('no-webgl'); settle();
  }

  /* ------------------------------------------------------------ renderer */
  var renderer, LOWGPU = false;
  try {
    // integrated / phone GPUs (measured on Intel Iris Xe): 4x MSAA cost ~25% of the frame, so they draw without it at 1x resolution
    var gpuName = (function () { try { var c = document.createElement('canvas').getContext('webgl'), x = c && c.getExtension('WEBGL_debug_renderer_info'), n = x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; var l = c && c.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return n || ''; } catch (e) { return ''; } })();
    LOWGPU = /[?&]gpu=high/.test(location.search) ? false : /intel|iris|uhd|hd graphics|mali|adreno|powervr|swiftshader|llvmpipe|microsoft basic/i.test(gpuName) || /[?&]gpu=low/.test(location.search);
    var aaQ = /[?&]aa=([01])/.exec(location.search);
    renderer = new WebGLRenderer({ canvas: canvas, antialias: aaQ ? aaQ[1] === '1' : (!LOWGPU && (window.devicePixelRatio || 1) < 2), alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch (e) { noWebGL(e.message); window.Room = null; return; }
  /* Save-Data, or a 2G / very slow connection: the room is ~6-13 MB, so the page stays on the still picture (the same layout as
     without WebGL) with a "Load the 3D room" button. ?hold forces this; ?room=load skips it. */
  var conn = navigator.connection || {}, HOLD = /[?&]hold/.test(location.search) || (!/[?&]room=load/.test(location.search) &&
    (conn.saveData === true || /^(slow-2g|2g)$/.test(conn.effectiveType || '') || (conn.effectiveType === '3g' && conn.downlink > 0 && conn.downlink < .7)));
  if (HOLD) root.classList.add('no-webgl', 'room-hold'); else root.classList.add('has-webgl', 'room-loading');
  if (LOWGPU) root.classList.add('low-gpu');
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = AgXToneMapping; renderer.setClearColor(0x050608, 1);
  var q = location.search;
  var coarse = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 820;
  var MOBILE = /[?&]room=mobile/.test(q) || (!/[?&]room=desktop/.test(q) && ((coarse && small) || (navigator.deviceMemory || 8) <= 4 || renderer.capabilities.maxTextureSize < 4096));
  var PROFILE = MOBILE ? 'mobile' : 'desktop', BASE = 'assets/models/';
  var PREMIX = +((/[?&]pm=(\d+)/.exec(q) || [])[1]) || (MOBILE ? 512 : 1024);   // lightmap pre-mix size (?pm= to compare)
  var MV = '?v=12';   // model version: bump whenever room*.glb or the lightmaps are rebuilt, so caches never mix old and new
  var GLB = BASE + (MOBILE ? 'room-mobile.glb' : 'room.glb') + MV, LMDIR = BASE + 'lightmaps/' + PROFILE + '/';
  if (/[?&]debug/.test(q)) { var pre = Array.prototype.map.call(document.querySelectorAll('link[rel="preload"][as="fetch"]'), function (l) { return l.getAttribute('href'); });   // index.html starts these downloads early
    if (pre.length && pre.indexOf(GLB) < 0) console.warn('room: index.html preloads ' + pre[0] + ' but the room loads ' + GLB + ': keep the two in step'); }
  var scene = new Scene(), camera = new PerspectiveCamera(52, 1, .05, 1500);

  /* ------------------------------------------------------------ the room. 6.7 m wide (x), 5.8 m deep (z), 2.9 m tall. Back wall z=0, left wall x=0. */
  var W = 6.7, D = 5.8;
  /* camera: first person. ONE TIMELINE (p is scroll progress through #film).
     Each row is [p, where you stand, what you look at]. Eye height is about 1.6 m and every position is inside the room. */
  var CAM = [
    [0.00, [5.0, 1.62, 5.3], [1.9, 1.05, .9]],      // the doorway
    [0.06, [4.9, 1.62, 5.15], [1.9, 1.05, .9]],
    [0.20, [2.4, 1.52, 3.25], [1.45, 1.12, .3]],     // the desk
    [0.30, [2.3, 1.52, 3.1], [1.45, 1.12, .3]],
    [0.42, [2.35, 1.5, 2.75], [.1, 1.05, 2.25]],      // the shelf
    [0.52, [2.25, 1.5, 2.85], [.1, 1.05, 2.25]],
    [0.64, [2.45, 1.6, 4.3], [0, 1.85, 3.95]],        // the wall of frames
    [0.74, [2.3, 1.6, 4.35], [0, 1.85, 3.95]],
    [0.86, [3.0, 1.62, 3.8], [3.75, 1.15, .6]],      // the bed and the window
    [1.00, [3.1, 1.62, 3.65], [3.8, 1.15, .6]]
  ];
  var STOPS = [0, .25, .47, .69, .93];
  function camAt(p) {
    for (var i = 1; i < CAM.length; i++) if (p <= CAM[i][0]) {
      var a = CAM[i - 1], b = CAM[i], t = smooth((p - a[0]) / (b[0] - a[0]));
      return [[lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t), lerp(a[1][2], b[1][2], t)], [lerp(a[2][0], b[2][0], t), lerp(a[2][1], b[2][1], t), lerp(a[2][2], b[2][2], t)]];
    }
    var l = CAM[CAM.length - 1]; return [l[1], l[2]];
  }

  /* hotspots: name: [x, y, z, stops where it is offered (the last one is its home), viewing distance, (optional) the direction
     to look at it from: [dx, dz] away from the object, for things you see side-on from the tour], (optional) a view of its own.
     x, y, z are replaced by the spot_<name> markers in room.glb once it has loaded. */
  // (optional, last) where opening it looks instead: [x, y, z, distance]. The pinboard opens on a view of the whole board, a
  // little closer than the other objects' (1.3 m), so its four cards are big enough to read and pick beside the drawer.
  var BOARD = [.03, 1.58, 1.05, 1.3];
  var SPOT = {
    monitor: [1.66, 1.225, .33, [0, 1], 1.45], laptop: [2.45, 1.02, .56, [1], 1.05], paper: [.73, .82, .83, [1], .95], lamp: [.92, 1.3, .32, [1], 1.15],
    calendar: [.71, 1.8, .02, [1], 1.35], qr: [2.58, 1.83, .02, [1], 1.35], books: [.3, .72, 2.62, [0, 2], 1.35], diploma: [.05, 1.61, 3.06, [2], 1.1], cap: [.17, 2.0, 2.41, [2], 1.15],
    frames: [.04, 2.05, 4.2, [0], 1.6], f0: [.04, 1.6, 3.72, [3], 1.15], f1: [.04, 1.6, 4.22, [3], 1.15], f2: [.04, 1.6, 4.72, [3], 1.15], f3: [.04, 2.28, 3.97, [3], 1.15], f4: [.04, 2.28, 4.47, [3], 1.15],
    portrait: [3.21, .69, .24, [4], 1.0], phone: [3.2, .52, .49, [4], .95], window: [4.55, 1.92, -.06, [0, 4], 2.0], bag: [3.95, .82, 2.22, [4], 1.2],
    projects: [.03, 1.83, 1.05, [1, 2], 1.3, [1, .22], BOARD]   // the pinboard on the left wall, beside the desk (its dot on the top of the frame, between the top two pins, clear of the shelf stop's note card)
  };
  /* the four cards pinned on the board (red Homework Tracker, blue Crypto, amber This Portfolio, green QR): one object with one
     dot until the Projects drawer is open; then, and only then, each card is a button of its own (index.html .boardcard) laid
     over the card, with a soft grey glow on hover like the toys. Centres from spot_pin1-4 in room.glb (on each card); the cards
     are 40.4 x 23.4 cm, 11.6 cm apart across and 3.8 cm up and down. */
  // where else the board's dot may sit when its own place (spot_projects, the top of the frame) is off screen or under a note:
  // the frame's top left corner, its left edge, its top right corner
  var BOARD_ALT = [[.03, 1.84, 1.45], [.03, 1.58, 1.52], [.03, 1.84, .65]];
  var CARDS = [[.018, 1.715, 1.31], [.018, 1.712, .79], [.018, 1.445, 1.30], [.018, 1.448, .80]], CARD_HW = .202, CARD_HH = .117, CARD_MID = [1.579, 1.05];
  function stationEye(stop) { return camAt(Math.min(1, STOPS[stop] + .03))[0]; }
  function inRoom(e) { e[0] = clamp(e[0], .45, W - .45); e[2] = clamp(e[2], .45, D - .4); return e; }
  function focusPose(key) { // stand a comfortable distance from the object, on the line back to where you were standing
    var s = SPOT[key], a = s[6] || s, se = stationEye(s[3][s[3].length - 1]), dx = s[5] ? s[5][0] : se[0] - a[0], dz = s[5] ? s[5][1] : se[2] - a[2], l = Math.hypot(dx, dz) || 1, d = s[6] ? s[6][3] : s[4];
    if (key === 'projects' && VW / Math.max(1, VH) < .9) d *= 1.35;   // a phone: the whole board fits across the screen, above the drawer
    return [inRoom([a[0] + dx / l * d, clamp(a[1] + .42, 1.18, 1.66), a[2] + dz / l * d]), [a[0], a[1], a[2]]];
  }
  var spots = $$('[data-spot]').map(function (el) { var k = el.getAttribute('data-spot'), s = SPOT[k]; return s ? { el: el, key: k, p: s } : null; }).filter(Boolean);
  var hi = null;   // the hotspot whose dot the pointer is on: its object glows a little
  spots.forEach(function (s) {
    s.el.addEventListener('pointerenter', function () { hi = s.key; kick(); }); s.el.addEventListener('pointerleave', function () { hi = null; kick(); });
    s.el.addEventListener('focus', function () { hi = s.key; kick(); }); s.el.addEventListener('blur', function () { hi = null; kick(); });
  });

  /* furniture footprints [x0, z0, x1, z1] for walking; replaced by the col_* boxes in room.glb */
  var SOLID = [[.45, .12, 2.95, 1.06], [3.5, .06, 5.85, 2.5], [0, 2.0, .34, 3.3], [6.1, 3.75, 6.7, 4.95], [2.99, .12, 3.43, .6], [1.24, 1.42, 1.86, 2.04], [.11, 3.61, .45, 3.95], [3.85, 5.4, 4.15, 5.7], [0, 4.04, .3, 4.9], [2.83, 5.5, 3.07, 5.74], [3.23, 5.3, 3.67, 5.74], [6.0, .15, 6.55, .65], [6.36, 3.11, 6.7, 3.73], [6.43, 2.73, 6.7, 3.13], [.14, 4.98, 1.1, 5.66], [6.05, 5.2, 6.6, 5.62], [6.2, 5.6, 6.5, 5.8]];
  var OCC = [];   // the same boxes in 3D, used to hide dots that furniture is in front of

  /* ------------------------------------------------------------ baked light: four layers per area of the room.
     Files store (irradiance / scale) ^ (1/gamma); manifest.json has each file's scale and the gamma (2.2 before room v2, 3.0 since).
     light = fill(night * room + lamps * a + desklamp * b) + day * daylight * room   (lamps still add a little by day) */
  var LAYERS = ['night', 'practical', 'desklamp', 'day'];
  var black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat, UnsignedByteType); black.channel = 1; black.needsUpdate = true;
  var uW = { value: new Vector4(0, 0, 0, 0) };          // room light (moon), lamps, desk lamp, daylight amount
  var uLG = { value: 2.2 };                              // lightmap decode gamma, from manifest.json
  var uAmb = { value: new Color(0, 0, 0) };              // a little light for the few small things that have no baked light (cables, mug handle)
  var uVS = { value: new Vector4(0, 0, 0, 0) };          // plant vertex-light scales
  var uDT = { value: new Color(1, 1, 1) };               // the daylight's colour: white by day, warmer at golden hour (setDay)
  var uSunD = { value: new Vector4(0, 1, 0, 0) };        // towards the sun (world), and how strong its patch through the window is (0: none)
  var uSunC = { value: new Color(1, 1, 1) };             // the sun's colour (from its colour temperature)
  /* night fill: the bake leaves the corners away from the lamps very dark. Night light below 'ref' is raised along a
     curve (strength, ref, gamma); brighter light is untouched. ?lift=0,1,1 turns it off. */
  var LIFT = (q.match(/[?&]lift=([\d.]+),([\d.]+),([\d.]+)/) || [0, 1, .9, .6]).slice(1).map(Number);   // room v2: gentler curve (.45 -> .6); the new bake's corners are brighter and .45 looked milky
  var uL = { value: new Vector3(LIFT[0], Math.max(.001, LIFT[1]), LIFT[2]) };
  var LIFT_FN = 'uniform vec3 uL;\nvec3 mrLift(vec3 L) { if (uL.x < .001) return L; float y = max(dot(L, vec3(.2126, .7152, .0722)), 1e-5);\n' +
    '  return L * mix(1., clamp(pow(y / uL.y, uL.z - 1.), 1., 4.), uL.x); }\n';
  /* Each area's light is pre-mixed into two small float textures, once the lamps have stopped changing (two areas per
     frame): the room at full night and the room at full day. Pixels then read one of them, or crossfade the two at dawn
     and dusk with one number (the daylight, uW.w), so a changing sky never needs a re-mix and never changes the shader.
     (Before play-v1 the daylight also scaled the lamp weight, so every area went stale and drew live for the whole of
     dawn and dusk.) While lamps fade, or without float render targets, pixels mix the layers themselves ("live").
     The two ways are two compiled versions of the shader (MR_LIVE), both compiled up front; only the lamps switch between them. */
  var uDP = { value: 0 };   // how much the 'practical' layer (lamps, string lights) fades back by full day: DAY_PRACTICAL, set below
  /* the sun through the window: a pixel is in the sun patch if a ray from it towards the sun leaves through a pane (x 3.84-4.53
     and 4.57-5.26, y 1.35-2.50 at z -0.085) without passing the headboard, the mattress or the nightstand. The patch's edge
     blurs with the distance to the window (the sun is 0.53 degrees across: ~0.0093 x the distance). The daylight bake has
     the sky's light only, so the sun's own is added here; no shadow map, no extra pass, nothing to re-mix. */
  // (the room's meshes carry no normals, to keep the download small: the surface's facing comes from the pixel's neighbours)
  var SUN_FN = 'uniform vec4 uSunD; uniform vec3 uSunC; varying vec3 vMrW;\n' +
    'vec3 mrN() { vec3 n = normalize(cross(dFdx(vMrW), dFdy(vMrW))); return dot(n, cameraPosition - vMrW) < 0. ? -n : n; }\n' +
    'float mrClear(vec3 o, vec3 d, vec3 lo, vec3 hi, float tMax) { vec3 dd = mix(d, vec3(1e-5), vec3(lessThan(abs(d), vec3(1e-5)))); vec3 a = (lo - o) / dd, b = (hi - o) / dd;\n' +
    '  vec3 n = min(a, b), f = max(a, b); float t0 = max(max(n.x, n.y), n.z), t1 = min(min(f.x, f.y), f.z); return (t1 > max(t0, .02) && t0 < tMax) ? 0. : 1.; }\n' +
    'vec3 mrSun(vec3 P, vec3 N) { if (uSunD.w < .001) return vec3(0.);\n' +
    // (the facing is per triangle: anything clearly facing the sun takes all of it. The pillows by the headboard are left out:
  // their low-poly wrinkles would light in blocks)
    '  vec3 L = uSunD.xyz; float nl = smoothstep(0., .3, dot(N, L)); if (nl <= 0. || L.z > -.02 || P.z < -.06) return vec3(0.);\n' +
    '  if (P.x > 3.43 && P.x < 5.94 && P.y > .6 && P.z < .66) return vec3(0.);\n' +
    '  float t = (-.085 - P.z) / L.z; vec3 Q = P + L * t; float e = .0093 * t + .006;\n' +
    '  float w = smoothstep(3.84 - e, 3.84 + e, Q.x) * (1. - smoothstep(5.26 - e, 5.26 + e, Q.x)) * (1. - smoothstep(4.53 - e, 4.53 + e, Q.x) * (1. - smoothstep(4.57 - e, 4.57 + e, Q.x)))\n' +
    '    * smoothstep(1.35 - e, 1.35 + e, Q.y) * (1. - smoothstep(2.50 - e, 2.50 + e, Q.y)); if (w < .001) return vec3(0.);\n' +
    '  w *= mrClear(P, L, vec3(3.43, 0., -.1), vec3(5.94, 1.08, .2), t) * mrClear(P, L, vec3(3.43, 0., .2), vec3(5.94, .56, 2.9), t) * mrClear(P, L, vec3(2.99, 0., .12), vec3(3.43, .55, .6), t);\n' +
    '  return uSunC * (uSunD.w * nl * w); }\n';
  var SUN_VTX = ['#include <begin_vertex>', '#include <begin_vertex>\n vMrW = (modelMatrix * vec4(transformed, 1.)).xyz;'];
  var LM_PARS = LIFT_FN + SUN_FN + 'uniform sampler2D lmN; uniform sampler2D lmP; uniform sampler2D lmL; uniform sampler2D lmD; uniform sampler2D lmDay; uniform vec4 uS; uniform vec4 uW; uniform float uDP; uniform vec3 uDT;\n' +
    // explicit level 0 (the lightmaps have no mipmaps): reads inside the branches below can then really be skipped
    'uniform float uLG; vec3 mrDec(sampler2D t, vec2 uv) { return pow(textureLod(t, uv, 0.).rgb, vec3(uLG)); }\n' +
    'vec3 mrLM(vec2 uv) { vec3 n;\n' +
    '#ifdef MR_LIVE\n' +
    '  float pw = uW.y * (1. - uDP * uW.w);\n' +
    '  n = mrDec(lmN, uv) * (uS.x * uW.x);\n' +
    '  if (pw > .001) n += mrDec(lmP, uv) * (uS.y * pw);\n' +
    '  if (uW.z > .001) n += mrDec(lmL, uv) * (uS.z * uW.z);\n' +
    '  n = mrLift(n * PI);\n' +
    '  if (uW.w > .001) n += mrDec(lmD, uv) * uDT * (uS.w * uW.x * uW.w * PI);\n' +
    '#else\n' +
    '  if (uW.w < .001) n = textureLod(lightMap, uv, 0.).rgb;\n' +
    '  else if (uW.w > .999) n = textureLod(lmDay, uv, 0.).rgb * uDT;\n' +
    '  else n = mix(textureLod(lightMap, uv, 0.).rgb, textureLod(lmDay, uv, 0.).rgb * uDT, uW.w);\n' +
    '#endif\n' +
    '  return n; }\n';
  function setLive(G, v) {   // switch an area between the live and the pre-mixed shader (both are compiled up front)
    if (G.live.value === v) return; G.live.value = v;
    for (var i = 0; i < G.mats.length; i++) { var m = G.mats[i]; m.defines = m.defines || {}; if (v) m.defines.MR_LIVE = ''; else delete m.defines.MR_LIVE; m.needsUpdate = true; }
  }
  var COMBINE = !/[?&]combine=0/.test(q) && renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
  /* the two pre-mixes per area are stored as packed floats (R11F_G11F_B10F, 4 bytes a texel) where the GPU can draw into
     them, so the pair takes the memory the single half-float texture used to (8 bytes a texel). Otherwise half floats. */
  var PACKED = COMBINE && !/[?&]packed=0/.test(q) && renderer.extensions.has('EXT_color_buffer_float') && (function () {
    try {
      var t = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBFormat, depthBuffer: false, generateMipmaps: false }), gl = renderer.getContext();
      t.texture.internalFormat = 'R11F_G11F_B10F'; renderer.setRenderTarget(t);
      var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; renderer.setRenderTarget(null); t.dispose(); return ok;
    } catch (e) { renderer.setRenderTarget(null); return false; }
  })();
  function mixTarget(size) {
    var t = new WebGLRenderTarget(size, size, { type: HalfFloatType, format: PACKED ? RGBFormat : RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
    if (PACKED) t.texture.internalFormat = 'R11F_G11F_B10F';
    t.texture.channel = 1; return t;
  }
  var groups = {}, remixN = 0, wNow = new Vector3(), wPrev = new Vector3(-1, -1, -1), wStill = 0;
  var MIX_BUDGET = 2 * 2 * 512 * 512;   // texels re-mixed per frame (two areas, night and day each)
  var mixCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), mixScene = new Scene();
  var mixMat = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t0: { value: black }, t1: { value: black }, t2: { value: black }, t3: { value: black }, uDm: { value: 0 }, uPw: { value: 0 }, uS: { value: new Vector4() }, uW: uW, uL: uL, uLG: uLG, uB: { value: +((q.match(/[?&]lmblur=([\d.]+)/) || [0, 1])[1]) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: LIFT_FN + 'uniform sampler2D t0; uniform sampler2D t1; uniform sampler2D t2; uniform sampler2D t3; uniform float uDm; uniform float uPw; uniform vec4 uS; uniform vec4 uW; varying vec2 vUv;\n' +
      // 4 bilinear taps 1 texel off-centre = a 4x4 box: smooths the 4x4 compression blocks that the night fill would otherwise show
      'uniform float uB; uniform float uLG; vec3 e(sampler2D t, vec2 p) { return pow(texture2D(t, p).rgb, vec3(uLG)); }\n' +
      'vec3 d(sampler2D t) { vec2 o = uB / vec2(textureSize(t, 0));\n' +
      '  return .25 * (e(t, vUv + vec2(-o.x, -o.y)) + e(t, vUv + vec2(o.x, -o.y)) + e(t, vUv + vec2(-o.x, o.y)) + e(t, vUv + o)); }\n' +
      'void main() { vec3 n = d(t0) * uS.x * uW.x; if (uPw > .001) n += d(t1) * uS.y * uPw; if (uW.z > .001) n += d(t2) * uS.z * uW.z;\n' +
      '  n = mrLift(3.14159265 * n); if (uDm > .001) n += d(t3) * (uS.w * uW.x * uDm * 3.14159265);\n' +
      '  gl_FragColor = vec4(n, 1.); }'
  });
  var mixQuad = new Mesh(new PlaneGeometry(2, 2), mixMat); mixQuad.frustumCulled = false; mixScene.add(mixQuad);
  function mixGroup(G) {   // both pre-mixes of one area: full night, and full day (daylight in, lamps faded back by uDP)
    var u = mixMat.uniforms; u.t0.value = G.u[0].value; u.t1.value = G.u[1].value; u.t2.value = G.u[2].value; u.t3.value = G.u[3].value; u.uS.value.copy(G.s);
    u.uDm.value = 0; u.uPw.value = uW.value.y; renderer.setRenderTarget(G.rt); renderer.render(mixScene, mixCam);
    u.uDm.value = 1; u.uPw.value = uW.value.y * (1 - uDP.value); renderer.setRenderTarget(G.rtD); renderer.render(mixScene, mixCam);
    G.w.copy(wNow); G.stale = false; setLive(G, 0); remixN++;
  }
  // once a frame: areas whose textures are out of date (the lamps changed) draw live; once the lamps have held still for
  // 0.3 s they are re-mixed, two a frame. The daylight never makes an area stale. Returns true while there is still work.
  function updateMix(dt, all, hold) {
    wNow.set(uW.value.x, uW.value.y, uW.value.z);
    if (Math.abs(wNow.x - wPrev.x) + Math.abs(wNow.y - wPrev.y) + Math.abs(wNow.z - wPrev.z) > 1e-4) { wPrev.copy(wNow); wStill = 0; } else wStill += dt;
    var budget = all ? Infinity : MIX_BUDGET, keep = renderer.getRenderTarget(), mixed = false, pending = false;
    for (var g in groups) {
      var G = groups[g];
      if (!G.stale && Math.abs(G.w.x - wNow.x) + Math.abs(G.w.y - wNow.y) + Math.abs(G.w.z - wNow.z) < .002) continue;
      G.stale = true;
      if (!COMBINE || (!all && (wStill < .3 || budget <= 0 || hold))) { setLive(G, 1); pending = pending || COMBINE; continue; }
      mixGroup(G); mixed = true; budget -= 2 * G.rt.width * G.rt.height;
    }
    if (mixed) renderer.setRenderTarget(keep);
    return pending || mixed;
  }
  var MAPS = ShaderChunk.lights_fragment_maps;
  var MAPS_LM = MAPS.replace('vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;', 'vec3 lightMapIrradiance = mrLM( vLightMapUv ) + mrSun( vMrW, mrN() );');
  var HI = '#include <emissivemap_fragment>\n totalEmissiveRadiance += (uHi < 0. ? vec3(.86) : vec3(1.0, .8, .55)) * abs(uHi) * .05;';   // uHi > 0: a hotspot's warm glow; < 0: a soft grey one (the things you can use)
  var VTX_PARS = LIFT_FN + 'attribute vec4 aLmN; attribute vec4 aLmP; attribute vec4 aLmL; attribute vec4 aLmD; uniform vec4 uW; uniform vec4 uVS; uniform float uDP; uniform vec3 uDT; varying vec3 vLm;\n';
  var VTX_MAIN = '#include <begin_vertex>\n vLm = mrLift(PI * (pow(aLmN.rgb, vec3(2.2)) * uVS.x * uW.x + pow(aLmP.rgb, vec3(2.2)) * uVS.y * uW.y * (1. - uDP * uW.w) + pow(aLmL.rgb, vec3(2.2)) * uVS.z * uW.z))\n' +
    '  + PI * pow(aLmD.rgb, vec3(2.2)) * uDT * uVS.w * uW.x * uW.w;';
  // MeshBasicMaterial: with no live lights and no reflections, colour = albedo x baked light. Same pixels as the PBR shader, far less work per pixel.
  var B_LM = 'vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );', B_LMADD = 'reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;';
  var B_ONE = 'reflectedLight.indirectDiffuse += vec3( 1.0 );', B_OUT = 'vec3 outgoingLight = reflectedLight.indirectDiffuse;';
  function sunUniforms(sh) { sh.uniforms.uDT = uDT; sh.uniforms.uSunD = uSunD; sh.uniforms.uSunC = uSunC; }
  function patchBasic(sh, u) {
    var f = 'uniform float uHi;\n' + sh.fragmentShader.replace(B_OUT, B_OUT + '\n outgoingLight += (uHi < 0. ? vec3(.86) : vec3(1.0, .8, .55)) * abs(uHi) * .05;');
    if (u.kind === 'lm') {
      sh.uniforms.lmN = u.lmN; sh.uniforms.lmP = u.lmP; sh.uniforms.lmL = u.lmL; sh.uniforms.lmD = u.lmD; sh.uniforms.lmDay = u.lmDay; sh.uniforms.uS = u.uS; sh.uniforms.uDP = uDP; sunUniforms(sh);
      sh.vertexShader = 'varying vec3 vMrW;\n' + sh.vertexShader.replace(SUN_VTX[0], SUN_VTX[1]);
      f = f.replace('#include <lightmap_pars_fragment>', '#include <lightmap_pars_fragment>\n' + LM_PARS).replace(B_LM, '').replace(B_LMADD, 'reflectedLight.indirectDiffuse += ( mrLM( vLightMapUv ) + mrSun( vMrW, mrN() ) ) * RECIPROCAL_PI;');
    } else if (u.kind === 'vtx') {
      sh.uniforms.uVS = uVS; sh.uniforms.uDP = uDP; sh.uniforms.uDT = uDT;
      sh.vertexShader = VTX_PARS + sh.vertexShader.replace('#include <begin_vertex>', VTX_MAIN);
      f = 'varying vec3 vLm;\n' + f.replace(B_ONE, 'reflectedLight.indirectDiffuse += vLm * RECIPROCAL_PI;');
    } else {
      sh.uniforms.uAmb = uAmb; f = 'uniform vec3 uAmb;\n' + f.replace(B_ONE, 'reflectedLight.indirectDiffuse += uAmb;');
    }
    sh.fragmentShader = f;
  }
  function toBasic(m0) {   // keep what is visible: colour texture, tint, transparency, cut-out
    return new MeshBasicMaterial({ name: m0.name, map: m0.map, color: m0.color, transparent: m0.transparent, opacity: m0.opacity, alphaTest: m0.alphaTest, alphaMap: m0.alphaMap, side: m0.side, depthWrite: m0.depthWrite, blending: m0.blending });
  }
  function patch(m, kind) {   // kind: 'lm' (lightmap on UV1), 'vtx' (plants: light per vertex), 'amb' (nothing baked)
    m.userData.kind = kind; m.userData.uHi = { value: 0 };
    m.onBeforeCompile = function (sh) {
      var u = this.userData; sh.uniforms.uW = uW; sh.uniforms.uL = uL; sh.uniforms.uLG = uLG; sh.uniforms.uHi = u.uHi;
      if (this.isMeshBasicMaterial) return patchBasic(sh, u);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uHi;\nvoid main() {').replace('#include <emissivemap_fragment>', HI);
      if (u.kind === 'lm') {
        sh.uniforms.lmN = u.lmN; sh.uniforms.lmP = u.lmP; sh.uniforms.lmL = u.lmL; sh.uniforms.lmD = u.lmD; sh.uniforms.lmDay = u.lmDay; sh.uniforms.uS = u.uS; sh.uniforms.uDP = uDP; sunUniforms(sh);
        sh.vertexShader = 'varying vec3 vMrW;\n' + sh.vertexShader.replace(SUN_VTX[0], SUN_VTX[1]);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lightmap_pars_fragment>', '#include <lightmap_pars_fragment>\n' + LM_PARS).replace('#include <lights_fragment_maps>', MAPS_LM);
      } else if (u.kind === 'vtx') {
        sh.uniforms.uVS = uVS; sh.uniforms.uDP = uDP; sh.uniforms.uDT = uDT;
        sh.vertexShader = VTX_PARS + sh.vertexShader.replace('#include <begin_vertex>', VTX_MAIN);
        sh.fragmentShader = 'varying vec3 vLm;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', MAPS + '\n irradiance += vLm;');
      } else {
        sh.uniforms.uAmb = uAmb;
        sh.fragmentShader = 'uniform vec3 uAmb;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', MAPS + '\n irradiance += uAmb * PI;');
      }
    };
    m.customProgramCacheKey = function () { return 'mr-' + kind + (m.isMeshBasicMaterial ? 'b' : 's'); };
    return m;
  }

  /* emissive things follow the lights coming on: [material or node name, which light] */
  var GLOWS = [];   // { m, base, src }
  var STRING_GLOW = 9;   // the string-light bulbs: bright enough to read as lit coloured glass at night (the bake's own value is its daytime one)
  function glowSource(node, mat) {
    var n = node.name, mn = mat.name;
    if (/^screen_|phone_screen/.test(mn)) return 'monitor';
    if (mn === 'G_desk_glow' || n === 'lamp_bulb') return 'desk';
    if (mn === 'G_rightwall_glow' || n === 'floor_lamp_bulb') return 'floor';
    if (mn === 'led_strip') return 'led';
    if (mn === 'fairy_bulb') return 'floor';   // the v3 string over the desk (warm white, with the floor lamp)
    if (/^fairy_bulb_/.test(mn)) return 'string';   // the v4 string round the room: red, amber, green, blue, pink
    if (n === 'moon') return 'moon';
    return 'base';   // lava lamp, console light: on whenever the room is
  }

  /* ------------------------------------------------------------ the sky outside the window: follows the visitor's clock */
  var sky = new Mesh(new SphereGeometry(1000, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { uDay: { value: 0 }, uDusk: { value: 0 }, uSun: { value: new Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: 'uniform float uDay; uniform float uDusk; uniform vec3 uSun; varying vec3 vD;\n' +
      'float h(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
      'void main() { float y = clamp(vD.y, -.2, 1.0);\n' +
      ' vec3 night = mix(vec3(.018, .025, .06), vec3(.004, .006, .02), smoothstep(0., .6, y));\n' +
      ' vec3 day = mix(vec3(.62, .74, .9), vec3(.22, .42, .78), smoothstep(0., .7, y));\n' +
      ' vec3 dusk = mix(vec3(1.0, .5, .25), vec3(.3, .25, .45), smoothstep(-.05, .45, y));\n' +
      ' vec3 c = mix(night, day, uDay); c = mix(c, dusk, uDusk * .75 * (1. - smoothstep(.2, .7, y)));\n' +
      ' float s = pow(max(dot(vD, uSun), 0.), 600.) * 30. + pow(max(dot(vD, uSun), 0.), 8.) * .25; c += vec3(1., .85, .6) * s * max(uDay, uDusk);\n' +
      ' vec3 g = floor(vD * 260.); float st = step(.9965, h(g)) * (1. - uDay) * smoothstep(.02, .2, y); c += st * (.5 + .5 * h(g + 3.1));\n' +
      ' gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
  }));
  sky.renderOrder = 10; sky.frustumCulled = false; scene.add(sky);   // drawn after the room, so only the pixels seen through the window pay for it

  /* the vignette (.shade) and the hero's reading scrim (.layer--hero::before), drawn as the last pass of the frame. As two
     full-screen CSS layers over the canvas the compositor blended them on every frame: ~3 ms a frame on Intel Iris Xe.
     Same gradients as in site.css (premultiplied, in display space, like CSS); the CSS copies stay for no-WebGL visitors. */
  var shadeMat = new ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uMob: { value: 0 }, uScrim: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float uMob; uniform float uScrim; varying vec2 vUv;' +
      ' vec4 pm(vec3 c, float a) { return vec4(c * a, a); } vec4 over(vec4 t, vec4 b) { return t + b * (1. - t.a); }' +
      ' void main() { float x = vUv.x, y = 1. - vUv.y; vec3 N = vec3(12., 10., 8.) / 255.; vec4 c;' +
      '  if (uMob < .5) {' +
      '   c = pm(N, .5 * clamp(1. - y / .14, 0., 1.));' +
      '   float d = length(vec2((x - .5) / 1.2, (y - .45) / .9)); c = over(pm(vec3(6., 5., 4.) / 255., .5 * clamp((d - .58) / .42, 0., 1.)), c);' +
      '   float u = x / .55; if (u < 1.) c = over(pm(N, uScrim * (u < .6 ? mix(.62, .38, u / .6) : mix(.38, 0., (u - .6) / .4))), c);' +
      '  } else {' +
      '   c = pm(N, y < .14 ? .5 * (1. - y / .14) : y < .5 ? 0. : .6 * clamp((y - .5) / .3, 0., 1.));' +
      '   float v = (y - .38) / .62; if (v > 0.) c = over(pm(N, uScrim * .7 * clamp(v / .3, 0., 1.)), c);' +
      '  }' +
      '  gl_FragColor = c; }'
  });
  var shadeQuad = new Mesh(new PlaneGeometry(2, 2), shadeMat); shadeQuad.frustumCulled = false; shadeQuad.renderOrder = 20; scene.add(shadeQuad);
  root.classList.add('room-shade');

  /* the time outside: it starts at your own clock and a whole day passes every DAY_LEN seconds. Room.time(15.5) pins it, Room.time(null) lets it run again. */
  var DAY_LEN = 360, todStart = (function () { var d = new Date(); return d.getHours() + d.getMinutes() / 60; })(), todT0 = performance.now(), todFixed = null;
  // the day stands still while the tab is hidden or a game / dialog dims the room, and carries on from there (no jump)
  var todPaused = null; function todPause(on) { var n = performance.now(); if (on && todPaused === null) todPaused = n; else if (!on && todPaused !== null) { todT0 += n - todPaused; todPaused = null; } }
  function hourNow() { if (todFixed !== null) return todFixed; var h = todStart + (calm ? 0 : ((todPaused === null ? performance.now() : todPaused) - todT0) / 1000 * 24 / DAY_LEN); return ((h % 24) + 24) % 24; }
  var dayAmt = 0, duskAmt = 0;
  function setDay() {
    var h = hourNow(); dayAmt = sstep(5.4, 7.4, h) * (1 - sstep(17.6, 19.6, h));
    duskAmt = Math.min(1, Math.exp(-Math.pow((h - 6.4) / 1.1, 2)) + Math.exp(-Math.pow((h - 18.6) / 1.1, 2)));
    var a = clamp((h - 6) / 12, -.04, 1.04) * Math.PI;
    sky.material.uniforms.uDay.value = dayAmt; sky.material.uniforms.uDusk.value = duskAmt;
    sky.material.uniforms.uSun.value.set(Math.cos(a) * .8, .1 + Math.sin(a) * .95, -.6).normalize();
    sunLight();
  }

  /* ------------------------------------------------------------ light for the sun patch and for things with no baked light
     Colour temperatures (research, tmp/reports): the sun ~2200 K just over the horizon, ~3500 K at golden hour, ~5500 K
     high; clear skylight ~7000 K and up. Kelvin -> RGB is Tanner Helland's fit, as three.js's ColorUtils.setKelvin. */
  var SUN_K = +((q.match(/[?&]sun=([\d.]+)/) || [0, 8])[1]);   // the sun patch's strength (?sun=0 turns it off)
  var sunCol = new Color(1, 1, 1), sunAmt = 0, golden = 0, kTmp = new Color();
  function kelvin(k, out) {   // a colour temperature as a linear colour of luminance 1
    var t = k / 100, r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -.1332047592), g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -.0755148492), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    out.setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, SRGBColorSpace);
    return out.multiplyScalar(1 / Math.max(1e-4, .2126 * out.r + .7152 * out.g + .0722 * out.b));
  }
  function sunLight() {
    var S = sky.material.uniforms.uSun.value, e = S.y;   // the sun's height: sin of its elevation
    kelvin(lerp(2200, 5600, sstep(.05, .7, e)), sunCol);
    sunAmt = dayAmt * sstep(.03, .2, e);
    golden = dayAmt * (1 - sstep(.12, .5, e));   // low sun: the skylight that comes in warms too
    uSunD.value.set(S.x, S.y, S.z, sunAmt * SUN_K); uSunC.value.copy(sunCol);
    uDT.value.setRGB(1, 1, 1).lerp(kelvin(3400, kTmp), golden * .45);
  }
  function sunThrough(P) {   // the same test as the shader's (mrSun), on the CPU, without the soft edge: 1 when P is in the sun patch
    var L = uSunD.value; if (sunAmt < .001 || L.z > -.02 || P.z < -.06) return 0;
    var t = (-.085 - P.z) / L.z, qx = P.x + L.x * t, qy = P.y + L.y * t;
    if (qx < 3.84 || qx > 5.26 || (qx > 4.53 && qx < 4.57) || qy < 1.35 || qy > 2.5) return 0;
    var B = [[3.43, 0, -.1, 5.94, 1.08, .2], [3.43, 0, .2, 5.94, .56, 2.9], [2.99, 0, .12, 3.43, .55, .6]], d = [L.x, L.y, L.z], o = [P.x, P.y, P.z];
    for (var i = 0; i < B.length; i++) {
      var t0 = -Infinity, t1 = Infinity;
      for (var a = 0; a < 3; a++) { var dd = Math.abs(d[a]) < 1e-5 ? 1e-5 : d[a], u0 = (B[i][a] - o[a]) / dd, u1 = (B[i][a + 3] - o[a]) / dd; t0 = Math.max(t0, Math.min(u0, u1)); t1 = Math.min(t1, Math.max(u0, u1)); }
      if (t1 > Math.max(t0, .02) && t0 < t) return 0;
    }
    return 1;
  }
  /* the light at a point, for things with no baked light (the pet, the cube): which way it mostly comes from (world, unit),
     its colour (luminance ~1: how bright stays the job of light()), the fill from above and from below, and whether the sun
     falls on it. Built from the same weights as the lightmaps, so it always agrees with the room: the window's cool
     skylight by day (and the sun if it reaches the point), the lamps' warm light at night, the desk lamp, a little moonlight. */
  var LAMP_AT = [4.0, 2.4, 5.55], DESK_AT = [.75, 1.25, .47], WIN_AT = [4.55, 1.92, -.08];
  var SKY_C = new Color(), LAMP_C = new Color(), DESK_C = new Color(), MOON_C = new Color(.62, .7, .9), WHITE_C = new Color(1, 1, 1);
  kelvin(7000, SKY_C); kelvin(2700, LAMP_C); kelvin(3000, DESK_C);
  function lightAt(P) {
    var day = uW.value.w, lamps = uW.value.y * (1 - DAY_PRACTICAL * day), desk = uW.value.z, moon = uW.value.x * (1 - day), sun = sunThrough(P) * sunAmt;
    var parts = [[day * 1.0, WIN_AT, SKY_C], [lamps * .9, LAMP_AT, LAMP_C], [desk * .3, DESK_AT, DESK_C], [moon * .2, WIN_AT, MOON_C]];
    var dir = new Vector3(), col = new Color(0, 0, 0), sum = 0, v = new Vector3();
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i][0]; if (w < 1e-4) continue; var A = parts[i][1];
      v.set(A[0] - P.x, A[1] - P.y, A[2] - P.z).normalize(); dir.addScaledVector(v, w); col.r += parts[i][2].r * w; col.g += parts[i][2].g * w; col.b += parts[i][2].b * w; sum += w;
    }
    if (sun > 0) { var ws = sun * 2.2, S = uSunD.value; dir.addScaledVector(v.set(S.x, S.y, S.z), ws); col.r += sunCol.r * ws; col.g += sunCol.g * ws; col.b += sunCol.b * ws; sum += ws; }
    if (sum < 1e-4) { dir.set(-.35, .8, .5); col.setRGB(1, .9, .78); sum = 1; } else col.multiplyScalar(1 / sum).lerp(WHITE_C, .6);   // a tint, not the full colour of the light
    dir.normalize(); if (dir.y < .25) { dir.y = .25; dir.normalize(); }   // never from below the bed
    var dw = clamp(day, 0, 1);
    return { dir: dir, color: col, up: new Color(.46, .44, .42).lerp(new Color(.42, .46, .52), dw), down: new Color(.2, .17, .14).lerp(new Color(.24, .22, .2), dw),
      sun: sun, day: dw, boost: 1 + .45 * sun };   // boost: how much brighter than light() a sunlit point is
  }

  /* ------------------------------------------------------------ load the room */
  var ready = false, hiMats = {}, model = null, clockHands = null, moons = [];
  var ktx2 = new KTX2Loader().setTranscoderPath('assets/vendor/basis/').detectSupport(renderer);
  var gltfLoader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  /* the loading bar: real bytes of everything the first view needs (the model and the first lightmaps), weighted by their
     expected sizes (manifest.json; the server's Content-Length when it is bigger), so it never goes backwards and is 100 only
     when the room can be drawn. role="progressbar" in index.html. */
  var loaderEl = $('#loader'), loaderPct = $('#loaderPct'), meter = null, glbSeen = null, shownPct = -1;
  function showProgress(v) {
    if (!loaderEl || v === shownPct) return; shownPct = v;
    loaderEl.setAttribute('aria-valuenow', String(v)); loaderEl.style.setProperty('--p', (v / 100).toFixed(3)); if (loaderPct) loaderPct.textContent = v + '%';
    if (v >= 100) { loaderEl.classList.add('is-done'); setTimeout(function () { loaderEl.hidden = true; }, calm ? 0 : 700); }
  }
  function partProgress(k) { return function (e) { if (meter && e && e.loaded) showProgress(meter.update(k, e.loaded, e.lengthComputable ? e.total : 0)); }; }
  var lmTex = {};   // file -> Promise<texture>
  function loadLM(file, first) {
    if (!lmTex[file]) lmTex[file] = ktx2.loadAsync(LMDIR + file + MV, first ? partProgress(file) : undefined).then(function (t) {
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
  var manifestP = fetch(LMDIR + 'manifest.json' + MV).then(function (r) { if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); }).then(function (m) {
    // the first view: the model and every area's night layer. Sizes from the manifest. Lamps and daylight follow at idle.
    var parts = { glb: (m.glb && m.glb[PROFILE]) || 1 };
    for (var g in m.groups) if (!LAZY_GROUPS[g]) { var e0 = m.groups[g][LAYERS[0]]; if (e0) parts[e0.file] = e0.bytes || 1; }
    meter = progressMeter(parts); if (glbSeen) meter.update('glb', glbSeen[0], glbSeen[1]); showProgress(meter.value());
    // the night lightmaps (and with them the basis decoder) start now, alongside the model, instead of after it has been parsed:
    // on a phone over 4G they used to wait ~6 s for it. loadLM keeps each promise, so the room's own jobs pick these up.
    if (!/[?&]early=0/.test(q)) for (var g1 in parts) if (g1 !== 'glb') loadLM(g1, true);
    return m;
  });
  var glbP = new Promise(function (res, rej) {
    gltfLoader.load(GLB, function (g) { if (meter) showProgress(meter.done('glb')); else glbSeen = [1, 1]; res(g); },
      function (e) { if (!e || !e.loaded) return; glbSeen = [e.loaded, e.lengthComputable ? e.total : 0]; if (meter) showProgress(meter.update('glb', glbSeen[0], glbSeen[1])); }, rej);
  });
  Promise.all([glbP, manifestP]).then(function (r) {
    var gltf = r[0], man = r[1].groups, vsc = (gltf.parser.json.extras || {}).vertexLightmapScale || {};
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
          if (useK) (useMats[useK] = useMats[useK] || []).push(m);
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
    renderer.compile(scene, camera);
    if (COMBINE) { var g0; for (g0 in groups) setLive(groups[g0], 0); renderer.compile(scene, camera); for (g0 in groups) setLive(groups[g0], 1); }   // both shader versions now, not mid-tour
    ready = true; root.classList.remove('room-wait'); kick(); try { performance.mark('room-first-frame'); } catch (e) {}
    // the lamp and daylight layers come when the browser is idle after the first frames, one at a time (desk lamp, then the
    // other lamps, then daylight), so the first view is quick; each lamp fades on as its light arrives
    var ORDER = dayNow() > .001 ? [3, 2, 1] : [2, 1, 3];   // by day, daylight comes first of the rest
    laterJobs.sort(function (a, b) { return ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer); });
    var ric = window.requestIdleCallback || function (f) { return setTimeout(f, 120); };
    var i = 0; ric(function next() { if (i >= laterJobs.length) { later = true; dirty = true; kick(); return; } laterJobs[i++]().then(function () { dirty = true; kick(); next(); }, next); }, { timeout: 1500 });
  }).catch(function (e) { noWebGL(e && e.message ? e.message : String(e)); });
  }
  if (!HOLD) startLoad();
  else {   // the still picture until asked; the button sits under the hero text (index.html #roomLoad)
    settle();
    $$('[data-room-load]').forEach(function (b) { b.addEventListener('click', function () {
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

  /* ------------------------------------------------------------ things you can use: the closet doors, the Rubik's cube, the guitar.
     Each is its own node in room.glb with its own materials (so only it lights up when you point at it). You point at it
     (within about 1.8 m when walking) and click, tap or press Enter. Hit tests run on pointer moves and clicks, and while
     the camera moves at most every 150 ms, never every frame. The doors also work from the tour; the cube and the guitar
     start only while you walk around. While a game is open every walking control is off; leaving it puts them back. */
  var USE_NODES = { closet_door_L: 'doorL', closet_door_L_in: 'doorL', closet_door_R: 'doorR', closet_door_R_in: 'doorR', rubik: 'cube', guitar: 'guitar',
    record_player: 'records', record_player_platter: 'records', record_player_disc: 'records', record_player_label: 'records', record_player_arm: 'records', records: 'records',   // records: the turntable and the crate of records beside it
    projects: 'board' };   // the pinboard: pointing at it glows it grey like the toys, and clicking it opens its drawer (the same as its dot)
  var USE_RANGE = 3.0, TOUR_RANGE = 6.5, HIT_PX = { touch: 34, mouse: 22 }, useMats = {}, uses = {}, useList = [], hoverU = null, playing = null, hooks = {}, playView = null, playDim = 0, playDimTo = 0;
  var ray = new Raycaster(), ndc = new Vector2(), ptr = null, ptrDown = null, lastPick = 0;
  var dimMat = new ShaderMaterial({   // the room dims behind a game: a full-screen quad drawn after the room and before the game's own objects
    depthTest: false, depthWrite: false, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uA: { value: 0 } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float uA; void main() { gl_FragColor = vec4(.035, .028, .022, uA); }'
  });
  var dimQuad = new Mesh(new PlaneGeometry(2, 2), dimMat); dimQuad.frustumCulled = false; dimQuad.renderOrder = 15; dimQuad.visible = false; scene.add(dimQuad);
  var DOOR_MAX = 105 * Math.PI / 180;   // both doors clear at 110 degrees (checked after the walkway move, which put the guitar and the amp beside the closet): the left door's edge reaches x 5.55, z 3.57 and never passes its hinge line (x 6.09), and the amp and guitar stand behind that line (x 6.36 and up); the right door stops 7 cm short of the sneaker boxes. The floor lamp, hamper and ball are by the room door now.
  function setupUse() {
    var node = function (n) { var o = model.getObjectByName(n); if (o) { o.matrixAutoUpdate = true; } return o; };
    ['L', 'R'].forEach(function (k) {
      var d = node('closet_door_' + k), inn = node('closet_door_' + k + '_in'); if (!d) return;
      var hp = new Vector3(); d.getWorldPosition(hp);
      var bb = new Box3().setFromObject(d), far = new Vector3(hp.x, 0, Math.abs(bb.min.z - hp.z) > Math.abs(bb.max.z - hp.z) ? bb.min.z : bb.max.z);   // the free edge, across the wardrobe front
      var len = Math.hypot(far.x - hp.x, far.z - hp.z) || .575, a0 = Math.atan2(far.x - hp.x, far.z - hp.z);
      // which way is open: out into the room (towards -x, away from the wardrobe at the right wall)
      var sign = Math.sin(a0 + .5) < Math.sin(a0) ? 1 : -1;
      uses['door' + k] = { key: 'door' + k, kind: 'door', node: d, inn: inn, hinge: [hp.x, hp.z], len: len, a0: a0, sign: sign, a: 0, from: 0, to: 0, t: 1, dur: 1, open: false, meshes: [] };
    });
    var cube = node('rubik'), gtr = node('guitar'), brd = model.getObjectByName('projects');
    if (brd) uses.board = { key: 'board', kind: 'board', node: brd, meshes: [] };
    if (cube) uses.cube = { key: 'cube', kind: 'cube', node: cube, meshes: [] };
    if (gtr) uses.guitar = { key: 'guitar', kind: 'guitar', node: gtr, meshes: [] };
    var rp = node('record_player');
    if (rp) {   // the record player: a still plinth and four parts that move (each turns about its own pivot), and the crate of records beside it
      var parts = {}; ['platter', 'disc', 'label', 'arm'].forEach(function (n) { parts[n] = node('record_player_' + n); });
      uses.records = { key: 'records', kind: 'records', node: rp, parts: parts, also: [parts.platter, parts.disc, parts.label, parts.arm, model.getObjectByName('records')], meshes: [] };
    }
    for (var k in uses) {
      var U = uses[k];
      [U.node, U.inn].concat(U.also || []).forEach(function (n) { if (n) n.traverse(function (m) { if (m.isMesh) U.meshes.push(m); }); });
      U.mats = useMats[k] || []; var bx = new Box3().setFromObject(U.node); if (U.parts) for (var pn in U.parts) if (U.parts[pn]) bx.expandByObject(U.parts[pn]);   // the record player's middle: the turntable, not the crate
      U.center = bx.getCenter(new Vector3()); U.top = U.center.clone(); U.top.y = bx.max.y - Math.min(.08, (bx.max.y - bx.min.y) * .15);
      U.peak = U.center.clone(); U.peak.y = bx.max.y;   // the very top of its box: where a "Try me" arrow points
      U.rest = { p: U.node.position.clone(), q: U.node.quaternion.clone() };
      useList.push(U);
    }
    closetInside = model.getObjectByName('closet_interior') || model.getObjectByName('closet_static'); closetFront = model.getObjectByName('closet_front');
    doorVis();
    buildChips(); buildCards(); buildTry(); buildDN();
  }
  var closetInside = null, closetFront = null;
  function doorVis() {   // the inside of the closet is drawn only while a door is open; the panel behind the doors only while both are shut
    var open = (uses.doorL && uses.doorL.a > .001) || (uses.doorR && uses.doorR.a > .001);
    if (closetInside) closetInside.visible = !!open; if (closetFront) closetFront.visible = !open;
    ['doorL', 'doorR'].forEach(function (k) { var d = uses[k]; if (d && d.inn) d.inn.visible = d.a > .001; });
  }
  function doorTip(d, a) { var b = d.a0 + d.sign * a; return [d.hinge[0] + Math.sin(b) * d.len, d.hinge[1] + Math.cos(b) * d.len]; }
  function segDist(px, pz, ax, az, bx, bz) { var vx = bx - ax, vz = bz - az, t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1), 0, 1), cx = ax + vx * t, cz = az + vz * t; return [Math.hypot(px - cx, pz - cz), cx, cz]; }
  function doorHits(d, a) {   // would the door at angle a touch the visitor? (door thickness and handle: 4 cm)
    if (!free || !cur) return false; var t = doorTip(d, a); return segDist(fpos[0], fpos[2], d.hinge[0], d.hinge[1], t[0], t[1])[0] < BODY + .04;
  }
  var OPEN_DUR = .72, SHUT_DUR = .62;
  function easeOpen(t) { var u = t - 1; return calm ? 1 - Math.pow(1 - t, 3) : 1 + 2 * u * u * u + u * u; }   // a swing that runs ~4 degrees past and settles back
  function easeShut(t) { if (calm) return t * t * (3 - 2 * t); if (t < .86) { var v = t / .86; return v * v * (3 - 2 * v); } return 1 - .015 * Math.sin(Math.PI * (t - .86) / .14); }   // swings shut, bumps the frame and rests
  function toggleDoor(d) {
    var want = !d.open, to = want ? DOOR_MAX : 0;
    if (want && !lazyDone) {   // its lightmaps are still on the way: open as soon as they are here
      if (d.wait) return true; d.wait = true;
      Promise.race([loadLazy(), new Promise(function (r) { setTimeout(r, 1500); })]).then(function () { d.wait = false; if (!d.open && canUse(d)) toggleDoor(d); });
      return true;
    }
    if (want) {   // never trap the visitor: if you stand in the door's way it opens only as far as it can, or not at all
      var lim = to * 1.045, reach = -1; for (var a = d.a; ; a = Math.min(lim, a + .02)) { if (doorHits(d, a)) break; reach = a; if (a >= lim) break; }   // the swing runs ~4.5% past before it settles
      if (reach < lim) to = Math.max(0, (reach - .05) / 1.045);
      if (to < .35) { d.to = d.a; return false; }   // not even 20 degrees: it stays shut
    }
    d.open = want; d.from = d.a; d.to = to; d.t = 0; d.dur = calm ? .25 : (want ? OPEN_DUR : SHUT_DUR);
    creak(want); kick(); return true;
  }
  function doorStep(dt) {
    var moving = false;
    for (var k in uses) {
      var d = uses[k]; if (d.kind !== 'door' || d.t >= 1) continue;
      d.t = Math.min(1, d.t + dt / d.dur); var e = d.to > d.from ? easeOpen(d.t) : easeShut(d.t), a = Math.max(0, d.from + (d.to - d.from) * e);
      if (doorHits(d, a) && a > d.a) { d.t = 1; d.to = d.a; d.open = d.a > .35; }   // someone stepped into its way: it stops there
      else d.a = a;
      d.node.rotation.y = d.sign * d.a; if (d.inn) d.inn.rotation.y = d.sign * d.a;
      moving = true;
    }
    if (moving) doorVis();
    return moving;
  }
  function doorCollide(q) {   // an open door is a wall you walk round
    for (var k in uses) {
      var d = uses[k]; if (d.kind !== 'door' || d.a < .03) continue;
      var t = doorTip(d, d.a), r = segDist(q[0], q[2], d.hinge[0], d.hinge[1], t[0], t[1]), m = BODY + .02;
      if (r[0] < m) { if (r[0] > 1e-6) { q[0] = r[1] + (q[0] - r[1]) / r[0] * m; q[2] = r[2] + (q[2] - r[2]) / r[0] * m; } else { q[0] -= m; } }
    }
  }

  /* sound: everything (the doors' creak, the guitar game) goes through one master gain, off until you switch it on with the
     speaker button or start a song. The AudioContext is made on the first click, tap or key that needs it, never before.
     The choice lasts for this visit only. */
  var SND = soundMaster(function () { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { return new C(); } catch (e) { return null; } });
  SND.listen(function (v) { document.dispatchEvent(new CustomEvent('room:sound', { detail: { on: v } })); });
  function audio() { return SND.context(); }
  // small one-shot sounds where there were none (lib/sfx.js): the pinboard drawer here; the cube, the pet picker and the guitar's multiplier through ctx.sfx
  var SFX = makeSfx({ audio: audio, out: function () { return SND.output(); }, on: function () { return SND.on; } });
  function creak(open) {
    if (!SND.on) return;   // muted: not even made
    var a = audio(), out = SND.output(); if (!a || !out) return;
    var sr = a.sampleRate, dur = calm ? .3 : open ? .62 : .46, n = Math.ceil(sr * dur), b = a.createBuffer(1, n, sr), x = b.getChannelData(0), ph = 0, seed = 7;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < n; i++) {   // stick-slip: a train of tiny clicks whose rate wanders as the hinge turns
      var u = i / n, rate = open ? 34 + 26 * Math.sin(u * 3.1) + 10 * Math.sin(u * 17) : 48 - 22 * u;
      ph += rate / sr; if (ph >= 1) { ph -= 1; x[i] = .5 + .5 * rnd(); }
      x[i] += (rnd() - .5) * .03; x[i] *= Math.sin(Math.PI * Math.min(1, u * 1.15));
    }
    var t = a.currentTime + .01, s = a.createBufferSource(), f1 = a.createBiquadFilter(), f2 = a.createBiquadFilter(), g = a.createGain();
    s.buffer = b; f1.type = 'bandpass'; f1.frequency.value = open ? 1250 : 1050; f1.Q.value = 7; f2.type = 'bandpass'; f2.frequency.value = 2400; f2.Q.value = 9;
    g.gain.value = .05; s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g); g.connect(out); s.start(t);
    if (!open) {   // the door meeting the frame
      var m = Math.ceil(sr * .12), kb = a.createBuffer(1, m, sr), y = kb.getChannelData(0);
      for (i = 0; i < m; i++) y[i] = (rnd() * 2 - 1) * Math.exp(-i / (sr * .018));
      var ks = a.createBufferSource(), lp = a.createBiquadFilter(), kg = a.createGain(); ks.buffer = kb; lp.type = 'lowpass'; lp.frequency.value = 260; kg.gain.value = .22;
      ks.connect(lp); lp.connect(kg); kg.connect(out); ks.start(t + (calm ? .22 : SHUT_DUR * .86));
    }
  }

  /* pointing: what is under the pointer (or the middle of the screen), within reach, and not behind furniture */
  function canUse(U) {
    if (!ready || playing || landing || document.body.classList.contains('dim') || document.querySelector('dialog[open]')) return false;
    if (U.kind === 'door') return !focus;
    if (U.kind === 'board') return !focus && !boardOpen;   // the pinboard: from the tour too, until its drawer is open (then its cards are the targets)
    if (U.kind === 'pets') return settled && !focus && !boardOpen && !!U.meshes.length;   // the pet on the bed: from the tour and while walking
    return free && !focus;   // the cube and the guitar: walking only
  }
  function pickAt(x, y) {
    if (!useList.length || !cur) return null;
    ndc.set(x / VW * 2 - 1, -(y / VH) * 2 + 1); ray.setFromCamera(ndc, camera);
    var best = null;
    for (var i = 0; i < useList.length; i++) {
      var U = useList[i]; if (!canUse(U)) continue;
      var hit = ray.intersectObjects(U.meshes, false)[0]; if (hit && (!best || hit.distance < best.d)) best = { U: U, d: hit.distance, p: hit.point };
    }
    if (!best || best.d > (best.U.range || (free ? USE_RANGE : TOUR_RANGE))) return pickNear(x, y);
    var o = camera.position, dv = [best.p.x - o.x, best.p.y - o.y, best.p.z - o.z], l = Math.hypot(dv[0], dv[1], dv[2]) || 1;
    if (blocked([o.x, o.y, o.z], [dv[0] / l, dv[1] / l, dv[2] / l], l - .05, [best.p.x, best.p.y, best.p.z])) return pickNear(x, y);
    return best.U;
  }
  // the cube and the guitar are small on a phone: a press near one counts (a circle of HIT_PX around it, so at least 44 x 44 px for a finger)
  function pickNear(x, y, kind) {
    var rad = HIT_PX[kind || (touchNow ? 'touch' : 'mouse')], best = null, bd = rad, o = camera.position;
    for (var i = 0; i < useList.length; i++) {
      var U = useList[i]; if (U.kind === 'door' || U.kind === 'board' || !U.center || !canUse(U)) continue;
      tmp.copy(U.center).project(camera); if (tmp.z > 1 || tmp.z < -1) continue;
      var d = Math.hypot((tmp.x * .5 + .5) * VW - x, (1 - (tmp.y * .5 + .5)) * VH - y); if (d >= bd) continue;
      var dv = [U.center.x - o.x, U.center.y - o.y, U.center.z - o.z], l = Math.hypot(dv[0], dv[1], dv[2]) || 1;
      if (l > (U.range || (free ? USE_RANGE : TOUR_RANGE)) || (l > .5 && !inSight(o, U.center) && !inSight(o, U.top))) continue;
      best = U; bd = d;
    }
    return best;
  }
  function inSight(o, P) { if (!P) return false; var dx = P.x - o.x, dy = P.y - o.y, dz = P.z - o.z, l = Math.hypot(dx, dy, dz) || 1; return l < .5 || !blocked([o.x, o.y, o.z], [dx / l, dy / l, dz / l], l - .3, [P.x, P.y, P.z]); }
  var touchNow = false, pressT = 0;
  function setHover(U) {
    if (U === hoverU) return;
    if (hoverU) { hoverU.mats.forEach(function (m) { m.userData.uHi.value = 0; }); if (hoverU.onHover) hoverU.onHover(false); }
    if (U && U.kind === 'door') loadLazy();
    hoverU = U; if (U) { U.mats.forEach(function (m) { m.userData.uHi.value = -2.2; }); if (U.onHover) U.onHover(true); }   // a soft grey glow (the hotspots glow warm)
    if (chips) chips.forEach(function (c) { c.el.classList.toggle('is-hot', c.U === U); });
    root.classList.toggle('room-hover', !!U); kick();
  }
  function onRoom(el) {   // is the pointer over the room itself (not a button, card or panel)?
    return !!el && !(el.closest && el.closest('a, button, input, select, textarea, label, summary, dialog, [role="button"], [contenteditable], .drawer, .dock, .steps, .chev, .hud, .stick, .after, .nav, nav, header, footer, .toast, .playui, .playchip, .note__card, .layer__copy'));
  }
  function repick() { if (ptr) setHover(onRoom(document.elementFromPoint(ptr[0], ptr[1])) ? pickAt(ptr[0], ptr[1]) : null); }
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return; ptr = [e.clientX, e.clientY];
    if (!ptrDown || !e.buttons || Math.hypot(e.clientX - ptrDown[0], e.clientY - ptrDown[1]) < 6) setHover(onRoom(e.target) ? pickAt(e.clientX, e.clientY) : null); else setHover(null);
  }, { passive: true });   // a move with no button held is never a drag (ptrDown can outlive a press whose click a button stopped)
  window.addEventListener('pointerdown', function (e) {
    ptrDown = [e.clientX, e.clientY, performance.now()]; touchNow = e.pointerType === 'touch';
    if (touchNow) { clearTimeout(pressT); setHover(onRoom(e.target) ? pickAt(e.clientX, e.clientY) : null); }   // a finger on something you can use: it lights up while pressed
  }, { passive: true, capture: true });
  window.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch' && ptrDown && hoverU && Math.hypot(e.clientX - ptrDown[0], e.clientY - ptrDown[1]) > 8) setHover(null); }, { passive: true, capture: true });   // a drag to look: not a press
  var unpress = function (e) { if (e.pointerType === 'touch') { clearTimeout(pressT); pressT = setTimeout(function () { setHover(null); }, 260); } };
  window.addEventListener('pointerup', unpress, { passive: true, capture: true }); window.addEventListener('pointercancel', unpress, { passive: true, capture: true });
  document.addEventListener('click', function (e) {
    var d = ptrDown; ptrDown = null;
    if (!onRoom(e.target) || (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 8)) return;   // a drag to look around is not a click
    var U = pickAt(e.clientX, e.clientY); if (U) { use(U); e.preventDefault(); }
  });
  function use(U) {
    if (!U || !canUse(U)) return false;
    if (U.kind === 'door') return toggleDoor(U);
    if (U.kind === 'board') { var bs = $('.spot[data-spot="projects"]'); if (!bs) return false; setHover(null); bs.click(); return true; }   // site.js opens the Projects drawer, as from its dot
    startPlay(U); return true;
  }

  /* small labels on the objects, which are buttons (Tab reaches them): "Click to play" on the cube and the guitar when you are near
     (walking), "Click to open" / "Click to close" on the closet doors ("Tap" on a touch screen). Clicking the object itself does the same. */
  var chipBox = null, chips = [];
  function buildChips() {
    chipBox = document.createElement('div'); chipBox.className = 'plays';
    var hud = document.getElementById('hud');   // in the tab order straight after the walk bar ("Back to the tour"), not after the whole page
    if (hud && hud.parentNode) hud.parentNode.insertBefore(chipBox, hud.nextSibling); else document.body.appendChild(chipBox);
    var verb = window.__handheld ? 'Tap' : 'Click';   // by the kind of device (index.html): a touchscreen PC still says Click
    useList.forEach(function (U) {
      if (U.kind === 'board' || U.kind === 'pets') return;   // the board has its hotspot dot instead of a chip, the pet its name tag
      var b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1;
      if (U.kind === 'door') { b.className = 'playchip playchip--door'; b.innerHTML = '<span aria-hidden="true">' + verb + ' to open</span>'; b.setAttribute('aria-label', 'Open the closet, ' + (U.key === 'doorL' ? 'left' : 'right') + ' door'); b.verb = verb; }
      else { b.className = 'playchip'; b.innerHTML = '<span aria-hidden="true">' + verb + ' to play</span>'; b.setAttribute('aria-label', U.kind === 'cube' ? 'Play with the Rubik’s cube' : U.kind === 'records' ? 'Play the record player' : 'Play the guitar'); }
      b.addEventListener('click', function (e) { e.stopPropagation(); use(U); });
      b.addEventListener('focus', function () { setHover(U); }); b.addEventListener('blur', function () { if (hoverU === U) setHover(null); });
      chipBox.appendChild(b); chips.push({ U: U, el: b, shown: false });
    });
  }
  function placeChips() {
    if (!chips.length) return;
    var vw = VW, vh = VH;
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i], U = c.U, show = false, P = U.kind === 'door' ? doorMid(U) : U.center;
      if (canUse(U) && settled) {
        tmp.copy(P).project(camera);
        var on = tmp.z < 1 && tmp.z > -1 && Math.abs(tmp.x) < .92 && Math.abs(tmp.y) < .9, dx = P.x - eye.x, dy = P.y - eye.y, dz = P.z - eye.z, od = Math.hypot(dx, dy, dz);
        show = on && od < (free ? USE_RANGE + .15 : TOUR_RANGE) && (od < .5 || inSight(eye, P) || (U.top && inSight(eye, U.top)));   // its middle or its top in view (the guitar's middle hides behind the bed from some places)
        if (U.kind !== 'door' && !free) show = false;
        if (show) { c.x = (tmp.x * .5 + .5) * vw; c.y = (1 - (tmp.y * .5 + .5)) * vh - (U.kind === 'door' ? 0 : 40); c.od = od; }
      }
      c.want = show;
      if (U.kind === 'door' && c.open !== U.open) { c.open = U.open; c.el.setAttribute('aria-label', (U.open ? 'Close' : 'Open') + ' the closet, ' + (U.key === 'doorL' ? 'left' : 'right') + ' door'); c.el.firstChild.textContent = c.el.verb + ' to ' + (U.open ? 'close' : 'open'); }   // only when it changes, not every frame
    }
    // chips that would overlap (the guitar stands beside the closet and near the record player): the door chips stay on their doors,
    // and each toy's chip, nearest first, moves up above any chip it would cover, so they stack
    var placed = chips.filter(function (c) { return c.want && c.U.kind === 'door'; });
    var on2 = chips.filter(function (c) { return c.want && c.U.kind !== 'door'; }).sort(function (a, b) { return a.od - b.od; });
    for (i = 0; i < on2.length; i++) {
      var B2 = on2[i], wB = B2.el.offsetWidth || 120;
      for (var pass = 0; pass < 4; pass++) {
        var hit = null;
        for (var j = 0; j < placed.length; j++) { var A2 = placed[j], wA = A2.el.offsetWidth || 120; if (Math.abs(A2.x - B2.x) < (wA + wB) / 2 + 6 && Math.abs(A2.y - B2.y) < 44) hit = A2; }
        if (!hit) break; B2.y = hit.y - 46;
      }
      placed.push(B2);
    }
    for (i = 0; i < chips.length; i++) {
      c = chips[i]; var show2 = c.want;
      if (show2) { var ctf = 'translate3d(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px,0)'; if (c.tf !== ctf) { c.tf = ctf; c.el.style.transform = ctf; } }   // written only when it moves
      if (show2 !== c.shown) { c.shown = show2; c.el.classList.toggle('is-on', show2); c.el.tabIndex = show2 ? 0 : -1; if (!show2 && document.activeElement === c.el) c.el.blur(); }
      if (refocus && refocus.c === c && show2) { if (performance.now() < refocus.until && (!document.activeElement || document.activeElement === document.body)) c.el.focus({ preventScroll: true }); refocus = null; }
    }
  }
  /* "Try me": a small cream label with an amber arrow, floating above the cube, the guitar and the record player (in the tour and
     while walking). A hint, not a control: pointer-events none and aria-hidden, so a click falls through to the object and a
     screen reader hears the chip or the object only. It shows whenever the toy is on screen, from anywhere in the room (at any
     distance, behind furniture too), until its "Click to play" chip shows (then the chip says it), and not on the landing page,
     during a game, with a drawer open or dimmed.
     It never sits on a chip, a dot, the pet tag or the page's panels (the dots' cover list): it slides sideways or steps up
     over them (a thin stem then runs down to the toy); with no room above it goes under the toy, pointing up, and hides only
     if that is taken too. A toy played this visit loses its label (sessionStorage; if storage fails,
     the label stays). Three elements, made once; moved with transform only, and only when that changes. */
  var TRY = ['cube', 'guitar', 'records'], tryEls = [], triedSet = {}, TRY_W = 86, TRY_H = 52, petTagEl = null, tagBox = null;
  function buildTry() {
    var box = chipBox || document.body;
    TRY.forEach(function (k) {
      var U = uses[k]; if (!U) return;
      var el = document.createElement('div'); el.className = 'tryme tryme--' + k; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<span class="tryme__in"><span class="tryme__float"><span class="tryme__label">Try me</span><svg class="tryme__arrow" viewBox="0 0 18 13" aria-hidden="true" focusable="false"><path d="M9 12.2 1.2 2.6Q.4 1.2 2 1.2h14q1.6 0 .8 1.4Z"/></svg><span class="tryme__stem"></span></span></span>';
      box.appendChild(el); tryEls.push({ U: U, el: el, shown: false });
      try { if (sessionStorage.getItem('mr-tried-' + k) === '1') triedSet[k] = true; } catch (e) { }
    });
  }
  function markTried(k) {   // only once it is remembered: if storage fails the label keeps showing
    if (TRY.indexOf(k) < 0) return;
    try { sessionStorage.setItem('mr-tried-' + k, '1'); if (sessionStorage.getItem('mr-tried-' + k) === '1') triedSet[k] = true; } catch (e) { }
  }
  // the pet tag's chip and its hint together (the .pettag box itself is only its anchor)
  function tagRect(el) {
    var r = null; el.querySelectorAll('.pettag__chip, .pettag__hint').forEach(function (c) { var b = c.getBoundingClientRect(); if (!b.width || !b.height) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; });
    return r;
  }
  function tryHit(x0, y0, x1, y1, self, dotR) {   // the top of the first thing the label's box would cover, or null (dotR: room kept round a dot, 20 px)
    var i, c, b, R = dotR || 20;
    for (i = 0; i < chips.length; i++) { c = chips[i]; if (!c.want) continue; var cw = (c.el.offsetWidth || 120) / 2; if (x1 > c.x - cw && x0 < c.x + cw && y1 > c.y - 22 && y0 < c.y + 22) return c.y - 22; }
    for (i = 0; i < spots.length; i++) { var sp = spots[i]; if (!sp.want || !sp.qv) continue; if (x1 > sp.qv[0] - R && x0 < sp.qv[0] + R && y1 > sp.qv[1] - R && y0 < sp.qv[1] + R) return sp.qv[1] - R; }
    if (tagBox && x1 > tagBox.left && x0 < tagBox.right && y1 > tagBox.top && y0 < tagBox.bottom) return tagBox.top;
    if (self !== 'dn' && dnBox && x1 > dnBox[0] - 6 && x0 < dnBox[2] + 6 && y1 > dnBox[1] - 6 && y0 < dnBox[3] + 6) return dnBox[1] - 6;   // the day/night switch (where it was last frame)
    for (i = 0; i < cover.length; i++) { b = cover[i]; if (x1 > b.left - 6 && x0 < b.right + 6 && y1 > b.top - 6 && y0 < b.bottom + 6) return b.top - 6; }
    for (i = 0; i < tryEls.length; i++) { var o = tryEls[i]; if (o === self || !o.want) continue; var ot = o.below ? o.y : o.y - o.h; if (x1 > o.x + o.dx - o.w / 2 && x0 < o.x + o.dx + o.w / 2 && y1 > ot && y0 < ot + o.h) return ot; }
    return null;
  }
  function placeTry() {
    if (!tryEls.length) return;
    var base = ready && settled && !landing && !playing && !focus && !boardOpen && !document.body.classList.contains('dim') && !root.classList.contains('drawer-open'), i;
    for (i = 0; i < tryEls.length; i++) tryEls[i].want = false;   // each label keeps off the ones placed before it this frame
    for (i = 0; i < tryEls.length; i++) {
      var T = tryEls[i], U = T.U, show = false;
      if (base && !triedSet[U.key]) {
        tmp.copy(U.peak || U.top).project(camera);
        var od = Math.hypot(U.center.x - eye.x, U.center.y - eye.y, U.center.z - eye.z), mine = false;
        for (var j0 = 0; j0 < chips.length; j0++) if (chips[j0].U === U && chips[j0].want) mine = true;   // its "Click to play" is up: that says it now
        show = tmp.z < 1 && tmp.z > -1 && Math.abs(tmp.x) < .92 && Math.abs(tmp.y) < .9 && !mine;   // on screen, from anywhere in the room
        if (show) {
          var k = Math.round(clamp(1.06 - od * .04, .8, 1) * 20) / 20, x = (tmp.x * .5 + .5) * VW, y = (1 - (tmp.y * .5 + .5)) * VH - 20;   // the arrow's tip, ~20 px above the object's top
          var w = TRY_W * k, h = TRY_H * k, y0 = y, sl = Math.round(w * .4), DX = [0, sl, -sl], got = null;
          // at each height the pill tries straight above, then slid sideways (up to ~40% of its width, the arrow stays over the
          // toy); if all three would cover something it steps up past the lowest thing in the way and tries again
          for (var pass = 0; pass < 8 && !got; pass++) {
            var low = null;
            for (var q = 0; q < 3; q++) { var t = tryHit(x + DX[q] - w / 2, y - h, x + DX[q] + w / 2, y, T); if (t === null) { got = DX[q]; break; } if (low === null || t > low) low = t; }
            if (got === null) y = low - 4;
          }
          // lifted, a thin amber stem runs from the arrow down to where it would have been, so it still points at its toy (a far
          // toy is small and often has a dot or two just above it); lifted further than that, or off the top, it waits
          var below = false;
          if (got === null || y - h < 64 || y0 - y > 120 * k) {
            // no room above (dots over a far toy, a note, the top of the screen): under the toy instead, the arrow pointing up
            var py = y0 + 20; tmp.copy(U.center).project(camera); var cy = (1 - (tmp.y * .5 + .5)) * VH;
            y = cy + Math.max(10, cy - py) + 8; got = null;   // the toy's bottom, about as far under its middle as its top is over it
            for (q = 0; q < 3 && got === null; q++) if (tryHit(x + DX[q] - w / 2, y, x + DX[q] + w / 2, y + h, T) === null) got = DX[q];
            if (got === null || y + h > VH - 8) show = false; else below = true;
          }
          if (show) { T.x = x; T.y = y; T.w = w; T.h = h; T.k = k; T.dx = got; T.stem = below ? 0 : Math.round(y0 - y); T.below = below; }
        }
      }
      T.want = show;
    }
    for (i = 0; i < tryEls.length; i++) {
      T = tryEls[i];
      if (T.want) {
        var tf = 'translate3d(' + T.x.toFixed(1) + 'px,' + T.y.toFixed(1) + 'px,0)'; if (T.tf !== tf) { T.tf = tf; T.el.style.transform = tf; }
        if (T.kk !== T.k) { T.kk = T.k; T.el.style.setProperty('--k', T.k); }
        if (T.dd !== T.dx) { T.dd = T.dx; T.el.style.setProperty('--dx', (T.dx / T.k).toFixed(1) + 'px'); }   // inside the scaled box, so unscaled
        if (T.bb !== T.below) { T.bb = T.below; T.el.classList.toggle('is-below', T.below); }
        var st = T.stem > 2 ? T.stem : 0; if (T.ss !== st) { T.ss = st; T.el.style.setProperty('--stem', (st / T.k).toFixed(1) + 'px'); }
      }
      if (T.shown !== T.want) { T.shown = T.want; T.el.classList.toggle('is-on', T.want); }
    }
  }
  /* The day/night switch, on the window's glass (lower middle, under the window's dot): a sliding switch, Day (sun) or Night
     (moon). It moves the time outside forward to midday or late evening, through the sunrise or the sunset, in ~2.5-3 s
     (at once with reduced motion), then holds it there: the day no longer passes on its own. Remembered for the visit
     (sessionStorage). A real button (role switch, aria-checked = daytime), Tab reaches it while it shows. Kept quiet in the
     room: small and a little see-through (the knob and its sun or moon only, 76 x 44 px to press); full size (104 x 44, with
     its Day / Night label) while the window's own dot is open, or with the keyboard on it. It shows like the chips (not on the landing page, while playing, dimmed or with a drawer open) when the window is on
     screen, and moves along the glass (the other pane, higher up), or waits, rather than sit on a chip, a dot, the pet tag,
     Try me or a panel. */
  var dnEl = null, dnBox = null, dnAnim = null, dnShown = false, dnTf = '', dnAria = null, DN_DAY = 12.5, DN_NIGHT = 22, DN_W = 76, DN_H = 44, dnBig = false, dnDrawer = null;
  // on the glass (x 3.84-5.26, y 1.35-2.50): low in the middle first, then low on either pane, then higher up
  var DN_AT = [[4.55, 1.5], [4.19, 1.5], [4.91, 1.5], [4.55, 1.72], [4.19, 1.72], [4.91, 1.72], [4.19, 2.3], [4.91, 2.3], [4.55, 2.3]];
  function dnIsDay() { return dnAnim ? dnAnim.to === DN_DAY : dayAmt >= .5; }
  function dnSet(day) {
    var to = day ? DN_DAY : DN_NIGHT, from = hourNow(), span = ((to - from) % 24 + 24) % 24;   // always forward: day comes through the sunrise, night through the sunset
    try { sessionStorage.setItem('mr-daynight', day ? 'day' : 'night'); } catch (e) { }
    if (calm || !ready || span < .01) { dnAnim = null; todFixed = to; } else dnAnim = { t0: performance.now(), from: from, span: span, to: to, dur: 1400 + span * 110 };
    dirty = true; kick();
  }
  function dnStep(now) {   // the clock while the switch moves it; true while it does (so frames keep coming)
    if (!dnAnim) return false;
    var p = clamp((now - dnAnim.t0) / dnAnim.dur, 0, 1), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    todFixed = ((dnAnim.from + dnAnim.span * e) % 24 + 24) % 24;
    if (p >= 1) { todFixed = dnAnim.to; dnAnim = null; }
    return true;
  }
  function buildDN() {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'daynight'; b.tabIndex = -1;
    b.setAttribute('role', 'switch'); b.setAttribute('aria-label', 'Daytime outside');
    b.innerHTML = '<span class="daynight__in" aria-hidden="true"><span class="daynight__track"><span class="daynight__txt daynight__txt--day">Day</span><span class="daynight__txt daynight__txt--night">Night</span>' +
      '<span class="daynight__knob"><svg class="daynight__sun" viewBox="0 0 16 16" focusable="false"><circle cx="8" cy="8" r="3.2"/><path d="M8 1.2v1.9M8 12.9v1.9M1.2 8h1.9M12.9 8h1.9M3.2 3.2l1.35 1.35M11.45 11.45l1.35 1.35M3.2 12.8l1.35-1.35M11.45 4.55l1.35-1.35"/></svg>' +
      '<svg class="daynight__moon" viewBox="0 0 16 16" focusable="false"><path d="M10.9 11.6A5.2 5.2 0 0 1 6.1 2.4a5.6 5.6 0 1 0 7.4 7.4 5.2 5.2 0 0 1-2.6 1.8Z"/></svg></span></span></span>';
    b.addEventListener('click', function (e) { e.stopPropagation(); dnSet(!dnIsDay()); });
    (chipBox || document.body).appendChild(b); dnEl = b;
    var saved = null; try { saved = sessionStorage.getItem('mr-daynight'); } catch (e) { }
    if (saved === 'day' || saved === 'night') todFixed = saved === 'day' ? DN_DAY : DN_NIGHT;
  }
  function placeDN() {
    if (!dnEl) return;
    var big = focus === 'window';   // the window's dot is open: the switch at full size, beside its drawer
    if (big !== dnBig) { dnBig = big; DN_W = big ? 104 : 76; dnEl.classList.toggle('is-big', big); }
    var show = ready && settled && !landing && !playing && (!focus || big) && !boardOpen && !document.body.classList.contains('dim') && (big || !root.classList.contains('drawer-open')) && !document.querySelector('dialog[open]'), x = 0, y = 0;
    if (show) {
      show = false;
      for (var a = 0; a < DN_AT.length && !show; a++) {
        var P = DN_AT[a]; tmp.set(P[0], P[1], -.03).project(camera); if (tmp.z >= 1 || tmp.z <= -1) break;
        x = (tmp.x * .5 + .5) * VW; y = (1 - (tmp.y * .5 + .5)) * VH;
        var x0 = x - DN_W / 2, x1 = x + DN_W / 2, y0 = y - DN_H / 2, y1 = y + DN_H / 2;
        if (x0 < 8 || x1 > VW - 8 || y0 < 72 || y1 > VH - 8) continue;
        if (tryHit(x0, y0, x1, y1, 'dn', 15) !== null) continue;   // a chip, a dot, the pet tag, a panel or a Try me there: higher up the glass
        if (big && dnDrawer && x1 > dnDrawer.left - 8 && x0 < dnDrawer.right + 8 && y1 > dnDrawer.top - 8 && y0 < dnDrawer.bottom + 8) continue;   // not under the window's drawer
        show = true;
      }
    }
    dnBox = show ? [x - DN_W / 2, y - DN_H / 2, x + DN_W / 2, y + DN_H / 2] : null;
    if (show) { var tf = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; if (dnTf !== tf) { dnTf = tf; dnEl.style.transform = tf; } }
    var day = dnIsDay(); if (dnAria !== day) { dnAria = day; dnEl.setAttribute('aria-checked', day ? 'true' : 'false'); }
    if (show !== dnShown) { dnShown = show; dnEl.classList.toggle('is-on', show); dnEl.tabIndex = show ? 0 : -1; if (!show && document.activeElement === dnEl) dnEl.blur(); }
  }
  function doorMid(d) { var t = doorTip(d, d.a); return tmp2.set((d.hinge[0] + t[0]) / 2, 1.05, (d.hinge[1] + t[1]) / 2); }
  var tmp2 = new Vector3();

  /* the pinboard's cards while its drawer is open (Room.board(true) from site.js): each card's button (.boardcard, straight after
     the drawer in index.html, so Tab goes from the drawer to the cards) is laid over the card on screen. Its hit area runs to the
     middle of the gap towards the next card and 3 cm past the card's outer edges, never under 44 x 44 px; a card under the
     drawer, off screen or behind furniture has no button. Pointing at a card (or Tab to it) lays a soft grey glow over it, the
     same as the toys' (a thin additive plane just in front of the card, so the pins in front of it stay sharp; about +0.09 in
     screen brightness, after tone mapping, which is what the toys' glow adds to a mid-tone). */
  var boardOpen = false, cardEls = [], cardFx = [], cardHot = -1, drawerBox = null;
  function cardHover(n) {
    if (n === cardHot) return; cardHot = n;
    for (var i = 0; i < cardFx.length; i++) cardFx[i].visible = i === n;
    kick();
  }
  function buildCards() {
    cardEls = $$('.boardcard');
    cardEls.forEach(function (b, n) {
      b.addEventListener('pointerenter', function () { cardHover(n); }); b.addEventListener('pointerleave', function () { if (cardHot === n) cardHover(-1); });
      b.addEventListener('focus', function () { cardHover(n); }); b.addEventListener('blur', function () { if (cardHot === n) cardHover(-1); });
    });
    CARDS.forEach(function (c) {
      var m = new Mesh(new PlaneGeometry(CARD_HW * 2, CARD_HH * 2), new MeshBasicMaterial({ color: new Color(.0085, .0085, .0085), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.rotation.y = Math.PI / 2; m.position.set(c[0] + .0015, c[1], c[2]); m.visible = false; m.renderOrder = 6; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); cardFx.push(m);
    });
  }
  var cq = new Vector3();
  function placeCards() {
    if (!cardEls.length) return;
    var on = boardOpen && ready && !playing && settled, vw = VW, vh = VH;
    for (var n = 0; n < cardEls.length; n++) {
      var b = cardEls[n], c = CARDS[n], show = false, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      if (on) {
        var lowY = c[1] < CARD_MID[0], lowZ = c[2] < CARD_MID[1];
        var ya = lowY ? c[1] - CARD_HH - .03 : CARD_MID[0], yb = lowY ? CARD_MID[0] : c[1] + CARD_HH + .03;
        var za = lowZ ? c[2] - CARD_HW - .03 : CARD_MID[1], zb = lowZ ? CARD_MID[1] : c[2] + CARD_HW + .03, front = true;
        for (var k = 0; k < 4; k++) {
          cq.set(c[0], k < 2 ? ya : yb, k % 2 ? zb : za).project(camera); if (cq.z > 1 || cq.z < -1) { front = false; break; }
          var sx2 = (cq.x * .5 + .5) * vw, sy2 = (1 - (cq.y * .5 + .5)) * vh; x0 = Math.min(x0, sx2); x1 = Math.max(x1, sx2); y0 = Math.min(y0, sy2); y1 = Math.max(y1, sy2);
        }
        cq.set(c[0], c[1], c[2]).project(camera);
        var cx = (cq.x * .5 + .5) * vw, cy = (1 - (cq.y * .5 + .5)) * vh;
        var under = drawerBox && cx > drawerBox.left && cx < drawerBox.right && cy > drawerBox.top && cy < drawerBox.bottom;
        show = front && !under && cx > 8 && cx < vw - 8 && cy > 8 && cy < vh - 8 && inSight(eye, tmp2.set(c[0] + .02, c[1], c[2]));
        if (show) {
          if (x1 - x0 < 44) { x0 = cx - 22; x1 = cx + 22; } if (y1 - y0 < 44) { y0 = cy - 22; y1 = cy + 22; }
          if (drawerBox && drawerBox.width) {   // never under the drawer: cut the side that runs in under it
            if (drawerBox.left > cx) x1 = Math.min(x1, drawerBox.left - 2); else if (drawerBox.top > cy) y1 = Math.min(y1, drawerBox.top - 2);
          }
          var st = 'translate3d(' + x0.toFixed(1) + 'px,' + y0.toFixed(1) + 'px,0)', sz = (x1 - x0).toFixed(1) + ',' + (y1 - y0).toFixed(1);
          if (b.tf !== st) { b.tf = st; b.style.transform = st; }
          if (b.sz !== sz) { b.sz = sz; b.style.width = (x1 - x0).toFixed(1) + 'px'; b.style.height = (y1 - y0).toFixed(1) + 'px'; }
        }
      }
      if (b.shown !== show) { b.shown = show; b.classList.toggle('is-on', show); b.tabIndex = show ? 0 : -1; if (!show && document.activeElement === b) b.blur(); if (!show && cardHot === n) cardHover(-1); }
    }
  }

  /* the games: loaded the first time you start one (assets/js/play-cube.js, play-guitar.js) */
  var PLAY_V = '11';
  function loadPlay(k) {
    var P = window.__mrPlay = window.__mrPlay || {};
    if (P[k]) return Promise.resolve(P[k]);
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'assets/js/play-' + k + '.js?v=' + PLAY_V; s.async = true;
      s.onload = function () { P[k] ? res(P[k]) : rej(new Error('play-' + k)); }; s.onerror = function () { rej(new Error('play-' + k)); };
      document.head.appendChild(s);
    });
  }
  var playFrom = null, bonus = false, playSong, refocus = null;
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
      light: function () { return clamp(.18 + .6 * on[2] + .35 * on[3] + .9 * dayAmt, .15, 1.15); },   // how bright the desk is right now, for objects with no baked light
      lightAt: function (P) { return lightAt(P); },   // the light's direction and colour at P (see lightAt)
      exit: function () { stopPlay(); }
    };
    playSong = undefined;
    loadPlay(U.kind).then(function (mod) { if (playing === U.kind) mod.open(ctx); }, function (e) { if (window.console) console.warn('Mayne\'s Room:', e.message); stopPlay(); });
    kick();
  }
  function stopPlay() {
    if (!playing) return;
    var k = playing; playing = null; playView = null; playDimTo = 0; keys = {}; joy[0] = joy[1] = 0; vel[0] = vel[1] = 0;
    root.classList.remove('playing', 'playing-' + k); document.dispatchEvent(new CustomEvent('room:play', { detail: { on: false, kind: k } }));
    var back = chips.filter(function (c) { return c.U.kind === k; })[0];
    if (back && back.shown) back.el.focus({ preventScroll: true });
    else if (back) { refocus = { c: back, until: performance.now() + 3000 }; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }   // its chip shows once the camera is back: focus goes there then
    else if (playFrom && playFrom.focus && document.contains(playFrom)) playFrom.focus({ preventScroll: true });
    kick();
  }
  /* the pet on the bed (play/pets.js -> assets/js/play-pets.js): loaded once the room's first view is on, after everything the
     first view needs. It is a use target (kind 'pets') that the pointer can light up and click like a toy, but it is not a
     hotspot and does not count as found; clicking it opens its picker the way a toy opens (startPlay), so the picker has the
     toys' camera view, dim layer and keyboard. Its per-frame hook runs only while it is on screen. */
  var petPlace = null, petsAsked = false;
  function startPets() {
    if (petsAsked || !ready) return; petsAsked = true;
    loadPlay('pets').then(function (mod) {
      mod.init({
        T: { Group: Group, Mesh: Mesh, SphereGeometry: SphereGeometry, PlaneGeometry: PlaneGeometry, MeshBasicMaterial: MeshBasicMaterial, MeshStandardMaterial: MeshStandardMaterial,
             CanvasTexture: CanvasTexture, SRGBColorSpace: SRGBColorSpace, Color: Color, Vector2: Vector2, Vector3: Vector3, Quaternion: Quaternion, Box3: Box3,
             AnimationMixer: AnimationMixer, LoopOnce: LoopOnce, LoopRepeat: LoopRepeat },
        scene: scene, camera: camera, calm: calm, gltf: gltfLoader, kick: function () { dirty = true; kick(); },
        audio: audio, out: function () { return SND.output(); }, sound: function () { return SND.on; }, sfx: SFX,
        light: function () { return clamp(.18 + .6 * on[2] + .35 * on[3] + .9 * dayAmt, .15, 1.15); },
        lightAt: function (P) { return lightAt(P); },
        register: function (U) { uses[U.key] = U; useList.push(U); return U; },
        use: function () { return use(uses.pet); },
        usable: function () { return !!uses.pet && canUse(uses.pet); },
        inSight: function (P) { return inSight(eye, P); },
        hook: function (f) { hooks.petIdle = f; kick(); },
        onPlace: function (f) { petPlace = f; },
        state: function () { return { visible: visible, settled: settled, dim: document.body.classList.contains('dim') || root.classList.contains('drawer-open'), playing: playing, focus: focus, free: free, VW: VW, VH: VH, hot: hoverU === uses.pet }; }
      });
    }, function (e) { if (window.console) console.warn('Mayne\'s Room:', e.message); });
  }
  document.addEventListener('room:settled', function () { setTimeout(startPets, 400); });
  var playCam = 0;   // camera easing towards / away from a game's view
  function playMoving() { return Math.abs(playCam - (playView ? 1 : 0)) > .002; }

  /* ------------------------------------------------------------ state + frame */
  var film = $('#film'), p = 0, pShown = 0, time = 0, last = 0, raf = null, visible = true, tier = 0, applied = 0, fast = 0, upNeed = 120, upAt = -1e9, wantSharp = false, slow = 0, ema = .0167, turned = 0, lastLook = [0, 0, 0],   // turned: how far the look point moved this frame (turning counts as moving)
      retier = false, idle = true, dirty = true, moved = 0;
  var intro = calm ? 1 : 0, introT = 0, lampOn = true, on = [0, 0, 0, 0, 0], px = 0, py = 0, sx = 0, sy = 0, dayIn = 0;   // dayIn: the daylight layer has arrived (fades in)
  var cur = null, tgt = null, focus = null, fAmt = 0, walk = 0, FOLLOW = 6;   // FOLLOW: how quickly the camera catches up (higher = snappier)
  var pVel = 0, P_SMOOTH = .085, TOUR_FOLLOW = 22, travelling = false;   // room v4: tour moves follow the scroll closely (the glide already eases them)
  // free walking: WALK_SPEED in metres a second, TURN_SPEED in radians a second (keys), BODY is how close you can get to furniture
  var free = false, fpos = [0, 0, 0], yaw = 0, pitch = 0, keys = {}, joy = [0, 0], vel = [0, 0], par = 1, WALK_SPEED = 1.9, TURN_SPEED = 1.9, PITCH_SPEED = 1.1, PITCH_MAX = .9, BODY = .28, EYE = 1.6;
  var eye = new Vector3(), look = new Vector3(), tmp = new Vector3();
  function collide(q) { // keep the walker inside the walls and out of the furniture
    q[0] = clamp(q[0], BODY + .05, W - BODY - .05); q[2] = clamp(q[2], BODY + .05, D - BODY - .05);
    for (var i = 0; i < SOLID.length; i++) {
      var b = SOLID[i], nx = clamp(q[0], b[0], b[2]), nz = clamp(q[2], b[1], b[3]), dx = q[0] - nx, dz = q[2] - nz, d2 = dx * dx + dz * dz;
      if (d2 >= BODY * BODY) continue;
      if (d2 > 1e-8) { var d = Math.sqrt(d2); q[0] = nx + dx / d * BODY; q[2] = nz + dz / d * BODY; }
      else { var l = q[0] - b[0], r = b[2] - q[0], n = q[2] - b[1], f2 = b[3] - q[2], m = Math.min(l, r, n, f2); if (m === l) q[0] = b[0] - BODY; else if (m === r) q[0] = b[2] + BODY; else if (m === n) q[2] = b[1] - BODY; else q[2] = b[3] + BODY; }
    }
    doorCollide(q);
    return q;
  }
  function blocked(o, d, maxT, target) { // does any furniture box sit between the eye and a dot? Boxes holding the dot itself do not count.
    for (var i = 0; i < OCC.length; i++) {
      var b = OCC[i], m = .06;
      if (target[0] > b[0] - m && target[0] < b[3] + m && target[1] > b[1] - m && target[1] < b[4] + m && target[2] > b[2] - m && target[2] < b[5] + m) continue;
      var t0 = 0, t1 = maxT, ok = true;
      for (var a = 0; a < 3 && ok; a++) {
        if (Math.abs(d[a]) < 1e-9) { if (o[a] < b[a] || o[a] > b[a + 3]) ok = false; continue; }
        var u = (b[a] - o[a]) / d[a], v = (b[a + 3] - o[a]) / d[a]; if (u > v) { var s = u; u = v; v = s; }
        t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) ok = false;
      }
      if (ok) return true;
    }
    return false;
  }
  function aimFromCamera() { var dx = tgt[0] - cur[0], dy = tgt[1] - cur[1], dz = tgt[2] - cur[2]; yaw = Math.atan2(dx, -dz); pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.9, .9); fpos[0] = cur[0]; fpos[1] = cur[1]; fpos[2] = cur[2]; }
  function setFree(v, quiet) {
    if (v === free || !cur) return; free = v; vel[0] = vel[1] = 0;
    if (v) { focus = null; aimFromCamera(); }
    if (!quiet) document.dispatchEvent(new CustomEvent('room:explore', { detail: { on: v } })); kick();
  }
  /* resolution. While the view moves, a weak GPU draws at most 1 canvas pixel per CSS pixel (and fewer if it falls behind: the tiers).
     The frame you stop on is drawn again sharp: at the screen's own resolution or a little above it (supersampled, the browser
     scales it down), so it is never a soft upscale. One frame costs ~2.5x a moving one, and it is drawn only when nothing moves. */
  var DPR = function () { return window.devicePixelRatio || 1; };
  var SHARP = !/[?&]sharp=0/.test(q);
  function resize() {
    var cap = LOWGPU ? (MOBILE ? 1.5 : 1) : MOBILE ? 1.5 : 2, dpr = applied < 0 ? Math.min(2, DPR() * (LOWGPU && !MOBILE ? 1.5 : 1))
      : applied === 4 ? Math.min(2, DPR())   // dawn/dusk while you stand still: the screen's own resolution, never a drop
      : Math.max(.6, Math.min(cap, DPR()) * [1, .85, .72, .62][applied]);
    if (Math.abs(renderer.getPixelRatio() - dpr) > .001 || dirtySize) { renderer.setPixelRatio(dpr); renderer.setSize(window.innerWidth, window.innerHeight, false); dirtySize = false; }
  }
  var dirtySize = true;
  /* reading the page's layout (sizes, positions, what is under the pointer) makes the browser lay the page out again if anything
     changed since. A frame used to read, write, read again and so on: 3-4 full layouts a frame, measured at 12-15 ms of a phone
     frame. Now every frame reads everything it needs here, once, at its start, and after that only writes. */
  var VW = window.innerWidth, VH = window.innerHeight, filmH = 0, scrollTop = 0, cover = [], needPick = false;
  var COVER = '.fx.is-live .note__card, .fx.is-live.note, .fx.is-live.layer__copy, #steps, #chev, #dock > *, .rail a, .hud:not([hidden]), .stick:not([hidden])';
  /* every element COVER could ever match (the same selector without its state parts), found once and again only after the
     page's elements change. Querying the whole page for COVER every frame was ~18% of the main thread while walking on a
     phone profile (CPU profile, threejs-performance skill). Each frame still checks the live state with matches(COVER), in
     the same document order, so the boxes are exactly what the full query gave. */
  var COVER_ANY = '.fx .note__card, .fx.note, .fx.layer__copy, #steps, #chev, #dock > *, .rail a, .hud, .stick', coverList = null;
  var coverMO = window.MutationObserver ? new MutationObserver(function () { coverList = null; }) : null;
  if (coverMO) coverMO.observe(document.body, { childList: true, subtree: true });
  function coverEls() { if (!coverList || !coverMO) coverList = $$(COVER_ANY); return coverList; }
  function readDom() {
    VW = window.innerWidth; VH = window.innerHeight; filmH = film ? film.offsetHeight : 0; scrollTop = window.pageYOffset;
    cover.length = 0;   // the paper notes, hero cards and on-screen controls: dots never sit on top of them (a dot under the page dots could not be clicked)
    // walking hides the tour's notes, page dots and arrow (site.css, .exploring): their boxes stay in the layout but cover nothing
    // (they hid the dots of whatever sat behind the last stop's note, such as half of the pinboard's pins)
    if (ready) coverEls().forEach(function (el) { if (!el.matches(COVER) || (free && el.closest('.layers, #steps, #chev'))) return; var b = el.getBoundingClientRect(); if (b.width && b.height) cover.push(b); });
    tagBox = null; if (tryEls.length && !landing) { if (!petTagEl) petTagEl = document.querySelector('.pettag'); if (petTagEl && petTagEl.classList.contains('is-on')) tagBox = tagRect(petTagEl); }   // the "Try me" labels keep off the pet's name tag
    dnDrawer = null; if (focus === 'window') { var wEl = document.getElementById('drawer'); if (wEl && !wEl.hidden) dnDrawer = wEl.getBoundingClientRect(); }
    drawerBox = null; if (boardOpen) { var dEl = document.getElementById('drawer'); if (dEl && !dEl.hidden) drawerBox = dEl.getBoundingClientRect(); }   // the cards never sit under the drawer
    if (needPick) { needPick = false; repick(); }   // what is under the pointer, now that the camera has moved (elementFromPoint is a read too)
  }
  /* the landing page: the first view (tour stop 0, the hero) before the first scroll moves the camera, and not walking. Nothing in
     the room can be pointed at, clicked or reached with Tab there: no dots, chips, pet tag, cards or "Try me" (canUse is false,
     the dots and labels hide). Scrolling or walking in ends it; scrolling back to the very top brings it back. One place decides
     it (setLanding), and html.is-landing and Room.landing() give everyone the same answer; 'room:landing' says when it changes. */
  var landing = false;
  function setLanding() {
    var v = !free && !focus && !playing && scrollTop < 1 && pShown < .01;
    if (v === landing) return;
    landing = v; root.classList.toggle('is-landing', v);
    if (v) { setHover(null); if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.spot, .playchip, .pettag, .boardcard')) document.activeElement.blur(); }
    for (var i = 0; i < spots.length; i++) { if (v) spots[i].el.setAttribute('aria-hidden', 'true'); else spots[i].el.removeAttribute('aria-hidden'); }
    document.dispatchEvent(new CustomEvent('room:landing', { detail: { on: v } })); dirty = true; kick();
  }
  function progress() { return film ? clamp(scrollTop / Math.max(1, filmH - VH), 0, 1) : 0; }
  // the lights: moon (room light), monitor, desk lamp, floor lamp, LED strip -> layer weights, glows and exposure
  var flick = 1;
  // by day the lamps and the string lights fade back (they are still on, but daylight swamps them): the 'practical' layer at
  // DAY_PRACTICAL less. ?dayp=0 keeps them at full strength.
  var DAY_PRACTICAL = +((q.match(/[?&]dayp=([\d.]+)/) || [0, .55])[1]);
  function refreshLights() {
    var base = on[0], d = dayAmt * dayIn;
    uW.value.set(base, on[3] * .62 + on[4] * .38, on[2], d); uDP.value = DAY_PRACTICAL;   // the lamps' fade by day is applied in the shader (uDP), so daylight never makes a pre-mix stale
    uAmb.value.setRGB(.004 + .3 * d, .004 + .3 * d, .006 + .3 * d).multiplyScalar(base);
    renderer.toneMappingExposure = lerp(2.07, 1.0, d);
    for (var i = 0; i < GLOWS.length; i++) {
      var g = GLOWS[i], k = g.src === 'monitor' ? on[1] * flick : g.src === 'desk' ? on[2] : g.src === 'floor' ? on[3] : g.src === 'led' ? on[4] : g.src === 'string' ? on[3] * (1 - .8 * d) : g.src === 'moon' ? 1 - d : base;
      g.m.emissiveIntensity = g.base * k;
    }
    for (i = 0; i < moons.length; i++) moons[i].visible = d < .98;
  }
  function skyLive() { return !calm && todFixed === null && visible && ready && dayAmt > .0005 && dayAmt < .9995 && !document.body.classList.contains('dim'); }
  var skyStill = false;
  var skyTick = 0; setInterval(function () { if (!calm && todFixed === null && visible && ready && !document.body.classList.contains('dim') && (applied >= 0 || ++skyTick % 4 === 0)) { dirty = true; kick(); } }, 250);   // the sky keeps moving while you stand still (once a second when the still frame is the sharp one)
  var lastClock = -1;
  function tickClock() {
    if (!clockHands) return false;
    var d = new Date(), s = d.getSeconds(); if (s === lastClock) return false; lastClock = s;
    var hh = d.getHours() % 12 + d.getMinutes() / 60, mm = d.getMinutes() + s / 60, A = [hh / 12, mm / 60, s / 60];
    clockHands.forEach(function (c) { c.piv.rotation.z = (Math.PI / 2 - A[c.i] * Math.PI * 2) - c.a0; });
    return true;
  }
  setInterval(function () { if (visible && ready && tickClock()) { dirty = true; kick(); } }, 1000);
  var frames = [], bench = null, hiShown = null;

  function frame(now) {
    raf = null; readDom(); setLanding();
    // a scroll that does not move the camera (down in the detail sections, where the tour has ended): nothing to draw
    if (scrollOnly && idle && !dirty && ready && intro >= 1 && progress() === pShown && document.body.classList.contains('dim')) { scrollOnly = false; return; }
    scrollOnly = false;
    var dt = idle ? .016 : Math.min(.12, (now - last) / 1000 || .016), i; last = now; idle = false;   // real elapsed time, so a slow machine keeps up with the scroll instead of playing in slow motion
    // dynamic resolution: a slow GPU draws fewer pixels only while the view moves; the frame you stop on is drawn sharp
    var tt = wantSharp ? (SHARP ? -1 : 0) : skyStill ? 4 : tier; if (retier || tt !== applied) { retier = false; applied = tt; resize(); }   // dawn/dusk while you stand still: the screen's own resolution, never a dynamic drop (supersampling every frame was measured: 120-190 late frames on Iris Xe)
    if (!ready) { renderer.render(scene, camera); return; }
    if (!calm) time += dt;
    p = progress();
    if (calm) { pShown = p; pVel = 0; } else {   // critically damped spring towards p (time-based: the same motion at 30 or 144 fps)
      var om = 2 / P_SMOOTH, xx = om * dt, ex = 1 / (1 + xx + .48 * xx * xx + .235 * xx * xx * xx), ch = pShown - p, tmpv = (pVel + om * ch) * dt;
      pVel = (pVel - om * tmpv) * ex; pShown = p + (ch + tmpv) * ex;
      if (Math.abs(p - pShown) < 1e-5 && Math.abs(pVel) < 1e-4) { pShown = p; pVel = 0; }
    }
    if (intro < 1) { introT += dt * (p > .015 ? 4 : 1); intro = Math.min(1, introT / 2.6); if (intro > .8) settle(); } else settle();
    // the lights come on one after another: moon, monitor, desk lamp, floor lamp + string lights, LED strip. The light switch
    // (lampOn) turns off every lamp: desk lamp, floor lamp, LED strip and string lights. The moon and the screens stay.
    var want = [intro > .02 ? 1 : 0, intro > .3 ? 1 : 0, (intro > .5 && lampOn && layerReady(2)) ? 1 : 0, (intro > .82 && lampOn && layerReady(1)) ? 1 : 0, (intro > .66 && lampOn && layerReady(1)) ? 1 : 0], k = 1 - Math.pow(.004, dt);
    for (i = 0; i < 5; i++) on[i] += (want[i] - on[i]) * (calm ? 1 : k);
    var dayWant = layerReady(3) ? 1 : 0; dayIn += (dayWant - dayIn) * (calm ? 1 : k); if (Math.abs(dayWant - dayIn) < .004) dayIn = dayWant;
    flick = (intro > .3 && intro < .42) ? (Math.sin(time * 70) > 0 ? 1 : .25) : 1;
    sx += (px - sx) * .07; sy += (py - sy) * .07;
    var dnMoving = dnStep(now); setDay(); refreshLights(); if (updateMix(dt, false, travelling)) dirty = true;
    var doorsMoving = doorStep(dt), playBusy = false; for (var hk in hooks) if (hooks[hk] && hooks[hk](dt)) playBusy = true;
    playDim += (playDimTo - playDim) * (calm ? 1 : 1 - Math.exp(-dt * 6)); if (Math.abs(playDim - playDimTo) < .002) playDim = playDimTo;
    dimMat.uniforms.uA.value = playDim; dimQuad.visible = playDim > .002;
    playCam += ((playView ? 1 : 0) - playCam) * (calm ? 1 : 1 - Math.exp(-dt * 4.5)); if (Math.abs(playCam - (playView ? 1 : 0)) < .002) playCam = playView ? 1 : 0;

    // where the camera wants to be: the scroll position, or right in front of the thing you clicked
    var aspect = VW / Math.max(1, VH), c = camAt(pShown), want2 = focus ? focusPose(focus) : c, e = want2[0], t = want2[1], walking = free && !focus && cur, mx = 0, mz = 0;
    if (walking) { // you are steering: keys, the on-screen stick, and drag to look
      if (!playing) {   // a game has every walking control: you stand still until you leave it
        mx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy[0]; mz = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy[1]; var ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
        yaw += ((keys.e ? 1 : 0) - (keys.q ? 1 : 0)) * TURN_SPEED * dt;
        pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch + ((keys.lu ? 1 : 0) - (keys.ld ? 1 : 0)) * PITCH_SPEED * dt));   // up / down arrows: look up and down, smoothly like turning
      }
      var ease = 1 - Math.exp(-dt * 9); vel[0] += (mx * WALK_SPEED - vel[0]) * ease; vel[1] += (mz * WALK_SPEED - vel[1]) * ease;
      var sy2 = Math.sin(yaw), cy2 = Math.cos(yaw), cp = Math.cos(pitch);
      fpos[0] += (cy2 * vel[0] + sy2 * vel[1]) * dt; fpos[2] += (sy2 * vel[0] - cy2 * vel[1]) * dt; fpos[1] += (EYE - fpos[1]) * ease * .5; collide(fpos);
      e = fpos; t = [fpos[0] + sy2 * cp * 2, fpos[1] + Math.sin(pitch) * 2, fpos[2] - cy2 * cp * 2];
    }
    if (playView) { e = playView.e; t = playView.t; }   // a game's own view (the guitar): the camera glides there and back; your walking spot is kept
    if (window.__cam) { e = window.__cam[0]; t = window.__cam[1]; }   // debugging: look from anywhere
    if (aspect < .9 && !focus && !free) { var back = 1 + (1 - aspect) * .55 * (pShown > .12 ? 1 : .2); e = inRoom([t[0] + (e[0] - t[0]) * back, e[1], t[2] + (e[2] - t[2]) * back]); }   // phones step back, but never through a wall
    if (!cur) { cur = [e[0], e[1], e[2]]; tgt = [t[0], t[1], t[2]]; if (!calm && intro < 1) { cur[0] += .35; cur[2] += .3; } }
    var easing = focus || Math.abs(fAmt - (focus ? 1 : 0)) > .01 || Math.abs(par - (free ? 0 : 1)) > .01;   // walking up to an object, or in/out of walk mode
    var f = calm ? 1 : 1 - Math.exp(-dt * (playView || playMoving() ? 4.5 : walking ? 16 : easing || free ? FOLLOW : TOUR_FOLLOW)), dd; moved = 0;
    par += ((free ? 0 : 1) - par) * (calm ? 1 : 1 - Math.exp(-dt * 5));
    for (i = 0; i < 3; i++) { dd = (e[i] - cur[i]) * f; cur[i] += dd; moved += Math.abs(dd); tgt[i] += (t[i] - tgt[i]) * f; }
    fAmt += ((focus ? 1 : 0) - fAmt) * f; walk += moved;
    var bob = calm ? 0 : Math.sin(walk * 9) * Math.min(.012, moved * .6);                             // a hint of footsteps while you move
    eye.set(cur[0], cur[1] + bob, cur[2]);
    // looking around: the view turns a little towards the pointer
    var lx = tgt[0] - eye.x, ly = tgt[1] - eye.y, lz = tgt[2] - eye.z, ll = Math.hypot(lx, ly, lz), rx = -lz, rz = lx, rl = Math.hypot(rx, rz) || 1, lk = (1 - fAmt * .6) * par;
    look.set(tgt[0] + rx / rl * sx * ll * .62 * lk, tgt[1] - sy * ll * .34 * lk, tgt[2] + rz / rl * sx * ll * .62 * lk);
    turned = Math.abs(look.x - lastLook[0]) + Math.abs(look.y - lastLook[1]) + Math.abs(look.z - lastLook[2]); lastLook[0] = look.x; lastLook[1] = look.y; lastLook[2] = look.z;
    camera.position.copy(eye); camera.lookAt(look);
    camera.fov = aspect < .9 ? 74 : aspect < 1.3 ? 62 : 52; camera.aspect = aspect; camera.updateProjectionMatrix();
    var kx = aspect > 1.15 ? -.24 * fAmt : 0, ky = aspect < .9 ? (focus === 'projects' && boardOpen ? .44 : .3) * (pShown > .12 || focus ? 1 : .5) * Math.max(par, fAmt) : 0;   // the board on a phone sits higher, above the shorter drawer   // slide the picture on screen to leave room for the copy
    if (kx || ky) { camera.projectionMatrix.elements[8] -= kx; camera.projectionMatrix.elements[9] -= ky; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
    camera.updateMatrixWorld();
    shadeMat.uniforms.uMob.value = VW <= 980 ? 1 : 0; shadeMat.uniforms.uScrim.value = par;
    if (hi !== hiShown) { if (hiShown && hiMats[hiShown]) hiMats[hiShown].forEach(function (m) { m.userData.uHi.value = hoverU && hoverU.mats.indexOf(m) >= 0 ? -2.2 : 0; }); if (hi && hiMats[hi]) hiMats[hi].forEach(function (m) { m.userData.uHi.value = 1; }); hiShown = hi; }

    renderer.render(scene, camera);

    // hotspots follow their objects
    var stop = 0, best = 9; STOPS.forEach(function (s, n) { var d2 = Math.abs(pShown - s); if (d2 < best) { best = d2; stop = n; } });
    var moving = !free && moved > dt * 1.8, dim = document.body.classList.contains('dim') || !!playing, vw = VW, vh = VH;   // cover: read in readDom()
    todPause(dim || document.hidden);
    for (i = 0; i < spots.length; i++) {
      // the board's dot has a few places on the frame (ALT): the first one on screen and clear of the notes is used (the last
      // one used is tried first, so it does not hop about), so the board keeps its one dot when half of it is in view
      var s = spots[i], cand = s.key === 'projects' ? [s.p].concat(BOARD_ALT) : null, ci = 0, nC = cand ? cand.length : 1, P, ox, oy, oz, od, qv, show;
      for (var tries = 0; tries < nC; tries++) {
        ci = cand ? (tries === 0 ? (s.ai || 0) : (tries <= (s.ai || 0) ? tries - 1 : tries)) : 0; P = cand ? cand[ci] : s.p;
        ox = P[0] - eye.x; oy = P[1] - eye.y; oz = P[2] - eye.z; od = Math.hypot(ox, oy, oz);
        tmp.set(P[0], P[1], P[2]).project(camera);
        qv = tmp.z < 1 && tmp.z > -1 ? [(tmp.x * .5 + .5) * vw, (1 - (tmp.y * .5 + .5)) * vh] : null;
        // every dot you could see is offered, wherever you are: near ones big, far ones small. Only furniture in the way hides one.
        var seen = qv && od < 7 && (od < .5 || !blocked([eye.x, eye.y, eye.z], [ox / od, oy / od, oz / od], od - .4, P));
        show = settled && !dim && !landing && !moving && seen && !(boardOpen && s.key === 'projects') &&   // the board's dot steps aside while its cards are the targets
          qv[0] > 24 && qv[0] < vw - 24 && qv[1] > 76 && qv[1] < vh * (aspect < .9 && stop > 0 && !focus && !free ? .6 : 1) - 44;
        for (var cc = 0; show && cc < cover.length; cc++) { var cb = cover[cc]; if (qv[0] > cb.left - 16 && qv[0] < cb.right + 16 && qv[1] > cb.top - 16 && qv[1] < cb.bottom + 16) show = false; }
        if (show) { if (cand) s.ai = ci; break; }
      }
      // a dot is moved and sized only while it shows or fades out (~0.4 s), and only when that changes: writing all twenty every
      // frame made the browser restyle them (and restart their size transition) on every frame
      s.fade = show ? 26 : Math.max(0, (s.fade || 0) - 1);
      if (qv && s.fade) {
        var tf = 'translate3d(' + qv[0].toFixed(1) + 'px,' + qv[1].toFixed(1) + 'px,0)'; if (s.tf !== tf) { s.tf = tf; s.el.style.transform = tf; }
        var kk = Math.round(clamp(1.95 - od * .2, .72, 1.6) * 20) / 20;   // dot size: about 10 px across the room, about 22 px up close
        if (s.k !== kk) { s.k = kk; s.el.style.setProperty('--k', kk); }
      }
      s.want = show; s.qv = qv; s.od = od;
    }
    // the wall: one dot from afar, one per frame once you are close (2.8 m) or the five frames sit clearly apart on screen (a phone's view stands further back)
    var fr = [], fw = null, fmin = 99, sep = 999;
    for (i = 0; i < spots.length; i++) { s = spots[i]; if (s.key === 'frames') fw = s; else if (/^f\d$/.test(s.key) && s.want) { fr.push(s); fmin = Math.min(fmin, s.od); } }
    for (i = 0; i < fr.length; i++) for (var j2 = i + 1; j2 < fr.length; j2++) sep = Math.min(sep, Math.hypot(fr[i].qv[0] - fr[j2].qv[0], fr[i].qv[1] - fr[j2].qv[1]));
    var split = fr.length > 0 && (fmin <= 2.8 || (fmin <= 4.2 && sep >= 44));
    if (split) { if (fw) fw.want = false; } else fr.forEach(function (x) { x.want = false; });
    // two dots on top of each other cannot both be tapped: show the nearer one; the other appears once you are close enough for them to separate
    for (i = 0; i < spots.length; i++) {
      var A = spots[i]; if (!A.want) continue;
      for (var j = 0; j < spots.length; j++) { var B = spots[j]; if (j !== i && B.want && B.od < A.od && Math.hypot(A.qv[0] - B.qv[0], A.qv[1] - B.qv[1]) < 34) { A.want = false; break; } }
    }
    for (i = 0; i < spots.length; i++) { s = spots[i]; if (s.shown !== s.want) { s.shown = s.want; s.el.classList.toggle('is-on', !!s.want); s.el.tabIndex = s.want ? 0 : -1; } }
    placeChips(); placeTry(); placeDN(); placeCards(); if (petPlace) petPlace();
    // frame timing: struggling? draw fewer pixels. Room.bench() reads the same numbers.
    frames.push(dt * 1000); if (frames.length > (bench ? 4000 : 240)) frames.shift();
    // only while the camera moves: a changing sky alone (dawn, dusk) never lowers the resolution
    var camMoved = moved > .0006 || turned > .0015 || Math.abs(p - pShown) > .0004 || (walking && (Math.abs(vel[0]) + Math.abs(vel[1]) > .002 || keys.q || keys.e || keys.lu || keys.ld)) || playMoving();
    if (camMoved && ptr && now - lastPick > 150) { lastPick = now; needPick = true; }   // what is under the pointer changes as you move (at most every 150 ms; read at the start of the next frame)
    if (!lazyP && free && camMoved && uses.doorL && Math.hypot(fpos[0] - uses.doorL.hinge[0], fpos[2] - uses.doorL.hinge[1]) < 3) loadLazy();   // walking up to the closet
    if (!calm && intro >= 1 && !bench && applied >= 0 && camMoved) {
      // averaged, because with vsync a device managing 50 fps alternates 16.7 and 33 ms frames: counting only long frames never trips
      ema += (Math.min(dt, .05) - ema) * .08;
      slow = ema > .0178 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && tier < 3) { tier++; slow = 0; fast = 0; ema = .0167; retier = true; dirty = true; if (now - upAt < 5000) upNeed *= 3; }
      // 2 s of keeping up: try one step sharper. If that step falls behind again soon after, wait 3x longer before the next try (no pumping)
      fast = dt < .0185 ? fast + 1 : 0; if (fast > upNeed && tier > 0) { tier--; fast = 0; ema = .0167; upAt = now; retier = true; dirty = true; }
    }
    travelling = Math.abs(p - pShown) > .0004 || moved > .0006 || Math.abs(pVel) > .002;
    var busy = bench || dnMoving || doorsMoving || playBusy || playDim !== playDimTo || playMoving() || (walking && (Math.abs(vel[0]) + Math.abs(vel[1]) > .002 || mx || mz || keys.q || keys.e || keys.lu || keys.ld)) || Math.abs(par - (free ? 0 : 1)) > .003 || intro < 1 || Math.abs(p - pShown) > .0004 || Math.abs(pVel) > .002 || moved > .0006 || turned > .0015 || Math.abs(fAmt - (focus ? 1 : 0)) > .002 || Math.abs(px - sx) + Math.abs(py - sy) > .002 || on.some(function (v, n) { return Math.abs(v - want[n]) > .004; }) || dayIn !== dayWant;
    // dawn and dusk: the light changes a little every frame, so frames keep coming (at full resolution if you stand still);
    // once the sky settles the room goes back to drawing only on demand, with one sharp frame.
    var sky = skyLive(); skyStill = !busy && sky;
    if (busy || sky) wantSharp = false;
    // the sky alone changes so slowly (a whole dawn takes ~30 s) that 10 frames a second look the same as 60 and cost a sixth
    if (busy) { dirty = false; kick(); } else if (sky) { dirty = false; if (!skyT) skyT = setTimeout(function () { skyT = 0; dirty = true; kick(); }, 100); } else if (applied >= 0 && (SHARP || applied > 0)) { wantSharp = true; dirty = false; kick(); } else if (dirty) { dirty = false; kick(); } else idle = true;
  }
  var scrollOnly = false, skyT = 0;   // the next frame was asked for by a scroll alone (any other kick clears it); the next dawn/dusk frame
  function kick() { scrollOnly = false; if (!raf && visible) raf = requestAnimationFrame(frame); }
  window.addEventListener('scroll', function () { var had = !!raf; kick(); if (!had && raf) scrollOnly = true; }, { passive: true });
  window.addEventListener('resize', function () { dirtySize = true; dirty = true; resize(); if (raf) cancelAnimationFrame(raf); raf = null; frame(performance.now()); });
  window.addEventListener('pageshow', function () { dirty = true; kick(); });
  window.addEventListener('pointermove', function (e) { if (calm || e.pointerType === 'touch') return; px = e.clientX / VW - .5; py = e.clientY / VH - .5; kick(); }, { passive: true });
  // keyboard: W A S D (or the arrow keys once you are walking) to move, Q and E to turn
  var KEYMAP = { w: 'w', a: 'a', s: 's', d: 'd', q: 'q', e: 'e', arrowup: 'lu', arrowdown: 'ld', arrowleft: 'q', arrowright: 'e' };   // W/S walk; the up/down arrows look up and down
  function typing(el) { return el && (/^(input|textarea|select)$/i.test(el.tagName) || el.isContentEditable); }
  window.addEventListener('keydown', function (ev) {
    if (playing) return;   // the game has the keyboard (its own keys, Esc to leave)
    if (ev.key === 'Enter' && !ev.repeat && !typing(ev.target) && !(ev.target && ev.target.closest && ev.target.closest('a, button, [role="button"], summary, [tabindex]')) && !document.querySelector('dialog[open]') && !document.body.classList.contains('dim')) {
      var U = hoverU || pickAt(window.innerWidth / 2, window.innerHeight / 2); if (U && use(U)) ev.preventDefault(); return;   // Enter uses what you point at (or what is in the middle of the view)
    }
    var k = KEYMAP[(ev.key || '').toLowerCase()]; if (!k || ev.ctrlKey || ev.metaKey || ev.altKey || typing(ev.target) || document.querySelector('dialog[open]') || document.body.classList.contains('dim')) return;
    if (ev.repeat && !keys[k]) return;   // a key still held from a game is not a new step
    var arrow = ev.key.length > 1; if (arrow && (!free || document.documentElement.classList.contains('drawer-open'))) return;   // arrows scroll the page (or an open drawer) as usual until you are walking
    if (!free) setFree(true); if (arrow) ev.preventDefault(); keys[k] = 1; kick();
  });
  window.addEventListener('keyup', function (ev) { var k = KEYMAP[(ev.key || '').toLowerCase()]; if (k) { keys[k] = 0; kick(); } });
  window.addEventListener('blur', function () { keys = {}; joy[0] = joy[1] = 0; });
  new MutationObserver(function () { todPause(document.hidden || document.body.classList.contains('dim') || !!playing); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // the moment a game or dialog dims the room
  document.addEventListener('visibilitychange', function () { visible = !document.hidden; todPause(!visible || document.body.classList.contains('dim')); if (visible) { last = performance.now(); kick(); } });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); noWebGL('WebGL context lost'); });

  /* ------------------------------------------------------------ boot */
  resize(); setDay();
  if (window.pageYOffset > 4) { intro = 1; }          // arriving mid-page: skip the intro
  last = performance.now(); kick();

  if (/[?&]debug/.test(q)) window.__room = { SPOT: SPOT, OCC: OCC, blocked: blocked, uW: uW, uL: uL, setClock: function (h) { todStart = h; todT0 = performance.now(); if (todPaused !== null) todPaused = todT0; todFixed = null; }, hour: function () { return hourNow(); }, stats: function () { var l = 0; for (var g in groups) l += groups[g].live.value; return { remixes: remixN, live: l }; }, groups: groups,
    remixAll: function () { for (var g in groups) groups[g].stale = true; updateMix(0, true); }, renderer: renderer, scene: scene, camera: camera, sky: sky, kick: function () { dirty = true; kick(); },
    uses: uses, pickAt: function (x, y) { var U = pickAt(x, y); return U ? U.key : null; }, use: function (k) { return use(uses[k]); }, hover: function () { return hoverU ? hoverU.key : null; }, tries: function () { return tryEls.map(function (T) { var r = T.el.getBoundingClientRect(); return { key: T.U.key, on: !!T.shown, tried: !!triedSet[T.U.key], x: T.x, y: T.y, k: T.k, box: { l: r.left, t: r.top, r: r.right, b: r.bottom } }; }); },
    walker: function () { return { pos: fpos.slice(), yaw: yaw, pitch: pitch, free: free, keys: Object.keys(keys).filter(function (k) { return keys[k]; }), joy: joy.slice() }; },
    lazy: function () { return { asked: !!lazyP, done: lazyDone }; },
    cards: function () { return cardEls.map(function (b, n) { var r = b.getBoundingClientRect(); return { on: !!b.shown, hot: cardHot === n, glow: !!(cardFx[n] && cardFx[n].visible), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }); }, boardOpen: function () { return boardOpen; },
    place: function (x, z, yw, pt) { fpos[0] = x; fpos[2] = z; if (yw !== undefined) yaw = yw; if (pt !== undefined) pitch = pt; collide(fpos); kick(); }, collide: function (x, z) { return collide([x, EYE, z]); },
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
})();
