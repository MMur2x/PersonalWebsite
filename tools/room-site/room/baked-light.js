  // room/baked-light.js: the four baked light layers, the night fill, the pre-mixes, the sun patch shader, emissive things. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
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
  var mixOk = false;   // the pre-mixed shader is compiled after the first view (load.js); until then every area stays live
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
      if (!COMBINE || !mixOk || (!all && (wStill < .3 || budget <= 0 || hold))) { setLive(G, 1); pending = pending || COMBINE; continue; }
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
    detPatch(sh, u, u.kind);   // the surface detail (room/detail.js)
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

