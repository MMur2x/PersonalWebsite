// play/sneakers.js -> assets/js/play-sneakers.js: the pair of sneakers on the rug, an invitation to walk. Loaded after the room's
// first view (room/sneakers.js), like the pet. On the landing page, three seconds after it has settled, they take four small
// steps into the room and leave soft footprints that fade; once more a little later; then they rest for the visit. With reduced
// motion they only stand there. Pressing them on the landing page starts the walk. While you walk they are just a pair of shoes:
// nothing to click and nothing to bump into.
// The model is one right shoe (tools/room-build/sneakers/sneakers_run.py), mirrored for the left. Its vertices carry its colour
// and how open each point is to the light; the light itself comes from the room (lightAt), as for the pet: no three.js lights.
export const STRIDE = .15, STEPS = 4, BOUTS = 2, WAIT = 3, AGAIN = 8, STEP_S = .5, GAP_S = .1, PRINT_S = 5;
const RUG = .0145, APART = .066, TILT = .1;   // the rug's top; half the distance between the two; how far each turns out
const MODEL_V = '1';
export const WAY = STRIDE * (STEPS - 1) * BOUTS;   // how far they get in all
/* where they may walk: on the rug, clear of the chair and the bed */
export const free = (x, z) => x > 1.6 && x < 4.4 && z > 1.95 && z < 3.78 && !(x < 2.2 && z < 2.4) && !(x > 3.2 && z < 3.15);
/* every place and heading worth trying: into the room from the doorway (at 5, 5.3), straight on or a little to either side */
export function places() {
  const out = []; for (let x = 1.7; x <= 4.3; x += .1) for (let z = 2; z <= 3.75; z += .1) { const a0 = Math.atan2(x - 5, z - 5.3); for (const t of [0, .35, -.35, .7, -.7, 1, -1]) { const h = [Math.sin(a0 + t), Math.cos(a0 + t)]; if ([0, .33, .67, 1].every(k => free(x + h[0] * WAY * k, z + h[1] * WAY * k))) out.push({ x, z, h, t }); } }
  return out;
}
let START = [3, 2.9], HEAD = [-.576, -.817];   // where they stand and the way they point, until choose() has looked at the page

/* the steps of one bout, as where each foot is (along the way, in metres) after each step: right, left, right, left. The first and
   the last are half steps, so the pair starts and ends side by side. Pure, tested in test/sneakers.test.mjs */
export function plan(bout, stride = STRIDE) {
  const from = bout * stride * (STEPS - 1), at = [from, from], out = [];
  for (let i = 0; i < STEPS; i++) { const f = i % 2, to = i === STEPS - 1 ? at[1 - f] : Math.max(at[0], at[1]) + stride; out.push({ foot: f, from: at[f], to }); at[f] = to; }
  return out;
}
/* one foot at time t (0..1) of its step: how far it has come (0..1), its height and its pitch (heel up first, then toe up) */
export function gait(t) {
  t = Math.max(0, Math.min(1, t)); const e = t < .12 ? 0 : (t - .12) / .78, s = e >= 1 ? 1 : e * e * (3 - 2 * e);
  const pitch = t < .45 ? -.42 * Math.sin(Math.PI * t / .45) : t < .96 ? .2 * Math.sin(Math.PI * (t - .45) / .51) : 0;
  return { s, pitch, lift: .032 * Math.sin(Math.PI * Math.min(1, t / .96)) };
}
export const levels = { night: .145, lamps: .18, day: 1 };   // how bright they are lit, set with measure/light-match.mjs so they keep pace with the rug all day

let ctx, T, pair = null, U = null, btn = null, clock = 0, bout = 0, step = -1, stepT = 0, still = true, hover = 0, hoverTo = 0;
const prints = [], foot = [0, 0]; let placed = '', most = BOUTS, stride = STRIDE, MOON, WHITE;

function material() {
  U = { uKey: { value: new T.Vector3(0, 1, 0) }, uKeyC: { value: new T.Color(1, 1, 1) }, uUp: { value: new T.Color(.4, .4, .4) }, uDown: { value: new T.Color(.2, .2, .2) }, uBright: { value: 1 }, uHi: { value: 0 } };
  const m = new T.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vNw;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vNw = mat3(modelMatrix) * normal;');
    sh.fragmentShader = 'varying vec3 vNw; uniform vec3 uKey, uKeyC, uUp, uDown; uniform float uBright, uHi;\n' + sh.fragmentShader.replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', `
      vec3 N = normalize(vNw); float ao = vColor.a, d = dot(N, uKey), key = max(0., (d + .18) / 1.18);
      vec3 light = uKeyC * key * key * (.35 + .65 * ao) * 1.5 + mix(uDown, uUp, N.y * .5 + .5) * ao * 1.25;
      vec3 outgoingLight = reflectedLight.indirectDiffuse * light * uBright + vec3(1., .8, .55) * uHi * .05;`);
  };
  return m;
}
/* soft pictures: the shadow under a shoe and the print it leaves, both the shape of a sole */
function soleTexture(blur, print) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 160, 256); g.fillStyle = '#fff'; g.filter = 'blur(' + blur + 'px)';
  const X = x => 80 + x * 420, Y = y => 128 - y * 420, oval = (x, y, rx, ry, a) => { g.beginPath(); g.ellipse(X(x), Y(y), rx * 420, ry * 420, a || 0, 0, 7); g.fill(); };
  oval(.002, .075, .044, .07, .05); oval(0, -.092, .034, .048); if (!print) oval(.001, 0, .035, .09); else { g.globalAlpha = .55; oval(.008, -.01, .019, .06); }
  if (!print) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = .55; g.filter = 'blur(20px)'; oval(.001, .075, .055, .085); oval(0, -.08, .05, .075); }   // dark where it touches, fading out a hand's breadth away
  return new T.CanvasTexture(c);
}
function sheet(tex) { const m = new T.Mesh(new T.PlaneGeometry(160 / 420, 256 / 420), new T.MeshBasicMaterial({ color: 0, alphaMap: tex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.x = -Math.PI / 2; return m; }

function init(c) {
  ctx = c; T = c.T; MOON = new T.Color(.82, .97, 1.17); WHITE = new T.Color(1, 1, 1);
  ctx.gltf.load('assets/models/sneaker.glb?v=' + MODEL_V, g => build(g.scene), undefined, () => { if (window.console) console.warn('Mayne\'s Room: the sneakers did not load'); });
}
function build(src) {
  let mesh = null; src.traverse(o => { if (o.isMesh) mesh = o; }); if (!mesh) return;
  pair = new T.Group(); pair.name = 'sneakers'; const mat = material(), shade = soleTexture(7), print = soleTexture(4, true); src.updateMatrixWorld(true);
  pair.feet = [1, -1].map(side => {   // the right one, then the left: the same shoe in a mirror
    const turn = new T.Group(), flip = new T.Group(), m = new T.Mesh(mesh.geometry, mat), sh = sheet(shade); m.applyMatrix4(mesh.matrixWorld); flip.scale.x = side; flip.add(m); turn.add(flip); turn.rotation.order = 'YXZ'; pair.add(turn);
    const flat = new T.Group(); sh.scale.x = side * 1.12; sh.scale.y = 1.06; flat.add(sh); pair.add(flat); return { side, turn, flat, sh };
  });
  choose();
  for (let i = 0; i < 6; i++) { const q = new T.Group(), s = sheet(print); q.add(s); q.visible = false; pair.add(q); prints.push({ q, s, age: 9 }); }
  place(0, 0, null); place(1, 0, null); ctx.scene.add(pair);
  btn = document.createElement('button'); btn.type = 'button'; btn.className = 'shoebtn'; btn.tabIndex = -1; btn.setAttribute('aria-hidden', 'true');   // the same as the Walk around button, which is the one for the keyboard and screen readers
  btn.addEventListener('click', () => ctx.walk()); btn.addEventListener('pointerenter', () => { hoverTo = 1; ctx.kick(); }); btn.addEventListener('pointerleave', () => { hoverTo = 0; ctx.kick(); }); document.body.appendChild(btn);
  ctx.hook(frame); ctx.onPlace(placeButton);
}
/* the spot: the landing page's words, notes and buttons lie over a different part of the floor at every screen size, so it tries
   every place on the rug and keeps the one where the pair is least covered (and in sight, and not too far) at all three places it
   rests: before, between and after its two walks. Where there is only room for one walk, it takes one */
function choose() {
  const st = ctx.state(), c = ctx.camera, R = ctx.covers(), p = new T.Vector3(), f = st.VH / (2 * Math.tan(c.fov * Math.PI / 360)); let best = null;
  for (const P of places()) for (const q of [1, .6]) {   // q: full steps, or short ones where the floor in sight is small
    let cost = Math.abs(P.t) * .25 + (q < 1 ? .5 : 0);
    for (const k of [0, .5, 1]) {
      if (k === 1 && (!best || cost + 1.2 < best.cost)) best = { cost: cost + 1.2, P, q, n: 1 };
      const x = P.x + P.h[0] * WAY * q * k, z = P.z + P.h[1] * WAY * q * k; p.set(x, .05, z); const d = p.distanceTo(c.position); if (!ctx.inSight(p)) { cost += 3; continue; }
      p.project(c); if (p.z > 1) { cost += 9; continue; } const sx = (p.x * .5 + .5) * st.VW, sy = (.5 - p.y * .5) * st.VH, w = .15 * f / d, h = .16 * f / d, W = 2;
      cost += W * Math.max(0, (sx + w + 8 - st.VW) / w, (8 - sx + w) / w, (sy + h + 6 - st.VH) / h) * 2 + d * .12;
      for (const r of R) { const ox = Math.min(sx + w, r.right + 6) - Math.max(sx - w, r.left - 6), oy = Math.min(sy + h, r.bottom + 6) - Math.max(sy - h, r.top - 6); if (ox > 0 && oy > 0) cost += W * (.3 + ox * oy / (4 * w * h)); }
    }
    if (!best || cost < best.cost) best = { cost, P, q, n: BOUTS };
  }
  if (best) { START = [best.P.x, best.P.z]; HEAD = best.P.h; most = best.n; stride = STRIDE * best.q; }
}
/* puts a foot at `along` metres down the way; G: the gait (null: standing) */
function place(f, along, G) {
  const F = pair.feet[f], x = START[0] + HEAD[0] * along - HEAD[1] * APART * F.side, z = START[1] + HEAD[1] * along + HEAD[0] * APART * F.side, p = G ? G.pitch : 0, h = G ? G.lift : 0;
  F.turn.position.set(x, RUG + h + Math.abs(Math.sin(p)) * .135, z); F.turn.rotation.x = p; F.turn.rotation.y = F.flat.rotation.y = Math.atan2(-HEAD[0], -HEAD[1]) - F.side * TILT; F.flat.position.set(x, RUG + .002, z); F.h = h + Math.abs(p) * .05; F.x = x; F.z = z;
}
function leavePrint(f) {
  const P = prints.reduce((a, b) => b.age > a.age ? b : a), F = pair.feet[f]; P.age = 0; P.q.visible = true; P.q.position.set(F.x, RUG + .0025, F.z); P.q.rotation.y = F.turn.rotation.y; P.s.scale.x = F.side;
}
/* finds the spot for the page as it is now, if anything on it has changed since the last time */
let laid = '';
function settle(size) {
  const key = size + ctx.covers().map(r => [r.left, r.top, r.right].map(v => Math.round(v / 12))).join(); placed = size; if (key === laid) return;
  laid = key; choose(); place(0, 0, null); place(1, 0, null);
}
function frame(dt) {
  const st = ctx.state(), now = performance.now(), gone = Math.min(.25, (now - (last || now)) / 1000); last = now; dt = Math.min(dt, .05); let busy = false, fading = false; const size = st.VW + 'x' + st.VH;
  if (!bout && st.landing && st.settled && size !== placed) settle(size);   // the page is laid out now, or has a new size
  if (step >= 0) {   // a bout under way: it always ends with the two side by side
    busy = true; const S = plan(bout - 1, stride)[step]; const was = stepT; stepT += dt / STEP_S; if (was === 0 || (was < .12 && stepT >= .12)) { if (stepT >= .12 && was < .12) leavePrint(S.foot); }
    const G = gait(stepT); foot[S.foot] = S.from + (S.to - S.from) * G.s; place(S.foot, foot[S.foot], stepT < 1 ? G : null);
    if (stepT >= 1 + GAP_S / STEP_S) { stepT = 0; if (++step >= STEPS) { step = -1; clock = 0; } }
  } else if (st.landing && st.settled && !ctx.calm && bout < most && !document.hidden) {
    clock += dt; if (clock > (bout ? AGAIN : WAIT)) { if (!bout) settle(size); bout++; step = 0; stepT = 0; busy = true; } else wake((bout ? AGAIN : WAIT) - clock);
  }
  for (const P of prints) if (P.q.visible) { P.age += gone; const a = 1 - P.age / PRINT_S; P.s.material.opacity = .3 * Math.max(0, a) * Math.min(1, a * 1.6); if (a <= 0) P.q.visible = false; else fading = true; }
  if (fading && !busy) again(90);   // a print fades so slowly that eleven pictures a second are plenty: the whole room is redrawn for each
  if (Math.abs(hover - hoverTo) > .01) { hover += (hoverTo - hover) * Math.min(1, dt * 12); busy = true; } else hover = hoverTo;
  light(); return busy;
}
/* nothing moves while they wait: one frame is asked for when it is time, not sixty a second */
let timer = 0, due = 0, last = 0, soon = 0;
function again(ms) { if (!soon) soon = setTimeout(() => { soon = 0; ctx.kick(); }, ms); }
function wake(s) { const t = performance.now() + s * 1000; if (timer && Math.abs(t - due) < 400) return; clearTimeout(timer); due = t; timer = setTimeout(() => { timer = 0; clock = 99; ctx.kick(); }, s * 1000); }
function light() {
  const F = pair.feet, x = (F[0].x + F[1].x) / 2, z = (F[0].z + F[1].z) / 2, L = ctx.lightAt(pair.at = (pair.at || new T.Vector3()).set(x, .08, z)), N = ctx.now();
  const d = N.day; U.uBright.value = ((levels.night + levels.lamps * N.lamps) * (1 - d) + levels.day * d) * N.room * L.boost;
  const tint = (pair.tint || (pair.tint = new T.Color())).copy(MOON).lerp(WHITE, Math.max(d, Math.min(1, N.lamps))).multiply(N.tint);   // lamps off at night: the moon's blue; golden hour: the day's gold
  U.uKey.value.copy(L.dir); U.uKeyC.value.copy(L.color).multiply(tint); U.uUp.value.copy(L.up).multiply(tint); U.uDown.value.copy(L.down).multiply(tint); U.uHi.value = hover * .9;
  for (const P of prints) if (P.q.visible) P.s.material.color.setRGB(.13, .17, .29).multiplyScalar(U.uBright.value);   // the pressed pile catches a little more light than the rug around it: a dark print would not show on a dark rug
  const l = Math.hypot(L.dir.x, L.dir.z) || 1, lean = .025 + .03 * L.sun;
  for (const f of F) { const k = Math.max(0, 1 - f.h / .12); f.sh.material.opacity = (.8 + .1 * L.sun) * (.35 + .65 * k); f.flat.position.x = f.x - L.dir.x / l * lean * (1 + f.h * 12); f.flat.position.z = f.z - L.dir.z / l * lean * (1 + f.h * 12); }
}
/* the invisible button over them, on the landing page only */
let on = false, v = null;
function placeButton() {
  const st = ctx.state(), show = st.landing && st.settled && !st.dim;
  if (show) {
    const F = pair.feet, c = ctx.camera; v = v || new T.Vector3(); v.set((F[0].x + F[1].x) / 2, .06, (F[0].z + F[1].z) / 2); const d = v.distanceTo(c.position); v.project(c);
    const s = Math.max(48, .32 / d * st.VH / (2 * Math.tan(c.fov * Math.PI / 360))); btn.style.transform = `translate(${((v.x * .5 + .5) * st.VW - s / 2).toFixed(1)}px,${((.5 - v.y * .5) * st.VH - s / 2).toFixed(1)}px)`; btn.style.width = btn.style.height = s.toFixed(1) + 'px';
  }
  if (show !== on) { on = show; btn.classList.toggle('is-on', on); if (!on) hoverTo = 0; }
}
if (typeof window !== 'undefined') {
  window.__mrPlay = window.__mrPlay || {};
  window.__mrPlay.sneakers = { init, levels, state: () => ({ ready: !!pair, bout, step, along: foot.slice(), resting: step < 0, prints: prints.filter(p => p.q.visible).length, button: on, at: pair && pair.feet.map(f => [f.x, f.z]), head: HEAD, most, walked: bout >= most && step < 0 }), choose };
}
