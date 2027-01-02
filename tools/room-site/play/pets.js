/* The pet on the bed (assets/js/play-pets.js). Osiris, a grey cat, is loaded after the room's first view
   (assets/models/pets/cat_adult.glb) and sleeps curled up in the middle of the bed: breathing, now and then an ear twitch
   or a flick of the tail tip. Point at him (or press on him) and he lifts his head, opens his eyes, blinks and settles back.
   A cream tag floats over him ("My cat: Osiris", with a pencil to rename him and "Click to change pets!"); clicking him or
   that line opens the picker: five animals, each with its own researched colours and patterns (docs/pets-research.md).
   Other pets load from assets/models/pets/ the first time they are chosen. Choices and the name last for this visit only
   and the name never leaves the page.
   The coat is drawn by the shader below from what each vertex carries (tools/room-build/pets/pets_build.py): _body (along the body,
   round it, which part), _mark (darker, paler, black), _flow (which way the hair lies) and the vertex colour (the creases' shade, a
   tabby's face lines, how long the hair is). So one mesh serves every colour and pattern, and there are no textures to load. Hair is
   noise smeared along _flow; on a computer a few thin see-through layers over the skin give it depth and a soft outline. Reptiles get
   scales and bumps instead. The room has no live lights (its light is baked), so the pet is lit by its own key and fill light, in the
   shader, as bright as ctx.light() says the room is. */
import { SPECIES, ORDER, OSIRIS, switchSpecies, colorOf, modelOf, looks, filterName, cleanName, tagText, hintText, describe, arrowMove, NAME_MAX } from './pets-core.js';

const MODEL_V = '4';
const BED = [4.76, .598, 1.15];       // where the pet lies (three.js coordinates): towards the pillows, clear of the game controller and, from the bed stop, of the backpack in front
const FACE = [4.0, 4.5];              // where every pet's face points (x, z): between the doorway, where a visit starts, and the tour's bed stop, so it faces you, never the window
const PATH_LEN = { cat_adult: .887, cat_kitten: .63, dog_adult: 1.11, dog_adult_long: 1.11, dog_puppy: .772, dog_puppy_long: .772, chameleon: .883, snake: 1.728, hamster: .17 };   // body length (nose to tail tip, m) of each model's _BODY.x
const TURN = { chameleon: .5 };       // a chameleon is known by its side (the casque, the curled tail), and each eye looks your way on its own: turned a little away
let ctx = null, T = null, root = null, pet = { ...OSIRIS }, shown = null, loading = null, cache = {}, mats = null, U = null;
let tag = null, ui = null, pctx = null, openedWith = null, wakeHover = false, wake = 0, open = 0, blinkT = 0, nextIdle = 0, timer = 0, lastNow = 0, look = 0;
const touchOnly = () => !!window.__handheld;

/* ---------------------------------------------------------------- the coat shader */
const NOISE = `
float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(pHash(i), pHash(i + vec2(1., 0.)), f.x), mix(pHash(i + vec2(0., 1.)), pHash(i + vec2(1., 1.)), f.x), f.y); }
vec2 pCell(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9., id = 0.;   // distance to the nearest random point, and its id
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), o = vec2(pHash(i + g), pHash(i + g + 17.3)) * .7 + .15;
    float e = length(g + o - f); if (e < d) { d = e; id = pHash(i + g + 41.1); } }
  return vec2(d, id); }
const mat3 TILT = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);   // the grid of the noise turned, so it never lines up with a body
float n3(vec3 p, float w) { return texture(uN3, TILT * p / (w * 32.)).r; }   // soft random lumps about w metres across
// the same lumps smeared along the hair: strands w wide and l long (0..1, about .5)
float strands(vec3 p, vec3 f, float w, float l) { float a = 0.; for (int i = 0; i < TAPS; i++) a += n3(p + f * ((float(i) + .5) / float(TAPS) - .5) * l, w); return clamp((a / float(TAPS) - .5) * 3.4 + .5, 0., 1.); }`;
const COAT = `
vec3 petCoat(vec3 P) {
  float s = vBody.x, u = vBody.y, r = vReg, S = s * uLen, U2 = u * uGirth;
  int code = int(uCode + .5);
  vec3 c = uBase;
  if (r > 11.5 && r < 12.5) { float g = n3(P * vec3(.15, 1., 1.), .003); c = mix(vec3(.05, .028, .014), vec3(.17, .1, .05), smoothstep(.3, .7, g)); }   // the chameleon's branch
  else if (r > 12.5 && r < 13.5) c = vec3(.05, .012, .015);                                                                                                   // a snake's tongue
  else if (r > 13.5 && r < 14.5) c = vec3(.8);                                                                                       // whiskers
  else {
  float wob = n3(P, .03) - .5, tail = step(5.5, r) * step(r, 6.5), limb = step(3.5, r) * step(r, 5.5), face = step(.5, r) * step(r, 3.5);
  if (uReptile < .5) {
    c = mix(c, uAccent, smoothstep(0., .7, vMark.x) * uShade);               // darker along the back and at the ear tips
    c = mix(c, uPale, vMark.y);                                              // paler underneath and round the mouth
    if (uFlash > .5) c = mix(c, uDark, smoothstep(.72, .95, vMark.x) * .85);   // the hamster's cheek flash
  }
  if (code == 1) {            // one spot: a white chest-and-belly patch (a grey patch on a white cat)
    if (uWhite > .5) { float d = length(vec2((s - .52) * uLen * 5., (u - .3) * 1.6)) + wob * .25; c = mix(uLight, c, smoothstep(.34, .42, d)); }
    else { float m = max(max(smoothstep(.60, .67, u + wob * .2) * (1. - smoothstep(.45, .62, s)) * (1. - face), face * smoothstep(.35, .5, vMark.y + wob * .2)), r > 4.5 && r < 5.5 ? 1. : 0.); c = mix(c, uLight, m * (1. - tail)); }
  } else if (code == 2 || code == 3) {     // the tabbies: narrow stripes down the sides (or broken into spots), a dark line along the spine, bars on the legs, rings on the tail, the M on the forehead
    float w = .5 + .5 * sin((S / .034 + wob * 1.5 + u * .5) * 6.2832), band = smoothstep(.5, .78, w + wob * .5) * (1. - smoothstep(.66, .8, u));
    if (code == 3) { vec2 q = pCell(vec2(S / .03, U2 / .027) + wob * .5); band = (1. - smoothstep(.27, .38, q.x)) * (1. - smoothstep(.68, .8, u)); }
    band = max(band, (1. - smoothstep(.07, .13, u + wob * .08)) * (1. - tail) * .9);
    if (limb > .5) band = smoothstep(.55, .8, .5 + .5 * sin((S / .026 + wob) * 6.2832)) * .8;
    if (tail > .5) band = max(smoothstep(.45, .7, .5 + .5 * sin((S / .036 + wob * .5) * 6.2832)), smoothstep(.95, .97, s));
    if (face > .5) band = 0.;
    c = mix(c, uDark, max(band * .88, r > 2.5 && r < 3.5 ? 0. : vPaint * .9));
  } else if (code == 4) {     // spots all over (dogs): small, scattered, a little darker than the coat
    vec2 q = pCell(vec2(S / .05, U2 / .05) + wob * .3);
    c = mix(c, uDark * .6, (1. - smoothstep(.18, .3, q.x)) * step(.45, q.y));
  } else if (code == 5) {     // banded (hamster): a white band round the middle
    float m = smoothstep(.36, .39, s + wob * .03) * (1. - smoothstep(.56, .59, s + wob * .03));
    c = mix(c, uLight, m);
  } else if (code == 6) {     // dominant spot (hamster): white with coloured spots
    vec2 q = pCell(vec2(S / .03, U2 / .03) + wob * .3);
    c = mix(uLight, uBase, (1. - smoothstep(.3, .42, q.x)) * step(.35, q.y));
  } else if (code == 7) {     // roan (hamster): white, ticked with colour, heaviest on the head
    float tick = step(mix(.38, .68, smoothstep(.15, .7, s)), n3(P, .0012));
    c = mix(uLight, uBase, max(tick, 1. - smoothstep(.12, .22, s)) );
  } else if (code == 8) {     // snakes: each species' own markings
    int v = int(uVar + .5);
    if (v == 0) {             // green: one bright green, a few pale flecks along the spine
      c = mix(c, uDark, (1. - smoothstep(.0, .5, u)) * .35); vec2 q = pCell(vec2(S / .05, U2 / .05)); c = mix(c, uAccent, (1. - smoothstep(.1, .16, q.x)) * step(.5, q.y) * (1. - smoothstep(.12, .2, u)) * .8);
    } else if (v == 1) {      // corn snake: red saddles outlined in black down the back, smaller blotches low on the sides, a spear point on the head
      float k = fract(S / .078) - .5, d = length(vec2(k / .34, u / .40)) + wob * .22, k2 = fract(S / .078 + .5) - .5, d2 = length(vec2(k2 / .17, (u - .60) / .10)) + wob * .25;
      float on = 1. - step(.5, face); d = min(d, d2 * .98);
      c = mix(c, uDark, (1. - smoothstep(.84, .88, d)) * on); c = mix(c, uAccent, smoothstep(.80, .86, d) * (1. - smoothstep(1., 1.06, d)) * on);
      c = mix(c, uDark, smoothstep(.3, .6, vMark.x)); c = mix(c, uAccent, smoothstep(.1, .3, vMark.x) * (1. - smoothstep(.45, .7, vMark.x)));
    } else {                  // ball python: rounded tan "alien heads" on the sides, each with two dark eyes, and a broken tan line along the spine
      float n = S / .085, k = fract(n) - .5, id = pHash(vec2(floor(n), 3.)), w = .33 + .1 * id - .10 * smoothstep(.5, .75, u);
      float d = length(vec2(k / w, (u - .52) / .30)) + wob * .3, e = length(vec2((abs(k) - .13) / .07, (u - .44) / .07)) + wob * .3;
      float on = 1. - step(.5, face); c = mix(c, uDark, (1. - smoothstep(.86, .98, d)) * on); c = mix(c, uLight, smoothstep(.72, .84, d) * (1. - smoothstep(.88, .98, d)) * .5 * on); c = mix(c, uBase * .8, (1. - smoothstep(.8, 1.05, e)) * on);
      c = mix(c, uDark, (1. - smoothstep(.05, .09, u + wob * .06)) * step(.45, pHash(vec2(floor(n + .5), 9.))) * on); c = mix(c, uDark, smoothstep(.5, .75, max(0., face * smoothstep(.45, .55, u) * (1. - smoothstep(.62, .7, u)))));   // the stripe through the eye
    }
  } else if (code == 9) {     // chameleon: bold upright bands, flecks, a pale stripe low on the side
    float flank = 1. - smoothstep(.78, .92, u), bar = smoothstep(.42, .66, .5 + .5 * sin((S / .062 + wob * .7) * 6.2832)) * flank;
    c = mix(c, c * .62, bar * .55); float in2 = smoothstep(.72, .92, .5 + .5 * sin((S / .062 + wob * .7) * 6.2832 + 3.1416 + .9)) * flank;
    c = mix(c, uDark, in2 * (1. - limb * .6) * .92);
    c = mix(c, uAccent, smoothstep(.64, .70, n3(P, .0065)) * .6);
    c = mix(c, uLight, max(vMark.y * .8, face * smoothstep(.55, .8, u) * .5));
    c *= .82 + .36 * n3(P, .0022);
  }
  if (uReptile > .5 && code != 9) {          // a snake's wide belly plates
    float b = smoothstep(.79, .82, u); c = mix(c, uBellyC, b);
    if (code == 8 && uVar > .5 && uVar < 1.5) c = mix(c, vec3(.012), b * step(.5, pHash(vec2(floor(S / .016), floor(u * 14.)))));   // the corn snake's checkers
  }
  if (r > 2.5 && r < 3.5) { float e = smoothstep(.3, .7, vPaint); c = mix(c, mix(c * .55, uInner, .62), e); }   // inside the ears
  if (r > 7.5 && r < 8.5) c = mix(c, c * .8, .5);              // eyelids
  c = mix(c, uInk, clamp(vMark.z, 0., 1.) * .88);            // the mouth's line, the rims of the eyes, between the toes
  if (uFeet > .5 && r > 4.5 && r < 5.5) c = mix(c, uInner, .85);   // a hamster's pink feet
  c = mix(c, uNose, smoothstep(.38, .62, vNose));
  if (uReptile < .5) { float y = dot(c, vec3(.2126, .7152, .0722)); c = pow(c, vec3(1.14)); c *= 1. + .55 * smoothstep(.45, .8, y) + .45 * (1. - smoothstep(.008, .035, y)) * (1. - vNose); }   // white hair scatters light and black hair shines: neither goes flat grey or flat black
  }
  return c;
}`;
/* hair and scales: sets how the skin is lit (hN: the normal's tilt along (x) and across (y) the hair) and shaded (hS) */
const SKIN = `
vec2 hN = vec2(0.); float hS = 1., hRim = 0.; vec3 hP = vObj * uScale;
{ vec3 F = normalize(vFlowO + 1e-5); bool furry = uReptile < .5 && vReg < 8.5 || vReg > 10.5 && vReg < 11.5;
  if (furry) {
    float fine = strands(hP, F, uHair.x, uHair.y), lock = strands(hP + 3.1, F, uHair.x * 3.6, uHair.y * 2.2), other = strands(hP + 7.7, F, uHair.x * 1.5, uHair.y);
    float k = mix(.35, 1., clamp(vHair * 2., 0., 1.));
    hS = mix(1., (.66 + .5 * fine) * (.82 + .34 * lock), k); hN = (vec2(lock, other) - .5) * vec2(.35, .8) * k; hRim = fine;
  } else if (uReptile > .5 && uCode > 8.5 && vReg < 8.5) {      // a chameleon's granular skin
    float a = n3(hP, .0026), b = n3(hP + 5., .0026), g = n3(hP + 9., .0042); hN = (vec2(a, b) - .5) * 1.7; hS = .74 + .5 * smoothstep(.25, .7, g);
  } else if (uReptile > .5 && vReg < 8.5) {                     // a snake: overlapping scales in staggered rows, plates underneath
    float S = vBody.x * uLen, u = vBody.y;
    if (u < .8) { float head = step(.5, vReg) * step(vReg, 3.5); vec2 q = vec2(S / mix(.0098, .0070, head), u * mix(13., 9., head)); q.x += .5 * mod(floor(q.y), 2.); vec2 c = fract(q) - vec2(.5); float e = max(abs(c.y) * 1.15, length(vec2(c.x * .95, c.y))) * 2.;
      hN = vec2(c.x * 1.0 + .12, c.y * 1.3); hS = mix(1., .45, smoothstep(.72, 1.05, e)) * (.93 + .14 * pHash(floor(q))); }
    else { float c = fract(S / .0085) - .5; hN = vec2(c * .7, 0.); hS = mix(1., .6, smoothstep(.36, .5, abs(c))); }
  } }`;
// a key light and a fill from above and below, added to whatever lighting the material does (none: no scene lights). The room's
// ctx.lightAt() says where the key comes from and its colour, from the same weights as the lightmaps: the window's cool
// skylight by day (warm sun when it falls on the pet), the lamps' warm light at night. Without it: a warm key from the lamp side.
const LIGHT = `
  { IncidentLight kl; kl.direction = normalize((viewMatrix * vec4(uKey, 0.)).xyz); kl.color = uKeyC * uBright * uGain.x * mix(.45, 1., petAO); kl.visible = true;
    RE_Direct(kl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    float up = dot(geometryNormal, viewMatrix[1].xyz) * .5 + .5;
    irradiance += mix(uFillD, uFillU, up) * uBright * uGain.y * petAO; }`;
const SHELLS = () => (touchOnly() || innerWidth <= 700 ? 0 : 7);   // the see-through layers of hair: a computer only
let noise3 = null;
function noiseTex() {   // 32 x 32 x 32 random values that repeat; the same ones every visit
  if (noise3) return noise3;
  const n = 32, d = new Uint8Array(n * n * n); let a = 20260; for (let i = 0; i < d.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; d[i] = a >>> 24; }
  noise3 = new T.Data3DTexture(d, n, n, n); noise3.format = T.RedFormat; noise3.type = T.UnsignedByteType; noise3.minFilter = T.LinearMipmapLinearFilter; noise3.magFilter = T.LinearFilter; noise3.wrapS = noise3.wrapT = noise3.wrapR = T.RepeatWrapping; noise3.generateMipmaps = true; noise3.unpackAlignment = 1; noise3.needsUpdate = true; return noise3;
}
/* kind: 'coat', 'eye' or 'shell' (a layer of hair, `layer` 0..1 of the way out; it shares the coat's inputs, `P`) */
function coatMaterial(kind, P, layer) {
  const isEye = kind === 'eye', shell = kind === 'shell', m = new T.MeshStandardMaterial({ roughness: isEye ? .16 : .9, metalness: 0 });
  const u = m.userData; u.uHi = { value: 0 }; u.uLayer = { value: layer || 0 }; const C = () => ({ value: new T.Color() }), N = v => ({ value: v });
  u.P = P || { uBase: C(), uDark: C(), uLight: C(), uAccent: C(), uBellyC: C(), uNose: C(), uPale: C(), uInk: C(), uInner: C(), uSheen: C(),
    uCode: N(0), uVar: N(0), uWhite: N(0), uShade: N(.8), uFlash: N(0), uFeet: N(0), uReptile: N(0), uLen: N(.8), uGirth: N(.2), uScale: N(1), uFur: N(0), uHair: N(new T.Vector2(.0016, .016)), uGain: N(new T.Vector2(.43, .20)), uN3: N(noiseTex()),
    uKey: N(new T.Vector3(-.35, .8, .5)),   // (the way to the light, in the room's own axes)
     uBright: N(1), uKeyC: N(new T.Color(1, .9, .78)), uFillU: N(new T.Color(.46, .44, .42)), uFillD: N(new T.Color(.2, .17, .14)) };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u.P); sh.uniforms.uHi = u.uHi; sh.uniforms.uLayer = u.uLayer;
    if (!isEye) sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 _body; attribute vec3 _mark; attribute vec3 _flow; attribute vec4 color; uniform float uScale, uFur, uLayer;
varying vec3 vBody, vObj, vMark, vFlowO, vFlowV; varying float vAO, vPaint, vHair, vNose; flat varying float vReg;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
 vBody = _body; vReg = floor(_body.z + .5); vObj = position; vMark = _mark; vFlowO = _flow; vAO = color.r; vPaint = color.g; vHair = color.b; vNose = color.a;
 ${shell ? 'transformed += (normal * (1. - .35 * uLayer) + _flow * uLayer * .9) * uFur * uLayer * vHair / uScale;' : ''}`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
 { vec4 fl = vec4(_flow, 0.);
 #ifdef USE_SKINNING
 fl = skinMatrix * fl;
 #endif
 vFlowV = normalMatrix * fl.xyz; }`);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
#define TAPS ${touchOnly() ? 4 : 7}
uniform vec3 uBase, uDark, uLight, uAccent, uBellyC, uNose, uPale, uInk, uInner, uSheen, uKey, uKeyC, uFillU, uFillD; uniform vec2 uHair, uGain; uniform highp sampler3D uN3;
uniform float uCode, uVar, uWhite, uShade, uFlash, uFeet, uReptile, uLen, uGirth, uBright, uHi, uScale, uLayer;
${isEye ? '' : 'varying vec3 vBody, vObj, vMark, vFlowO, vFlowV; varying float vAO, vPaint, vHair, vNose; flat varying float vReg;' + NOISE + COAT}`);
    if (!isEye) f = f.replace('#include <map_fragment>', shell
      ? `vec3 hP = vObj * uScale; if (vHair < .05 || vReg > 7.5 || vMark.z > .25) discard;
 vec3 F = normalize(vFlowO + 1e-5); float st = n3(hP - F * uLayer * .004, uHair.x * .8), lk = strands(hP + 3.1, F, uHair.x * 3.6, uHair.y * 2.2);
 if ((st - .5) * 2.2 + .5 + (lk - .5) * .35 < .22 + uLayer * .62) discard;
 float petAO = mix(vAO, 1., .15); vec2 hN = vec2(lk - .5, st - .5) * vec2(.5, 1.1); float hRim = st; diffuseColor.rgb = petCoat(hP) * (.72 + .46 * uLayer) * (.8 + .4 * lk);`
      : SKIN + '\n float petAO = vAO; diffuseColor.rgb = petCoat(hP) * hS;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
 { vec3 Tt = normalize(vFlowV - normal * dot(vFlowV, normal) + 1e-5), Bt = cross(normal, Tt); if (dot(Bt, viewMatrix[1].xyz) > 0.) Bt = -Bt; normal = normalize(normal - Tt * hN.x - Bt * hN.y * (uReptile > .5 ? -1. : 1.)); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vNose > .5 ? .34 : uReptile > .5 ? (uCode > 8.5 ? .62 : .42) : .92;`);
    else f = f.replace('#include <map_fragment>', '#include <map_fragment>\n float petAO = 1.;');
    f = f.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LIGHT)
      .replace('#include <opaque_fragment>', (isEye ? '' : `{ float fr = pow(1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.), 3.); if (uReptile < .5) outgoingLight += uSheen * fr * (.25 + .75 * hRim) * uBright * petAO * (uFillU + uKeyC * .35); }\n`) + '#include <opaque_fragment>')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.rgb += (uHi < 0. ? vec3(.86) : vec3(1., .8, .55)) * abs(uHi) * .05 * (.25 + gl_FragColor.rgb);   // pointed at: a glow in step with the coat, so a black cat stays black');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'pet-' + kind + (touchOnly() ? '-t' : '');
  return m;
}
/* the room's light on the pet, each frame: the key's direction and colour and the fill (ctx.lightAt, at the middle of its
   back), and its contact shadow: darker and tighter under one strong light, wider and fainter under the window's broad
   skylight, leaning away from the light (a few cm; more when the sun falls on it) */
let kW = null, sOff = null;
function relight(m) {
  if (!kW) { kW = new T.Vector3(); sOff = new T.Vector3(); }
  const B = ctx.light(), at = m.group.localToWorld(kW.copy(m.mid)), L = ctx.lightAt ? ctx.lightAt(at.setY(at.y + m.size.y * .3)) : null;
  for (const mat of [m.M.coat, m.M.eye]) {
    const P = mat.userData.P;
    P.uBright.value = B * (L ? L.boost : 1);
    if (L) { P.uKey.value.copy(L.dir); P.uKeyC.value.copy(L.color); P.uFillU.value.copy(L.up); P.uFillD.value.copy(L.down); } else P.uKey.value.set(-.35, .8, .5);
  }
  if (!L || !m.shadow) return;
  const soft = L.day * (1 - L.sun), sh = m.shadow, k = 1 + .2 * soft;
  const f = 1.25 * k / 1.6, tx = sh.material.map; tx.repeat.set(1 / f, 1 / f);
  sh.material.opacity = Math.min(1, .78 + .22 * (1 - soft) + .15 * L.sun);
  // lean away from the light: its direction on the bed, turned into the group's frame (it only turns about y)
  sOff.set(-L.dir.x, 0, -L.dir.z); const len = sOff.length(); if (len > 1e-3) sOff.multiplyScalar((.03 + .09 * L.sun) * Math.min(1, len / .6) / len);
  sOff.applyAxisAngle(kW.set(0, 1, 0), -m.group.rotation.y);
  tx.offset.set(-sOff.x / (m.size.x * 1.6 * f), sOff.z / (m.size.z * 1.6 * f));   // the picture moves, the cloth-hugging sheet stays
}
/* the eyes: a picture on the front of each eyeball (iris, pupil, a catchlight), drawn for each species */
function eyeTexture(L) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), m = 64;
  if (L.pupil === 'pin') {   // a chameleon's eye: a turret of skin with a small pupil
    g.fillStyle = L.base; g.fillRect(0, 0, 128, 128);
    for (let r = 62; r > 12; r -= 7) { g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke(); } g.setLineDash([]);
    for (let i = 0; i < 8; i++) { g.strokeStyle = L.dark; g.globalAlpha = .5; g.lineWidth = 4; g.beginPath(); g.moveTo(m + Math.cos(i * .785) * 20, m + Math.sin(i * .785) * 20); g.lineTo(m + Math.cos(i * .785) * 52, m + Math.sin(i * .785) * 52); g.stroke(); } g.globalAlpha = 1;
    g.fillStyle = '#d9b45a'; g.beginPath(); g.arc(m, m, 9, 0, 7); g.fill(); g.fillStyle = '#060504'; g.beginPath(); g.arc(m, m, 6.5, 0, 7); g.fill();
  } else {
    g.fillStyle = L.pupil === 'round' && L.eye !== '#1d1a14' ? '#3a2a20' : '#0b0908'; g.fillRect(0, 0, 128, 128);
    const iris = L.pupil === 'none' ? 0 : 50, grd = g.createRadialGradient(m, m, 6, m, m, iris || 1);
    if (iris) { grd.addColorStop(0, L.eye); grd.addColorStop(.75, L.eye); grd.addColorStop(1, '#151210'); g.fillStyle = grd; g.beginPath(); g.arc(m, m, iris, 0, 7); g.fill(); }
    g.fillStyle = '#060505';
    if (L.pupil === 'slit') { g.beginPath(); g.ellipse(m, m, 7, 34, 0, 0, 7); g.fill(); }
    else if (L.pupil === 'round') { g.beginPath(); g.arc(m, m, 20, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(m - 16, m - 18, 7, 5, -.5, 0, 7); g.fill();
  }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return t;
}

/* ---------------------------------------------------------------- models */
function loadModel(name) {
  if (cache[name]) return Promise.resolve(cache[name]);
  return new Promise((res, rej) => ctx.gltf.load('assets/models/pets/' + name + '.glb?v=' + MODEL_V, g => {
    const group = new T.Group(), sk = []; group.add(g.scene); group.userData.petGroup = true;
    g.scene.traverse(o => { if (o.isSkinnedMesh || o.isMesh) { sk.push(o); o.frustumCulled = false; } });
    const coatSrc = sk.find(o => !/eye/.test(o.material.name));
    const M = { coat: coatMaterial('coat'), eye: coatMaterial('eye') }; if (coatSrc.skeleton) M.coat.userData.P.uScale.value = new T.Vector3().setFromMatrixColumn(coatSrc.skeleton.boneInverses[0], 0).length();   // positions are stored squeezed into whole numbers: this undoes it
    sk.forEach(o => { o.material = /eye/.test(o.material.name) ? M.eye : M.coat; o.renderOrder = 16; });   // drawn after the dim layer: the pet stays bright while the picker dims the room
    const layers = /^(cat|dog|hamster)/.test(name) ? SHELLS() : 0;   // the hair: the same mesh again, a little further out each time, only the strands kept
    for (let i = 1; i <= layers; i++) { const o = coatSrc.clone(); o.material = coatMaterial('shell', M.coat.userData.P, i / layers); o.material.userData.uHi = M.coat.userData.uHi; o.frustumCulled = false; o.renderOrder = 16; o.userData.shell = true; coatSrc.parent.add(o); }
    g.scene.updateMatrixWorld(true); let ball = null;   // drawn only when in view: one round bound for every layer, with room for the hair and a lifted head
    g.scene.traverse(o => { if (!o.isSkinnedMesh) return; if (!o.userData.shell) { o.computeBoundingSphere(); o.boundingSphere.radius *= 1.3; if (o.material === M.coat) ball = o.boundingSphere; } o.frustumCulled = true; });
    g.scene.traverse(o => { if (o.isSkinnedMesh && ball) o.boundingSphere = ball; });
    const box = new T.Box3().setFromObject(g.scene), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
    // a soft contact shadow under it, and an invisible egg round it for pointing (cheaper and kinder than the skinned mesh)
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cg = cv.getContext('2d'), gr = cg.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(.55, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cg.fillStyle = gr; cg.fillRect(0, 0, 64, 64);
    const st = new T.CanvasTexture(cv), shadow = new T.Mesh(new T.PlaneGeometry(size.x * 1.6, size.z * 1.6, 30, 30).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, toneMapped: false }));
    st.center.set(.5, .5); shadow.frustumCulled = false; shadow.position.set(mid.x, 0, mid.z); group.add(shadow);   // settle() drapes it over the bed
    const pick = new T.Mesh(new T.SphereGeometry(.5, 12, 8), new T.MeshBasicMaterial()); pick.visible = false;
    pick.scale.set(size.x * 1.1, Math.max(size.y * 1.3, .08), size.z * 1.1); pick.position.copy(mid); group.add(pick);
    const mixer = new T.AnimationMixer(g.scene), acts = {};
    g.animations.forEach(c => { const a = mixer.clipAction(c); acts[c.name] = a; });
    if (acts.breathe) { acts.breathe.setLoop(T.LoopRepeat, Infinity).play(); }
    ['lift', 'eyes'].forEach(k => { if (acts[k]) { acts[k].setLoop(T.LoopOnce, 1); acts[k].clampWhenFinished = true; acts[k].play(); acts[k].paused = true; acts[k].time = 0; } });
    ['ear', 'tail', 'tongue', 'swivel', 'whisker'].forEach(k => { if (acts[k]) { acts[k].setLoop(T.LoopOnce, 1); acts[k].clampWhenFinished = false; } });
    let head = null; g.scene.traverse(o => { if (o.isBone && o.name === 'head') head = o; });
    const m = { name, group, mixer, acts, M, pick, head, headRest: head && head.quaternion.clone(), size, top: new T.Vector3(mid.x, box.max.y + .04, mid.z), mid, eyeTex: null, sk, shadow };
    cache[name] = m; res(m);
  }, null, rej));
}
function place(m) {
  // turn the pet about the vertical until its head (the head bone points from the skull to the nose) faces FACE; twice, since
  // turning about the middle of the curl also moves the head
  const g = m.group; if (m.head) m.head.quaternion.copy(m.headRest);
  g.position.set(BED[0], BED[1], BED[2]); g.rotation.y = 0; g.updateMatrixWorld(true);
  if (m.head) for (let i = 0; i < 3; i++) {
    const h = m.head.getWorldPosition(new T.Vector3()), d = new T.Vector3(0, 1, 0).applyQuaternion(m.head.getWorldQuaternion(new T.Quaternion()));
    const want = Math.atan2(FACE[0] - h.x, FACE[1] - h.z), have = Math.atan2(d.x, d.z);
    g.rotation.y += want - have; g.updateMatrixWorld(true);
  }
  g.rotation.y += TURN[m.name] || 0; g.updateMatrixWorld(true); m.turn = g.rotation.y;
  settle(m);
}
/* On the bed, never in it: the duvet's folds rise and fall under the pet, so at a fixed height parts of every animal sank
   up to 4 cm into it. Each vertex in the lowest 5 cm of the pet (as it lies, before any clip) is set against the top of the
   bed straight below it, and the pet is lifted just clear of the highest of them (3 mm, which also covers its breathing).
   The contact shadow is draped over the bed under it. The bed's triangles near the pet go in a 2 cm grid, once. */
let bedGrid = null;
function bedTris() {
  if (bedGrid) return bedGrid;
  const C = .02, cells = new Map(), A = new T.Vector3(), B = new T.Vector3(), D = new T.Vector3(); let n = 0;
  ctx.scene.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || !/bed|duvet|pillow|sheet|blanket|mattress/i.test(o.name || '')) return;
    const pa = o.geometry.attributes.position, ix = o.geometry.index; if (!pa) return; o.updateMatrixWorld(true);
    const nT = (ix ? ix.count : pa.count) / 3;
    for (let t = 0; t < nT; t++) {
      const i0 = ix ? ix.getX(3 * t) : 3 * t, i1 = ix ? ix.getX(3 * t + 1) : 3 * t + 1, i2 = ix ? ix.getX(3 * t + 2) : 3 * t + 2;
      A.fromBufferAttribute(pa, i0).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(pa, i1).applyMatrix4(o.matrixWorld); D.fromBufferAttribute(pa, i2).applyMatrix4(o.matrixWorld);
      const x0 = Math.min(A.x, B.x, D.x), x1 = Math.max(A.x, B.x, D.x), z0 = Math.min(A.z, B.z, D.z), z1 = Math.max(A.z, B.z, D.z);
      // near the pet and at the bed's top (not the pillows' tops or the headboard)
      if (x1 < BED[0] - .6 || x0 > BED[0] + .6 || z1 < BED[2] - .6 || z0 > BED[2] + .6 || Math.min(A.y, B.y, D.y) > BED[1] + .07) continue;
      const tri = [A.x, A.y, A.z, B.x, B.y, B.z, D.x, D.y, D.z]; n++;
      for (let gx = Math.floor(x0 / C); gx <= Math.floor(x1 / C); gx++) for (let gz = Math.floor(z0 / C); gz <= Math.floor(z1 / C); gz++) {
        const k = gx + ',' + gz; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(tri);
      }
    }
  });
  if (!n) return null;   // the bed isn't in the scene (yet): try again next time
  return (bedGrid = { C, cells });
}
function bedTop(G, x, z) {
  const l = G.cells.get(Math.floor(x / G.C) + ',' + Math.floor(z / G.C)); if (!l) return null; let best = null;
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of l) {
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    const y = l1 * ay + l2 * by + l3 * cy; if (best === null || y > best) best = y;
  }
  return best;
}
function settle(m) {
  const G = bedTris(), g = m.group; if (!G) return;
  g.updateMatrixWorld(true);
  const v = new T.Vector3(), P = []; let lo = Infinity;
  for (const o of m.sk) {
    if (!o.isSkinnedMesh) continue; const n = o.geometry.attributes.position.count;
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z); if (v.y < lo) lo = v.y; }
  }
  let lift = -Infinity; const hs = [];
  for (let i = 0; i < P.length; i += 3) {
    if (P[i + 1] > lo + .05) continue;
    const h = bedTop(G, P[i], P[i + 2]); if (h === null) continue;
    hs.push(h); if (h - P[i + 1] > lift) lift = h - P[i + 1];
  }
  if (!hs.length) return;
  g.position.y += lift + .003; g.updateMatrixWorld(true);
  hs.sort((a, b) => a - b); const sp = m.shadow.geometry.attributes.position, mid = hs[hs.length >> 1];   // the group only turns about y: its local y is world y less its height
  for (let i = 0; i < sp.count; i++) { v.fromBufferAttribute(sp, i).add(m.shadow.position); g.localToWorld(v); const h = Math.max(...[[0, 0], [.012, 0], [-.012, 0], [0, .012], [0, -.012]].map(([a, b]) => bedTop(G, v.x + a, v.z + b) ?? -9)); sp.setY(i, (h < -8 ? mid : h) + .003 - g.position.y); }
  sp.needsUpdate = true;
}
function paint(m) {
  const L = looks(pet);
  for (const mat of [m.M.coat, m.M.eye]) {
    const P = mat.userData.P;
    P.uBase.value.set(L.base); P.uDark.value.set(L.dark); P.uLight.value.set(L.light); P.uAccent.value.set(L.accent); P.uBellyC.value.set(L.belly || L.light); P.uNose.value.set(L.nose || L.dark);
    P.uCode.value = L.code; P.uVar.value = L.variant; P.uWhite.value = L.white ? 1 : 0; P.uLen.value = PATH_LEN[m.name] || .8;
    P.uGirth.value = pet.species === 'snake' ? .07 : pet.species === 'hamster' ? .12 : pet.species === 'chameleon' ? .15 : .22;
    P.uPale.value.set(L.pale); P.uInner.value.set(pet.species === 'hamster' ? '#c98f86' : pet.color === 'black' ? '#5a4644' : '#b98a84'); P.uInk.value.set('#0c0908');
    const young = /kitten|puppy/.test(m.name), long = pet.coat === 'long';
    P.uShade.value = pet.species === 'hamster' ? 1 : .75; P.uFlash.value = pet.species === 'hamster' && L.code === 0 ? 1 : 0; P.uFeet.value = pet.species === 'hamster' ? 1 : 0; P.uReptile.value = SPECIES[pet.species].eyelids ? 0 : 1;
    P.uFur.value = pet.species === 'hamster' ? .0055 : pet.species === 'cat' ? (young ? .0075 : .008) : long ? .016 : young ? .006 : .0045;
    P.uHair.value.set(pet.species === 'hamster' ? .0008 : .0014, pet.species === 'hamster' ? .006 : long ? .03 : .014);
    P.uSheen.value.set(pet.color === 'black' ? (pet.species === 'dog' ? '#3c4454' : '#3a3c42') : L.base).multiplyScalar(pet.color === 'black' ? .2 : .25);
  }
  if (m.eyeTex) m.eyeTex.dispose();
  m.eyeTex = eyeTexture({ ...L, base: L.base }); m.M.eye.map = m.eyeTex; m.M.eye.needsUpdate = true;
  const casque = m.group.getObjectByName('casque'); if (casque) casque.scale.setScalar(L.casque ? 1 : .35);   // the veiled chameleon's tall casque; the panther chameleons have a low crest
}
function show(m) {
  if (shown === m) { paint(m); return; }
  if (shown) ctx.scene.remove(shown.group);
  shown = m; place(m); paint(m); ctx.scene.add(m.group);
  U.meshes = [m.pick]; U.mats = [m.M.coat, m.M.eye]; U.center = m.mid.clone().applyMatrix4(m.group.matrixWorld); U.top = m.top.clone().applyMatrix4(m.group.matrixWorld);
  ctx.kick();
}
function apply(next) {
  const prev = pet; pet = next;
  const name = modelOf(pet);
  paintTag();
  if (ui) paintPicker();
  if (shown && shown.name === name) { paint(shown); ctx.kick(); return; }
  if (prev.species !== pet.species) sound();
  setLoading(true);
  const ticket = loading = loadModel(name).then(m => { if (loading !== ticket) return; loading = null; setLoading(false); if (modelOf(pet) === m.name) show(m); },
    () => { if (loading === ticket) loading = null; setLoading(false, true); });
}

/* ---------------------------------------------------------------- every frame (the room's hook): animation, waking, the tag */
function frame() {
  if (!shown) return false;
  const now = performance.now(), dt = Math.min(.1, (now - (lastNow || now)) / 1000); lastNow = now;
  const S = SPECIES[pet.species], awake = !!ui || wakeHover || !S.sleeps;
  const st = ctx.state();
  // only while it is on screen (and the page is not behind a drawer): the room draws on demand, so a still pet costs nothing
  const onScreen = st.visible && !st.dim && inView();
  if (!onScreen) return false;
  const calm = ctx.calm;
  // waking: lift the head (sleepers), open the eyes, blink now and then while awake
  const wantWake = S.sleeps ? (awake ? 1 : 0) : 0;
  wake += (wantWake - wake) * (calm ? 1 : 1 - Math.exp(-dt * 5));
  let wantOpen = S.eyelids ? (awake ? 1 : 0) : 1;
  if (S.eyelids && awake && !calm) { blinkT -= dt; if (blinkT < 0) blinkT = 2.5 + Math.random() * 3; if (blinkT < .14) wantOpen = 0; }
  open += (wantOpen - open) * (calm ? 1 : 1 - Math.exp(-dt * (wantOpen < open ? 22 : 9)));
  const A = shown.acts;
  if (A.lift) A.lift.time = wake * A.lift.getClip().duration;
  if (A.eyes) A.eyes.time = open * A.eyes.getClip().duration;
  if (A.breathe) A.breathe.weight = calm ? .45 : 1;
  // now and then: an ear twitch, the tail tip, a tongue flick, an eye swivel, whiskers (not with reduced motion)
  if (!calm) {
    nextIdle -= dt;
    if (nextIdle < 0) { const k = ['ear', 'tail', 'tongue', 'swivel', 'whisker'].filter(n => A[n]); if (k.length) { const a = A[k[Math.floor(Math.random() * k.length)]]; a.reset().play(); } nextIdle = 4 + Math.random() * 8; }
  }
  if (shown.head) shown.head.quaternion.copy(shown.headRest);   // the look below is added each frame, on top of the clips (or of the rest pose)
  shown.mixer.update(calm ? dt * .6 : dt);
  // awake in the picker: the head turns to look at you
  look += ((ui ? 1 : 0) - look) * (calm ? 1 : 1 - Math.exp(-dt * 4));
  if (look > .01 && shown.head) lookAtCamera(shown.head, look);
  if (ui) M0(shown);
  relight(shown);
  // about 30 frames a second is plenty for a sleeping pet: ask for the next frame a little later instead of every frame
  if (!timer) timer = setTimeout(() => { timer = 0; ctx.kick(); }, 33);
  return false;
}
const M0 = m => { m.M.coat.userData.uHi.value = m.M.eye.userData.uHi.value = 0; };   // no pointing glow while the picker is open
function inView() {
  const c = ctx.camera, p = U.center; if (!p) return false;
  const v = p.clone().project(c), d = c.position.distanceTo(p);
  return v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.3 && Math.abs(v.y) < 1.3 && d < 9;
}
function lookAtCamera(head, k) {
  const wp = head.getWorldPosition(new T.Vector3()), to = ctx.camera.position.clone().sub(wp);
  const fw = new T.Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new T.Quaternion()));   // a bone points along its +Y (towards the nose)
  const a1 = Math.atan2(fw.x, fw.z), a2 = Math.atan2(to.x, to.z); let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  d = Math.max(-.7, Math.min(.7, d)) * k;
  const pq = head.parent.getWorldQuaternion(new T.Quaternion()), qw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), d);
  head.quaternion.premultiply(pq.clone().invert().multiply(qw).multiply(pq));
}

/* ---------------------------------------------------------------- the name tag */
const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
const CSS = `
.pettag { position: fixed; left: 0; top: 0; z-index: 5; display: grid; justify-items: center; gap: 4px; visibility: hidden; opacity: 0; pointer-events: none; transition: opacity .25s ease, visibility 0s linear .25s; font-family: var(--sans, Inter, system-ui, sans-serif); }
.pettag.is-on { visibility: visible; opacity: 1; transition: opacity .25s ease; }
.pettag__box { transform: translate(-50%, -100%) scale(var(--k, 1)); transform-origin: 50% 100%; }   /* --k: by distance, .7 to .9 (placeTag), the same rule as the "Try me" labels */
.pettag__float { display: grid; justify-items: center; gap: 4px; animation: tryFloat 2.4s ease-in-out -1.2s infinite; }   /* the "Try me" labels' float (site.css), half a beat behind them */
.pettag:hover .pettag__float, .pettag:focus-within .pettag__float { animation-play-state: paused; }   /* still while you aim at it or type a name */
.pettag.is-on .pettag__chip, .pettag.is-on .pettag__hint { pointer-events: auto; }
/* drawn small (28 px and 26 px pills, in the "Try me" labels' cream, amber edge, radius and weight), but each target is 44 px on
   the screen at any scale (44 px / --k): the pencil's reaches up past its pill and the hint's down below it, so they never meet */
.pettag__chip { display: flex; align-items: center; gap: 1px; height: 28px; padding: 0 0 0 10px; border-radius: 999px; color: #14110e; background: #f7efe2; border: 1.5px solid #eeb26a; box-shadow: 0 8px 20px -10px rgba(0, 0, 0, .8), 0 0 0 3px rgba(20, 17, 14, .3); font: 700 .68rem/1 var(--sans, Inter, system-ui, sans-serif); white-space: nowrap; }
.pettag__txt b { font-weight: 800; }
.pettag__in { font: 700 .68rem/1 var(--sans, Inter, system-ui, sans-serif); color: #14110e; background: #fff; border: 1px solid #b98a52; border-radius: 7px; padding: 2px 6px; width: 12ch; height: 22px; }
.pettag__in:focus-visible { outline: 3px solid var(--focus, #2f6fd6); outline-offset: 1px; }
.pettag__pen { --t: calc(44px / var(--k, 1)); position: relative; align-self: flex-end; width: var(--t); height: var(--t); margin: 0 calc((28px - var(--t)) / 2); padding: calc(var(--t) - 28px) 0 0; box-sizing: border-box; flex: none; display: grid; place-items: center; border: 0; border-radius: 50%; background: none; color: #5b3d12; cursor: pointer; }
.pettag__pen::before { content: ""; position: absolute; left: 50%; bottom: 0; width: 28px; height: 28px; margin-left: -14px; border-radius: 50%; }
.pettag__pen svg { position: relative; width: 13px; height: 13px; }
.pettag__pen:hover::before { background: rgba(238, 178, 106, .35); }
.pettag__pen:focus-visible, .pettag__hint:focus-visible { outline: none; }
.pettag__pen:focus-visible::before, .pettag__hint:focus-visible span { outline: 3px solid var(--focus, #2f6fd6); outline-offset: 1px; }
.pettag__hint { height: calc(44px / var(--k, 1)); margin-bottom: calc(26px - 44px / var(--k, 1)); padding: 0; border: 0; background: none; display: flex; align-items: flex-start; cursor: pointer; }
.pettag__hint span { display: flex; align-items: center; box-sizing: border-box; height: 26px; padding: 0 10px; border-radius: 999px; color: #14110e; background: #f7efe2; border: 1.5px solid #eeb26a; box-shadow: 0 8px 20px -10px rgba(0, 0, 0, .8), 0 0 0 3px rgba(20, 17, 14, .3); font: 700 .64rem/1 var(--sans, Inter, system-ui, sans-serif); white-space: nowrap; }
.pettag__hint:hover span, .pettag.is-hot .pettag__hint span { background: #eeb26a; border-color: #fff4e2; }
.playing .pettag { opacity: 0 !important; visibility: hidden !important; }
@media (prefers-reduced-motion: reduce) { .pettag, .pettag.is-on { transition: none; } .pettag__float { animation: none; } }
.petui { position: fixed; inset: 0; z-index: 60; pointer-events: none; font-family: var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; }
.petui__panel { pointer-events: auto; position: absolute; right: max(16px, env(safe-area-inset-right, 0px)); top: 50%; transform: translateY(-50%); width: min(420px, calc(100vw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; overscroll-behavior: contain; padding: 20px; border-radius: 20px; background: rgba(24, 20, 17, .95); border: 1px solid rgba(255, 238, 214, .22); box-shadow: 0 30px 80px -30px rgba(0, 0, 0, .9); }
.petui h2 { margin: 0 0 4px; font-size: 1.25rem; font-weight: 800; letter-spacing: -.01em; }
.petui h3 { margin: 14px 0 8px; font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #e9c79a; }
.petui__sub { margin: 0; color: #ddd5c8; font-size: .9rem; min-height: 1.3em; }
.petui button { font: 600 .88rem/1.15 var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; background: rgba(48, 42, 36, .95); border: 1px solid rgba(255, 238, 214, .26); border-radius: 12px; padding: 10px 13px; min-height: 44px; cursor: pointer; }
.petui button:hover { background: rgba(70, 60, 50, .98); }
.petui button:focus-visible { outline: 2px solid #f6cf9a; outline-offset: 2px; }
.petui button[aria-selected="true"], .petui button[aria-checked="true"] { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.petui .is-main { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.petui__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.petui__tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.petui__tabs button { flex: 1 1 auto; padding: 10px 10px; font-size: .8rem; }
.playing-pets .layer__copy { opacity: 0 !important; visibility: hidden; transition: opacity .3s; }   /* the tour's card makes way for the pet */
.petui__sw { display: inline-flex; align-items: center; gap: 8px; }
.petui__sw i { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(255, 255, 255, .7); flex: none; }
.petui__foot { margin-top: 18px; justify-content: space-between; }
.petui__load { display: none; align-items: center; gap: 8px; margin-top: 10px; font-size: .86rem; color: #e9c79a; }
.petui__load.on { display: flex; }
.petui__load i { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(238, 178, 106, .3); border-top-color: #eeb26a; animation: petspin .8s linear infinite; }
@keyframes petspin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .petui__load i { animation-duration: 2.4s; } }
.petui__tabs button.is-loading::after { content: ''; display: inline-block; width: 10px; height: 10px; margin-left: 6px; vertical-align: -1px; border-radius: 50%; border: 2px solid rgba(29, 22, 16, .3); border-top-color: #1d1610; animation: petspin .8s linear infinite; }
@media (prefers-reduced-motion: reduce) { .petui__tabs button.is-loading::after { animation-duration: 2.4s; } }
.petui__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 700px), (max-height: 520px) and (orientation: landscape) and (pointer: coarse) {
  .petui__panel { left: 0; right: 0; top: auto; bottom: 0; transform: none; width: auto; max-height: min(52dvh, 460px); border-radius: 20px 20px 0 0; padding: 16px 16px calc(16px + env(safe-area-inset-bottom, 0px)); }
}`;
function el(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
function makeTag() {
  if (!document.getElementById('pets-css')) { const st = document.createElement('style'); st.id = 'pets-css'; st.textContent = CSS; document.head.appendChild(st); }
  tag = el(`<div class="pettag" role="group" aria-label="Your pet"><div class="pettag__box"><div class="pettag__float">
    <div class="pettag__chip"><span class="pettag__txt"><span data-sp></span><b data-name></b></span>
      <input class="pettag__in" type="text" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" aria-label="Your pet's name" hidden>
      <button type="button" class="pettag__pen" aria-label="Rename your pet">${PEN}</button></div>
    <button type="button" class="pettag__hint" data-hint><span></span></button></div></div></div>`);
  const plays = document.querySelector('.plays'); (plays && plays.parentNode ? plays.parentNode : document.body).insertBefore(tag, plays ? plays.nextSibling : null);
  const inp = tag.querySelector('input'), pen = tag.querySelector('.pettag__pen'), txt = tag.querySelector('.pettag__txt'), hint = tag.querySelector('[data-hint]');
  let editing = false, before = '';
  const begin = () => { editing = true; before = pet.name; inp.value = pet.name; inp.hidden = false; txt.querySelector('[data-name]').hidden = true; inp.focus(); inp.select(); };
  const end = save => { if (!editing) return; editing = false; const v = save ? cleanName(inp.value, before) : before; inp.hidden = true; txt.querySelector('[data-name]').hidden = false; pet = { ...pet, name: v }; paintTag(); if (ui) paintPicker(); };
  pen.addEventListener('click', e => { e.stopPropagation(); if (editing) end(true); else begin(); });
  inp.addEventListener('input', () => { const f = filterName(inp.value); if (f !== inp.value) { const p = inp.selectionStart; inp.value = f; try { inp.setSelectionRange(Math.min(p, f.length), Math.min(p, f.length)); } catch (x) {} } });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); end(true); pen.focus(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); pen.focus(); } e.stopPropagation(); });
  inp.addEventListener('blur', () => end(true));
  hint.addEventListener('click', e => { e.stopPropagation(); ctx.use(); });
  ['pointerenter', 'focus'].forEach(t => hint.addEventListener(t, () => { wakeHover = true; ctx.kick(); }));
  ['pointerleave', 'blur'].forEach(t => hint.addEventListener(t, () => { wakeHover = false; ctx.kick(); }));
  tag.editing = () => editing; tag.finish = () => end(true);
  paintTag();
}
function paintTag() {
  if (!tag) return;
  tag.querySelector('[data-sp]').textContent = tagText(pet);
  tag.querySelector('[data-name]').textContent = pet.name;   // text only, never HTML
  tag.querySelector('[data-hint] span').textContent = hintText(touchOnly());
  tag.querySelector('[data-hint]').setAttribute('aria-label', hintText(touchOnly()) + ' Now: ' + describe(pet) + ', named ' + pet.name);   // starts with the visible text (WCAG 2.5.3)
}
// after the room has placed its own chips: over the pet, never on top of another chip or dot (it moves up, or hides)
// where a fading card will end up (a stop's note fades in just as the picker closes): the end of its opacity transition, else now
const endOpacity = e => { const a = e.getAnimations ? e.getAnimations().find(a => a.transitionProperty === 'opacity' && a.playState === 'running') : null; if (a) { const k = a.effect.getKeyframes(); return +k[k.length - 1].opacity; } return +getComputedStyle(e).opacity; };
function placeTag() {
  if (!tag || !shown) return;
  const st = ctx.state(); if (!st.free && tag.editing()) tag.finish();   // left walk mode while typing a name: kept, as when you click away
  const editing = tag.editing();
  let on = editing || (st.settled && !st.dim && !st.playing && !st.focus && ctx.usable() && inView());
  let x = 0, y = 0, k = tag.k || .9;
  if (on) {
    const v = U.top.clone().project(ctx.camera); x = (v.x * .5 + .5) * st.VW; y = (1 - (v.y * .5 + .5)) * st.VH;   // 8 px closer to the pet than before (the hint's clear border keeps its pill 6 px above)
    const d = ctx.camera.position.distanceTo(U.top); k = ctx.scale(d);
    if (!editing && (v.z > 1 || d > 4.5 || !ctx.inSight(U.top) || x < 8 || x > st.VW - 8 || y < 120 || y > st.VH - 10)) on = false;
  }
  // near an edge (a phone): slide in rather than hide, also while you type a long name (it ran past a 360 px screen's edge)
  if (on && editing) { const we = (tag.firstChild.offsetWidth || 220) * k; x = Math.max(we / 2 + 10, Math.min(st.VW - we / 2 - 10, x)); }
  if (on && !editing) {
    const w = (tag.firstChild.offsetWidth || 180) * k, h = (tag.firstChild.offsetHeight || 58) * k + 6;   // as drawn, with the float's 6 px
    x = Math.max(w / 2 + 10, Math.min(st.VW - w / 2 - 10, x));   // near an edge (a phone): slide in rather than hide
    const others = [...document.querySelectorAll('#walkTip:not([hidden]), .playchip.is-on > span, .spot.is-on, .boardcard.is-on, .layer__copy, #dock > *, #steps, #chev, .hud:not([hidden]), .stick:not([hidden])')].filter(e => e.classList.contains('layer__copy') ? !st.free && endOpacity(e) > .2 : getComputedStyle(e).visibility !== 'hidden').map(e => e.getBoundingClientRect()).filter(r => r.width);
    const hitAt = (xx, yy) => others.find(o => o.right > xx - w / 2 - 6 && o.left < xx + w / 2 + 6 && o.bottom > yy - h - 6 && o.top < yy + 6);
    const fits = (xx, yy) => yy - h >= 70 && yy <= st.VH - 10 && xx - w / 2 >= 10 && xx + w / 2 <= st.VW - 10 && !hitAt(xx, yy);
    const x0 = x, y0 = y;
    // a side place it already has stays while it is clear and still above the pet, so the tag does not jump about as the view settles
    const L = tag.alt, keep = L && tag.on && L[0] - x0 < 200 && x0 - L[0] < 200 && L[1] <= y0 + 72 && fits(L[0], L[1]);
    if (keep) { x = L[0]; y = L[1]; }
    else for (let pass = 0; pass < 4; pass++) { const hit = hitAt(x, y); if (!hit) break; y = hit.top - 8; }
    if (!keep && !fits(x, y)) {
      // no clear place straight above (a phone at the bed stop: the stop's note card and a dot sit where the tag would go):
      // the nearest clear place above the pet, a little to either side, else hide
      let t = null;
      for (let dy = 0; !t && dy <= y0 - 70 - h; dy += 6) for (let k = 0; k <= 32; k++) { const cx = x0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 12; if (fits(cx, y0 - dy)) { t = [cx, y0 - dy]; break; } }
      for (let dy = 6; !t && dy <= 72; dy += 6) if (fits(x0, y0 + dy)) t = [x0, y0 + dy];   // or a little lower, just above the pet: on a phone the first-walk note lies where the tag would float
      if (t) { x = t[0]; y = t[1]; } else on = false;
      tag.alt = t;
    } else if (!keep) tag.alt = null;
  }
  let held = tag.on && (tag.matches(':hover') || tag.contains(document.activeElement));   // the tour's view drifts with the mouse: hold the tag still while you are on it
  if (held) { const r = tag.firstChild.getBoundingClientRect(); if (r.left < 4 || r.right > st.VW - 4) held = false; }   // ... unless it is past the screen's edge (a longer name)
  if (on && tag.k !== k && (!held || !tag.k)) { tag.k = k; tag.style.setProperty('--k', k); }
  if (on && !held) { const tf = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; if (tag.tf !== tf) { tag.tf = tf; tag.style.transform = tf; } }
  if (tag.on !== on) { tag.on = on; tag.classList.toggle('is-on', on); tag.querySelectorAll('button').forEach(b => { b.tabIndex = on ? 0 : -1; }); if (!on && tag.contains(document.activeElement) && !editing) document.activeElement.blur(); }
  tag.classList.toggle('is-hot', !!st.hot);
}

/* ---------------------------------------------------------------- the picker */
function makePicker() {
  ui = el(`<div class="petui playui" role="dialog" aria-modal="true" aria-labelledby="petH">
    <div class="petui__panel">
      <h2 id="petH">Change pets</h2><p class="petui__sub" data-desc aria-live="polite"></p>
      <div class="petui__tabs" role="tablist" aria-label="Animal" data-tabs></div>
      <div data-opts></div>
      <div class="petui__load" data-load role="status"><i aria-hidden="true"></i><span></span></div>
      <div class="petui__row petui__foot"><button type="button" data-a="osiris">Back to Osiris</button><button type="button" class="is-main" data-a="done">Done</button></div>
    </div></div>`);
  document.body.appendChild(ui);
  ui.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return;
    const a = b.getAttribute('data-a');
    if (a === 'done') return close();
    if (a === 'osiris') return apply({ ...OSIRIS });
    if (b.dataset.tab) return apply(switchSpecies(pet, b.dataset.tab));
    if (b.dataset.k) { if (b.getAttribute('aria-checked') !== 'true' && ctx.sfx) ctx.sfx.tick(); return apply({ ...pet, [b.dataset.k]: b.dataset.v }); }   // a quiet tick for a new choice (sound on only)
  });
  ui.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    const grp = e.target.closest('[role="tablist"], [role="radiogroup"]'); if (!grp) return;
    const items = [...grp.querySelectorAll('button')], i = items.indexOf(e.target), j = arrowMove(e.key, i, items.length);
    if (j < 0) return; e.preventDefault(); items[j].focus(); items[j].click();
  });
  paintPicker();
}
function group(label, k, opts, cur, swatch) {
  const id = 'pg-' + k;
  return `<h3 id="${id}">${label}</h3><div class="petui__row" role="radiogroup" aria-labelledby="${id}">` + opts.map(([v, name, col]) =>
    `<button type="button" role="radio" aria-checked="${v === cur}" tabindex="${v === cur ? 0 : -1}" data-k="${k}" data-v="${v}">${swatch ? `<span class="petui__sw"><i style="background:${col}" aria-hidden="true"></i>${name}</span>` : name}</button>`).join('') + '</div>';
}
function paintPicker() {
  if (!ui) return;
  const S = SPECIES[pet.species], keep = document.activeElement && ui.contains(document.activeElement) ? (document.activeElement.dataset.tab ? '[data-tab="' + document.activeElement.dataset.tab + '"]' : document.activeElement.dataset.k ? '[data-k="' + document.activeElement.dataset.k + '"][aria-checked="true"]' : null) : null;
  ui.querySelector('[data-tabs]').innerHTML = ORDER.map(k => `<button type="button" role="tab" aria-selected="${k === pet.species}" tabindex="${k === pet.species ? 0 : -1}" data-tab="${k}">${SPECIES[k].label}</button>`).join('');
  let h = '';
  if (S.ages) h += group('Age', 'age', S.ages, pet.age);
  if (S.coats) h += group('Coat', 'coat', S.coats, pet.coat);
  h += group('Colour', 'color', S.colors.map(c => [c.id, c.name, c.base]), pet.color, true);
  if (!S.fixedPattern) h += group(S.patternLabel || 'Pattern', 'pattern', S.patterns, pet.pattern);
  ui.querySelector('[data-opts]').innerHTML = h;
  ui.querySelector('[data-desc]').textContent = describe(pet) + ', named ' + pet.name;
  ui.querySelector('[data-a="osiris"]').disabled = false;
  if (keep) { const f = ui.querySelector(keep); if (f) f.focus({ preventScroll: true }); }
}
function setLoading(on, failed) {
  if (!ui) return; const l = ui.querySelector('[data-load]');
  l.classList.toggle('on', !!on || !!failed); l.querySelector('span').textContent = failed ? 'That pet could not be loaded. Try again.' : on ? 'Bringing the ' + SPECIES[pet.species].word + '…' : '';
  // the chosen animal's tab shows it is on its way (each animal's model loads only when it is first picked)
  ui.querySelectorAll('[role="tab"]').forEach(t => { const b = !!on && t.getAttribute('aria-selected') === 'true'; t.classList.toggle('is-loading', b); if (b) t.setAttribute('aria-busy', 'true'); else t.removeAttribute('aria-busy'); });
}
function viewFor() {   // the camera stands at the foot of the bed, looking at the pet; a phone's view looks a little below it so the pet sits above the sheet
  const narrow = innerWidth <= 700, P = U.center, e = [P.x - 1.15, P.y + .75, P.z + .55];
  if (narrow) { e[0] -= .5; e[1] += .3; e[2] += .3; }
  const t = [P.x, P.y - (narrow ? .32 : 0), P.z - (innerWidth > 900 ? .25 : 0)];
  return { e, t };
}
function escKey(e) { if (e.key === 'Escape' && ui && !(e.target && e.target.classList && e.target.classList.contains('pettag__in'))) { e.preventDefault(); e.stopPropagation(); close(); } }
function openPicker(c) {
  document.addEventListener('keydown', escKey, true);
  pctx = c; openedWith = pet.species; if (!ui) makePicker(); else { ui.hidden = false; paintPicker(); }
  if (pet.species === 'cat' && ctx.sfx) ctx.sfx.purr();   // clicking the cat: a short, gentle purr (only if the site's sound is on)
  c.view(viewFor()); c.dim(.45);
  setTimeout(() => { const t = ui && ui.querySelector('[role="tab"][aria-selected="true"]'); if (t) t.focus({ preventScroll: true }); }, 30);
  ctx.kick();
}
function close() {
  if (!ui || ui.hidden) return;
  ui.hidden = true; const c = pctx; pctx = null; document.removeEventListener('keydown', escKey, true);
  if (pet.species !== openedWith) document.dispatchEvent(new CustomEvent('room:pet', { detail: { species: pet.species } }));   // analytics: the species only, never the name
  ui.remove(); ui = null;
  if (c) { c.dim(0); c.view(null); c.exit(); }
  ctx.kick();
}

/* ---------------------------------------------------------------- a sound when a new animal arrives (only if the site's sound is on) */
function sound() {
  const kind = SPECIES[pet.species].sound; if (!kind || !ctx.sound()) return;
  let ac; try { ac = ctx.audio(); } catch (e) { return; } if (!ac) return;
  const out = ctx.out(), t = ac.currentTime + .02, g = ac.createGain(); g.connect(out); g.gain.setValueAtTime(0, t);
  if (kind === 'squeak') { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(2300, t); o.frequency.exponentialRampToValueAtTime(3400, t + .09); o.connect(g); g.gain.linearRampToValueAtTime(.08, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + .14); o.start(t); o.stop(t + .16); return; }
  const len = kind === 'purr' ? 1.4 : .9, buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const s = i / ac.sampleRate; d[i] = (Math.random() * 2 - 1) * (kind === 'purr' ? (.55 + .45 * Math.sin(s * 2 * Math.PI * 26)) : 1); }
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(); src.buffer = buf; f.type = 'lowpass'; f.frequency.value = kind === 'purr' ? 380 : 900;
  src.connect(f); f.connect(g); g.gain.linearRampToValueAtTime(kind === 'purr' ? .12 : .05, t + .15); g.gain.linearRampToValueAtTime(0, t + len); src.start(t); src.stop(t + len);
}

/* ---------------------------------------------------------------- the room's side */
function init(c) {
  ctx = c; T = c.T;
  U = c.register({ key: 'pet', kind: 'pets', meshes: [], mats: [], range: 7.5, onHover: h => { wakeHover = h; c.kick(); } });
  makeTag();
  c.hook(frame); c.onPlace(placeTag);
  loadModel(modelOf(pet)).then(m => { if (!shown) show(m); }, e => { if (window.console) console.warn('Mayne\'s Room: pet', e && e.message); });
}
window.__mrPlay = window.__mrPlay || {};
window.__mrPlay.pets = { init, open: openPicker, close, state: () => ({ pet: { ...pet }, model: shown && shown.name, loading: !!loading, wake, open, picker: !!ui, tag: !!(tag && tag.on), anims: shown ? Object.keys(shown.acts).filter(k => shown.acts[k].isRunning()) : [] }), set: p => apply({ ...pet, ...p }),
  debugPos: () => { if (!shown) return null; const v = shown.group.localToWorld(shown.mid.clone()); return [v.x, v.y, v.z]; },   // for the checks: where the pet is, and hide / show it
  debugVisible: v => { if (shown) { shown.group.visible = !!v; ctx.kick && ctx.kick(); } },
  at: (x, y, z) => { BED[0] = x; BED[1] = y; BED[2] = z; bedGrid = null; if (shown) { const m = shown; shown = null; ctx.scene.remove(m.group); show(m); } return shown && shown.turn; } };   // for the checks: try another spot on the bed
