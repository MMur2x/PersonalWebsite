  // room/renderer.js: the WebGL renderer, Save-Data and slow connections. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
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
  renderer.debug.checkShaderErrors = /[?&]debug/.test(location.search);   // asking each shader for its errors waits for it to compile
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = AgXToneMapping; renderer.setClearColor(0x050608, 1);
  var q = location.search;
  var coarse = window.matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 820;
  var MOBILE = /[?&]room=mobile/.test(q) || (!/[?&]room=desktop/.test(q) && ((coarse && small) || (navigator.deviceMemory || 8) <= 4 || renderer.capabilities.maxTextureSize < 4096));
  var PROFILE = MOBILE ? 'mobile' : 'desktop', BASE = 'assets/models/';
  var PREMIX = +((/[?&]pm=(\d+)/.exec(q) || [])[1]) || (MOBILE ? 512 : 1024);   // lightmap pre-mix size (?pm= to compare)
  var MV = '?v=17';   // model version: bump whenever room*.glb or the lightmaps are rebuilt, so caches never mix old and new
  var GLB = BASE + (MOBILE ? 'room-mobile.glb' : 'room.glb') + MV, LMDIR = BASE + 'lightmaps/' + PROFILE + '/';
  if (/[?&]debug/.test(q)) { var pre = Array.prototype.map.call(document.querySelectorAll('link[rel="preload"][as="fetch"]'), function (l) { return l.getAttribute('href'); });   // index.html starts these downloads early
    if (pre.length && pre.indexOf(GLB) < 0) console.warn('room: index.html preloads ' + pre[0] + ' but the room loads ' + GLB + ': keep the two in step'); }
  var scene = new Scene(), camera = new PerspectiveCamera(52, 1, .05, 1500);

