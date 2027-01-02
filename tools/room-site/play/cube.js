/* The Rubik's cube on the desk, playable. Loaded the first time you click the cube (assets/js/play-cube.js).
   The room hands over a context (ctx): the three.js classes it needs, the scene and camera, the baked cube's node and a
   few hooks (dim the room, run every frame, leave). The cube itself is built here: 26 rounded black cubies with inset
   stickers, lit by a warm matcap (it has no baked light). The logic is cube-core.js. Its state lasts for the visit. */
import { solved, apply, isSolved, scramble, parse, inverse, Queue, DESK_SCRAMBLE, applyAll, COLORS } from './cube-core.js';

/* ---------------------------------------------------------------- how fast the cube turns (seconds per quarter turn). Tune here.
   single: one move (a key, a button, Undo, a whole-cube turn); a drag that you let go settles at the same pace.
   queuedMin: keys pressed in a row speed up a little (single / (1 + queuedStep x moves waiting)), never below this.
   scramble: each move of a scramble. calm: everything when reduced motion is on (scrambles are then instant).
   half: a half turn (U2, x2) takes this many quarter turns' time (1.5, not 2, so it doesn't drag).
   The panel's "Turn speed" sets single (SPEEDS: Slow is the default) and keeps queuedMin in the same proportion. */
export const TURN = { single: .85, queuedStep: .18, queuedMin: .55, scramble: .15, calm: .06, half: 1.5 };
export const SPEEDS = { slow: .85, normal: .6, fast: .4 };
const MIN_RATIO = .55 / .85;   // queuedMin / single at Slow
export function setSpeed(k) { if (!SPEEDS[k]) k = 'slow'; TURN.single = SPEEDS[k]; TURN.queuedMin = Math.round(SPEEDS[k] * MIN_RATIO * 1000) / 1000; return k; }
export function speedOf() { for (const k in SPEEDS) if (SPEEDS[k] === TURN.single) return k; return 'slow'; }
export function moveDur(move, waiting, calm) { const d = queuedDur(waiting, calm); return !calm && /2$/.test(move || '') ? d * TURN.half : d; }   // a half turn: 1.5x a quarter
export function queuedDur(waiting, calm) { return calm ? TURN.calm : Math.max(TURN.queuedMin, TURN.single / (1 + TURN.queuedStep * Math.max(0, waiting))); }
export function scrambleDur(calm) { return calm ? 0 : TURN.scramble; }
export function settleDur(fraction, calm) { return calm ? TURN.calm : Math.max(TURN.queuedMin, TURN.single * Math.min(1, Math.max(0, fraction))); }   // a drag let go: the rest of the turn, at the same pace
export function easeTurn(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }   // ease-in-out: a gentle start and a gentle settle, no snap

const PITCH = .019, HALF = .0093, ROUND = .0017, ST = .0073, ST_R = .0021;   // 5.7 cm cube: cubie spacing, half size, edge rounding, sticker half size and corner
let S = null;          // everything that lasts for the visit
let ctx = null, T = null, ui = null, active = false;

function matcap(T, base, warm) {   // a small lit-sphere picture: warm key light from the desk lamp (upper left), soft fill, a highlight
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
  const L = [-.55, .62, .56], H = [-.3, .35, .89], ln = Math.hypot(...L), hn = Math.hypot(...H);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const nx = (x + .5) / n * 2 - 1, ny = 1 - (y + .5) / n * 2, r2 = nx * nx + ny * ny, i = (y * n + x) * 4;
    const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));
    const dif = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ln), sp = Math.pow(Math.max(0, (nx * H[0] + ny * H[1] + nz * H[2]) / hn), base > .5 ? 40 : 60);
    const rim = Math.pow(1 - nz, 3) * .25;
    for (let k = 0; k < 3; k++) {
      const v = base * (.32 + .78 * dif * warm[k]) + sp * (base > .5 ? .35 : .9) * warm[k] + rim * warm[k] * .6;
      im.data[i + k] = Math.max(0, Math.min(255, Math.round(255 * Math.pow(v, 1 / 2.2))));
    }
    im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

function roundedBox(T, h, r, seg) {   // a cube of half size h with rounded edges and corners: a subdivided box pushed onto rounded corners
  const pos = [], nor = [], idx = [], inner = h - r;
  const faces = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
  for (const [a, b, c, sgn] of faces) {
    const base = pos.length / 3;
    for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
      const v = [0, 0, 0]; v[c] = sgn * h; v[a] = (i / seg * 2 - 1) * h * sgn; v[b] = (j / seg * 2 - 1) * h;
      const q = v.map(x => Math.max(-inner, Math.min(inner, x))), d = [v[0] - q[0], v[1] - q[1], v[2] - q[2]], l = Math.hypot(...d) || 1;
      const nn = d.map(x => x / l); pos.push(q[0] + nn[0] * r, q[1] + nn[1] * r, q[2] + nn[2] * r); nor.push(...nn);
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const p = base + j * (seg + 1) + i; idx.push(p, p + 1, p + seg + 2, p, p + seg + 2, p + seg + 1); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx); return g;
}
function sticker(T, s, r, k) {   // a flat rounded square in the XY plane facing +z
  const pts = [];
  for (const [cx, cy, a0] of [[s - r, s - r, 0], [-s + r, s - r, 90], [-s + r, -s + r, 180], [s - r, -s + r, 270]])
    for (let i = 0; i <= k; i++) { const a = (a0 + 90 * i / k) * Math.PI / 180; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  const pos = [0, 0, 0], nor = [0, 0, 1], idx = [];
  pts.forEach(p => { pos.push(p[0], p[1], 0); nor.push(0, 0, 1); });
  for (let i = 1; i <= pts.length; i++) idx.push(0, i, i % pts.length + 1);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); return g;
}

function build() {
  const box = roundedBox(T, HALF, ROUND, 4), stk = sticker(T, ST, ST_R, 5);
  const warm = [1, .9, .76];
  const plastic = new T.MeshMatcapMaterial({ matcap: matcap(T, .05, warm), color: 0x1a1a1a }), base = {};
  const mats = { plastic };
  for (const f in COLORS) { mats[COLORS[f]] = new T.MeshMatcapMaterial({ matcap: matcap(T, .78, warm), color: new T.Color(COLORS[f]) }); }
  for (const k in mats) { mats[k].toneMapped = false; base[k] = mats[k].color.clone(); }
  const group = new T.Group(); group.name = 'live_rubik';
  const q = new Queue(applyAll(solved(), DESK_SCRAMBLE)), cubies = {};
  for (const c of solved()) {   // meshes are made from the solved cube (stickers in their home places), then placed by the state
    const o = new T.Group(), m = new T.Mesh(box, plastic); m.renderOrder = 30; o.add(m);
    for (const t of c.st) {
      const sm = new T.Mesh(stk, mats[t.c]); sm.renderOrder = 31;
      const n = new T.Vector3(...t.n); sm.position.copy(n).multiplyScalar(HALF + .00012);
      sm.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n); o.add(sm);
    }
    o.userData.id = c.id; cubies[c.id] = o; group.add(o);
  }
  S = { group, q, cubies, mats, base, moves: 0, hist: [], scrambled: true, t0: 0, tAcc: 0, running: false, solvedAt: 0, pose: 0, anim: null, drag: null, spin: 0 };
  sync();
}

const _m = () => new T.Matrix4();
function sync() {   // every cubie exactly where the logical state says (no rounding error can build up)
  for (const c of S.q.state) {
    const o = S.cubies[c.id]; o.position.set(c.p[0] * PITCH, c.p[1] * PITCH, c.p[2] * PITCH);
    const m = _m().makeBasis(new T.Vector3(...c.m[0]), new T.Vector3(...c.m[1]), new T.Vector3(...c.m[2])); o.quaternion.setFromRotationMatrix(m);
  }
}
const AX = () => [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
function turnVisual(axis, layers, angle) {   // turn the cubies of a slice (in their synced places) by an angle, for animation and dragging
  sync(); const a = AX()[axis], qa = new T.Quaternion().setFromAxisAngle(a, angle);
  for (const c of S.q.state) if (layers.indexOf(c.p[axis]) >= 0) { const o = S.cubies[c.id]; o.position.applyQuaternion(qa); o.quaternion.premultiply(qa); }
}
function animTurn(axis, layers, from, to, dur, done) { S.anim = { axis, layers, from, to, t: 0, dur, done }; ctx.kick(); }

/* moves from keys, buttons and swipes go through the queue; drags turn a slice live, then snap */
const ROT = { x: 0, y: 1, z: 2 };
function layerName(axis, layer, quarters) {   // a slice turn (about +axis by quarters) as a move name
  const names = [{ 1: 'R', '-1': 'L', 0: 'M' }, { 1: 'U', '-1': 'D', 0: 'E' }, { 1: 'F', '-1': 'B', 0: 'S' }][axis];
  if (layer === 'all') { const k = 'xyz'[axis]; return quarters === -1 ? k : quarters === 1 ? k + "'" : k + '2'; }
  const f = names[layer], d = parse(f).q;   // the move's own direction about +axis
  return Math.abs(quarters) === 2 ? f + '2' : quarters === d ? f : f + "'";
}
function isFace(mv) { return 'UDLRFBMES'.includes(mv[0]); }
function userMove(mv, fromDrag) {
  if (!S || S.solvedAt > 0 && performance.now() - S.solvedAt < 300) { /* let the celebration start */ }
  if (isFace(mv)) { S.moves++; if (S.scrambled && !S.running) startTimer(); }
  S.hist.push(mv);
  if (fromDrag) { apply(S.q.state, mv); S.q.done.push(mv); sync(); after(); }
  else S.q.push(mv);
  paint(); ctx.kick();
}
function clack() { if (ctx && ctx.sfx) ctx.sfx.click(); }   // a turn clicking into place (only if the site's sound is on)
function after() {   // after each move lands: solved?
  if (S.scrambled && isSolved(S.q.state) && !S.q.busy()) celebrate();
}

function startTimer() { S.running = true; S.t0 = performance.now(); S.tAcc = 0; }
function elapsed() { return S.tAcc + (S.running && !document.hidden ? performance.now() - S.t0 : 0); }
function fmt(ms) { const s = ms / 1000, m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); }
function onVis() { if (!S) return; if (document.hidden) { if (S.running) { S.tAcc += performance.now() - S.t0; S.paused = true; } } else if (S.paused) { S.paused = false; S.t0 = performance.now(); } }   // the timer stops while the tab is hidden

const best = { time: 0, moves: 0 };   // personal bests for this visit (memory only)
function bestText() { return best.time ? 'Best this visit: ' + fmt(best.time) + ' &middot; fewest moves ' + best.moves : ''; }
function paintBest() { if (!ui) return; ui.root.querySelectorAll('[data-best]').forEach(e => { e.innerHTML = bestText(); e.hidden = !best.time; }); }
function celebrate() {
  const t = elapsed(); S.running = false; S.tAcc = t; S.scrambled = false; S.solvedAt = performance.now();
  const nb = !best.time || t < best.time || S.moves < best.moves;   // a faster time or fewer moves
  if (!best.time || t < best.time) best.time = t; if (!best.moves || S.moves < best.moves) best.moves = S.moves;
  if (ui) {
    ui.banner.innerHTML = '<b>Solved!</b> ' + fmt(t) + ' &middot; ' + S.moves + ' move' + (S.moves === 1 ? '' : 's') + (nb ? ' &middot; <b>New best!</b>' : '');
    ui.live.textContent = 'Solved in ' + fmt(t) + ', ' + S.moves + ' moves.' + (nb ? ' New best!' : '');
    paintBest();
    ui.banner.hidden = false; ui.root.classList.add('is-solved');
    if (!ctx.calm) { confetti(); S.spin = 1; }
  }
  paint();
}
function confetti() {
  const box = document.createElement('div'); box.className = 'cubeui__confetti'; box.setAttribute('aria-hidden', 'true');
  const cols = Object.values(COLORS);
  for (let i = 0; i < 36; i++) { const s = document.createElement('i'); s.style.setProperty('--x', (Math.random() * 2 - 1).toFixed(2)); s.style.setProperty('--d', (Math.random() * .4).toFixed(2) + 's'); s.style.setProperty('--r', Math.round(Math.random() * 720 - 360) + 'deg'); s.style.background = cols[i % 6]; box.appendChild(s); }
  ui.root.appendChild(box); setTimeout(() => box.remove(), 2200);
}

/* where the cube is: on the desk (pose 0) or floating in front of you (pose 1) */
function deskPose(p, q) { ctx.node.updateWorldMatrix(true, false); ctx.node.getWorldPosition(p); ctx.node.getWorldQuaternion(q); }
function floatPose(p, q) {
  const cam = ctx.camera, fov = cam.fov * Math.PI / 180, tn = Math.tan(fov / 2), d = Math.max((.057 * 1.45) / (2 * .4 * tn), (.057 * 1.45) / (2 * .66 * tn * cam.aspect));   // about 40% of the screen's height (and no more than two-thirds of its width)
  p.set(0, 0, -d).applyQuaternion(cam.quaternion).add(cam.position);
  q.copy(cam.quaternion).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), .5)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -.62));
}
const P0 = () => new T.Vector3(), Q0 = () => new T.Quaternion();
function place() {
  const a = P0(), b = P0(), qa = Q0(), qb = Q0(); deskPose(a, qa); floatPose(b, qb);
  const t = S.pose, e = t * t * (3 - 2 * t), lift = Math.sin(Math.PI * e) * .05;   // a little arc up off the desk
  S.group.position.lerpVectors(a, b, e); S.group.position.y += lift * (1 - e);
  S.group.quaternion.copy(qa).slerp(qb, e);
  if (S.spin > 0) S.group.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), (1 - S.spin) * Math.PI * 2));
  // with no baked light of its own, the cube on the desk follows the room's light; held up, it is lit like under the desk lamp.
  // By day its warm (desk-lamp) matcap is cooled towards the window's light, and brightened where the sun falls on it (ctx.lightAt)
  if (!tint) { tint = new T.Color(); tintAt = new T.Vector3(); }
  const L = ctx.lightAt ? ctx.lightAt(S.group.getWorldPosition(tintAt)) : null, k = (1 + (ctx.light() - 1) * (1 - e)) * (L ? 1 + (L.boost - 1) * (1 - e) : 1);
  tint.setRGB(1, 1, 1); if (L) tint.lerp(L.color, .5 * L.day * (1 - e));
  for (const key in S.mats) S.mats[key].color.copy(S.base[key]).multiplyScalar(k).multiply(tint);
}

let tintAt = null, tint = null;
function hook(dt) {
  let busy = false;
  if (S.lift) { S.pose = Math.max(0, Math.min(1, S.pose + S.lift * dt / (ctx.calm ? .15 : .6))); busy = true; if ((S.lift > 0 && S.pose >= 1) || (S.lift < 0 && S.pose <= 0)) { const d = S.lift; S.lift = 0; if (d < 0) finishClose(); } }
  if (S.spin > 0) { S.spin = Math.max(0, S.spin - dt / 1.2); busy = true; }
  if (S.anim) {
    const A = S.anim; A.t = Math.min(1, A.t + dt / A.dur); const e = easeTurn(A.t);
    turnVisual(A.axis, A.layers, A.from + (A.to - A.from) * e); busy = true;
    if (A.t >= 1) { S.anim = null; sync(); A.done && A.done(); while (S.undoAfter > 0) { S.undoAfter--; act('undo'); } }   // Undo pressed while a drag was settling: now, in order
  } else if (!S.drag) {
    if (!S.scrambling) S.q.dur = moveDur(S.q.cur, S.q.q.length, ctx.calm);   // TURN.single for one move (a half turn 1.5x); a run of queued keys a little faster
    const st = S.q.step(dt);
    if (S.q.done.length !== (S.heard | 0)) { if (S.q.done.length > (S.heard | 0) && !S.scrambling) clack(); S.heard = S.q.done.length; }   // a turn has landed: one click (none for a scramble's burst)
    if (st) { const d = parse(st.move); turnVisual(d.axis, d.layers, d.q * Math.PI / 2 * easeTurn(st.t)); busy = true; if (st.t >= 1) sync(); }
    else if (S.q.done.length !== S.seen) { S.seen = S.q.done.length; sync(); after(); }
  }
  if (S.drag && S.drag.live) busy = true;
  place();
  if (active && S.running) { paintTime(); busy = true; }
  return busy || !!S.q.busy();
}

/* ---------------------------------------------------------------- the panel (HUD) */
const CSS = `
.cubeui { position: fixed; inset: 0; z-index: 60; touch-action: none; font-family: var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; user-select: none; -webkit-user-select: none; }
.cubeui__top { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; padding: 8px 10px 8px 16px; border-radius: 999px; background: rgba(22, 19, 16, .82); border: 1px solid rgba(255, 238, 214, .24); box-shadow: 0 18px 50px -18px rgba(0, 0, 0, .8); white-space: nowrap; }
.cubeui__stat { font-size: .78rem; color: #cfc6b8; } .cubeui__stat b { color: #f4efe6; font-weight: 700; font-variant-numeric: tabular-nums; margin-left: 4px; }
.cubeui__bar { position: absolute; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: calc(100vw - 24px); }
.cubeui button { font: 600 .8rem/1 var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; background: rgba(42, 37, 32, .92); border: 1px solid rgba(255, 238, 214, .28); border-radius: 12px; padding: 10px 14px; cursor: pointer; box-shadow: 0 3px 0 rgba(0, 0, 0, .45); }
.cubeui button:hover { background: rgba(62, 54, 46, .95); } .cubeui button:active { transform: translateY(2px); box-shadow: 0 1px 0 rgba(0, 0, 0, .45); }
.cubeui button:focus-visible { outline: 2px solid #f6cf9a; outline-offset: 2px; }
.cubeui .cubeui__done { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
/* how to play: two columns at the sides (wide screens), a card you can hide (phones), and a card when the cube first opens */
.cubeui__col { position: absolute; top: 50%; transform: translateY(-50%); width: 232px; padding: 16px 18px; border-radius: 16px; background: rgba(22, 19, 16, .86); border: 1px solid rgba(255, 238, 214, .2); box-shadow: 0 18px 50px -18px rgba(0, 0, 0, .8); }
.cubeui__col--l { left: max(20px, env(safe-area-inset-left, 0px)); } .cubeui__col--r { right: max(20px, env(safe-area-inset-right, 0px)); }
.cubeui h3 { margin: 0 0 10px; font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #e9c79a; }
.cubeui__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; font-size: .9rem; line-height: 1.45; color: #ece5d8; }
.cubeui__list b { color: #fff; font-weight: 700; }
.cubeui__keys li { display: grid; gap: 5px; }
.cubeui__caps { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: #cfc6b8; font-size: .8rem; }
.cubeui kbd { min-width: 28px; height: 28px; display: inline-grid; place-items: center; padding: 0 7px; border-radius: 7px; font: 700 .8rem/1 var(--sans, Inter, system-ui, sans-serif); color: #fff; background: rgba(238, 178, 106, .16); border: 1px solid rgba(255, 238, 214, .32); box-shadow: 0 2px 0 rgba(255, 238, 214, .22); }
.cubeui__card { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(560px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; padding: 22px 22px 20px; border-radius: 20px; background: rgba(22, 19, 16, .95); border: 1px solid rgba(255, 238, 214, .22); box-shadow: 0 30px 80px -30px rgba(0, 0, 0, .9); display: grid; gap: 16px; }
.cubeui__card h2 { margin: 0; font-size: 1.3rem; font-weight: 800; letter-spacing: -.01em; color: #f4efe6; }
.cubeui__best { margin: 0; font-size: .85rem; color: #e9c79a; font-variant-numeric: tabular-nums; } .cubeui__best[hidden] { display: none; }
.cubeui__best--top { align-self: center; padding: 0 6px; }
.cubeui__cols { display: grid; grid-template-columns: 1fr 1fr; gap: 18px 24px; }
.cubeui__card .cubeui__go { justify-self: start; padding: 12px 20px; font-size: .95rem; }
.cubeui__tips { position: absolute; left: 50%; transform: translateX(-50%); top: 62px; width: min(380px, calc(100vw - 20px)); padding: 12px 14px 12px 16px; border-radius: 14px; background: rgba(22, 19, 16, .9); border: 1px solid rgba(255, 238, 214, .2); display: none; gap: 8px; }
.cubeui__tips .cubeui__list { font-size: .9rem; gap: 6px; }
.cubeui__tips-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.cubeui__tips-head h3 { margin: 0; }
.cubeui .cubeui__help-btn { display: none; }
.cubeui__intro .cubeui__col, .cubeui__intro .cubeui__tips, .cubeui__intro .cubeui__help-btn { display: none !important; }
.cubeui__pad { display: none; }
/* Turn speed: three toggle buttons in a row (44 px targets), above the bottom bar (above the move pad on phones) */
.cubeui__speed { position: absolute; left: 50%; bottom: calc(74px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; align-items: center; gap: 4px; padding: 4px 4px 4px 14px; border-radius: 999px; background: rgba(22, 19, 16, .82); border: 1px solid rgba(255, 238, 214, .24); white-space: nowrap; }
.cubeui__speed-h { font-size: .78rem; color: #cfc6b8; margin-right: 6px; }
.cubeui .cubeui__speed button { min-height: 44px; min-width: 44px; padding: 0 14px; border-radius: 999px; box-shadow: none; background: transparent; border-color: transparent; }
.cubeui .cubeui__speed button[aria-pressed="true"] { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.cubeui .cubeui__speed button:active { transform: none; }
.cubeui__intro .cubeui__speed { display: none; }
.cubeui__banner { position: absolute; top: 74px; left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 14px; background: #eeb26a; color: #1d1610; font-size: .95rem; box-shadow: 0 18px 50px -18px rgba(0, 0, 0, .8); animation: cubein .5s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes cubein { from { opacity: 0; transform: translate(-50%, -8px); } }
.cubeui__confetti { position: absolute; left: 50%; top: 45%; pointer-events: none; }
.cubeui__confetti i { position: absolute; width: 9px; height: 9px; border-radius: 2px; animation: cubeconf 1.6s cubic-bezier(.2, .7, .3, 1) var(--d) both; }
@keyframes cubeconf { from { transform: translate(0, 0) rotate(0); opacity: 1; } to { transform: translate(calc(var(--x) * 42vw), 48vh) rotate(var(--r)); opacity: 0; } }
.cubeui__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 899px), (max-height: 520px) {
  .cubeui__col { display: none; }
  .cubeui__tips:not([hidden]) { display: grid; }
  .cubeui .cubeui__help-btn { display: inline-block; padding: 7px 11px; }
  .cubeui__cols { grid-template-columns: 1fr; }
}
.is-handheld .cubeui__col { display: none; }
.is-handheld .cubeui__tips:not([hidden]) { display: grid; }
.is-handheld .cubeui .cubeui__help-btn { display: inline-block; padding: 7px 11px; }
.is-handheld .cubeui__cols { grid-template-columns: 1fr; }   /* the same on a phone or tablet of any size */
.is-handheld .cubeui [data-keys] { display: none !important; }   /* a phone or tablet: no keyboard list */
@media (pointer: coarse), (max-width: 700px) {
  .cubeui__pad { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(72px + env(safe-area-inset-bottom, 0px)); width: min(360px, calc(100vw - 20px)); }
  .cubeui__bar { flex-wrap: nowrap; gap: 6px; } .cubeui__bar button { padding: 10px 12px; font-size: .78rem; }
  .cubeui__pad button { padding: 11px 0; font-size: .85rem; }
  .cubeui__speed { bottom: calc(178px + env(safe-area-inset-bottom, 0px)); padding-left: 12px; } .cubeui .cubeui__speed button { padding: 0 12px; }
  .cubeui__pad .is-on { background: #eeb26a; color: #1d1610; }
  .cubeui__top { top: 12px; } .cubeui__best--top { display: none !important; }
}
@media (prefers-reduced-motion: reduce) { .cubeui__banner { animation: none; } }
`;
const TOUCH_ONLY = () => !!window.__handheld;   // a phone or tablet (index.html decides once, by the kind of device)
const POINTER_ITEMS = '<li><b>Drag a face</b> to turn it.</li><li><b>Drag around the cube</b> to turn the whole cube.</li>';
const HOW_POINTER = cls => `<section class="${cls}" aria-label="Mouse or touch"><h3>${TOUCH_ONLY() ? 'Touch' : 'Mouse / touch'}</h3><ul class="cubeui__list">${POINTER_ITEMS}${TOUCH_ONLY() ? '<li>Or tap the <b>move buttons</b> at the bottom.</li>' : ''}</ul></section>`;
const K = s => s.split(' ').map(k => '<kbd>' + k + '</kbd>').join('');
const HOW_KEYS = cls => `<section class="${cls}" data-keys aria-label="Keys"><h3>Keys</h3><ul class="cubeui__list cubeui__keys">
  <li><span class="cubeui__caps">${K('U D L R F B')}</span>turn a face</li>
  <li><span class="cubeui__caps"><kbd>Shift</kbd> + key</span>turn it the other way</li>
  <li><span class="cubeui__caps">${K('M E S')}</span>middle slices</li>
  <li><span class="cubeui__caps">${K('← → ↑ ↓')} or ${K('X Y Z')}</span>turn the whole cube</li>
  <li><span class="cubeui__caps"><kbd>Esc</kbd></span>put it back</li></ul></section>`;
function setIntro(on) {   // the "How to play" card when the cube first opens; Play starts
  if (!ui) return; ui.intro = on; ui.root.classList.toggle('cubeui__intro', on); ui.root.querySelector('[data-intro]').hidden = !on;
  if (!on) { S.introSeen = true; setTimeout(() => { const b = ui && ui.root.querySelector('[data-act="scramble"]'); if (b) b.focus({ preventScroll: true }); }, 30); }
  else setTimeout(() => { const b = ui && ui.root.querySelector('[data-act="play"]'); if (b) b.focus({ preventScroll: true }); }, 30);
}
function setTips(on) { if (!ui) return; ui.root.querySelector('[data-tips]').hidden = !on; const b = ui.root.querySelector('[data-act="tips"]'); b.setAttribute('aria-expanded', String(on)); b.hidden = on; S.tipsOff = !on; }
function makeUI() {
  if (!document.getElementById('cubeui-css')) { const st = document.createElement('style'); st.id = 'cubeui-css'; st.textContent = CSS; document.head.appendChild(st); }
  const r = document.createElement('div'); r.className = 'cubeui playui'; r.setAttribute('role', 'dialog'); r.setAttribute('aria-label', 'Rubik’s cube');
  r.innerHTML = `
    <div class="cubeui__top"><span class="cubeui__stat">Moves<b data-moves>0</b></span><span class="cubeui__stat">Time<b data-time>0:00.0</b></span><span class="cubeui__best cubeui__best--top" data-best hidden></span><button type="button" class="cubeui__help-btn" data-act="tips" aria-expanded="false">How to play</button></div>
    <p class="cubeui__banner" data-banner hidden></p>
    ${HOW_POINTER('cubeui__col cubeui__col--l')}${HOW_KEYS('cubeui__col cubeui__col--r')}
    <div class="cubeui__tips" data-tips><div class="cubeui__tips-head"><h3>How to play</h3><button type="button" data-act="hidetips" aria-label="Hide how to play">Hide</button></div><ul class="cubeui__list">${POINTER_ITEMS}</ul></div>
    <div class="cubeui__card howcard" data-intro role="group" aria-labelledby="cubeHowH"><h2 id="cubeHowH">How to play</h2><p class="cubeui__best" data-best hidden></p><div class="cubeui__cols">${HOW_POINTER('')}${HOW_KEYS('')}</div><button type="button" class="cubeui__done cubeui__go howcard__go" data-act="play">Play &rarr;</button></div>
    <div class="cubeui__pad" data-pad>${['U', 'D', 'L', 'R', 'F', 'B', 'M', 'y', 'x'].map(k => `<button type="button" data-mv="${k}">${k === 'y' ? '&#8635; Y' : k === 'x' ? '&#8635; X' : k}</button>`).join('')}<button type="button" data-prime aria-pressed="false">&prime;</button></div>
    <div class="cubeui__speed" role="group" aria-labelledby="cubeSpeedH"><span class="cubeui__speed-h" id="cubeSpeedH">Turn speed</span>${Object.keys(SPEEDS).map(k => `<button type="button" data-speed="${k}" aria-pressed="false" aria-label="${k[0].toUpperCase() + k.slice(1)} turns, ${SPEEDS[k]} seconds">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
    <div class="cubeui__bar"><button type="button" data-act="scramble">Scramble</button><button type="button" data-act="undo">Undo</button><button type="button" data-act="reset">Reset</button><button type="button" class="cubeui__done" data-act="done">Done</button></div>
    <p class="cubeui__sr" aria-live="polite" data-live></p>`;
  document.body.appendChild(r);
  const $ = s => r.querySelector(s);
  ui = { root: r, moves: $('[data-moves]'), time: $('[data-time]'), banner: $('[data-banner]'), live: $('[data-live]'), prime: false };
  r.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); act(b.getAttribute('data-act')); }));
  const pb = $('[data-prime]');
  pb.addEventListener('click', e => { e.stopPropagation(); ui.prime = !ui.prime; pb.classList.toggle('is-on', ui.prime); pb.setAttribute('aria-pressed', String(ui.prime)); });
  const paintSpeed = () => r.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('data-speed') === speedOf())));
  r.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const k = setSpeed(b.getAttribute('data-speed')); try { localStorage.setItem('mr-cube-speed', k); } catch (er) { } paintSpeed(); }));
  paintSpeed();
  r.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const k = b.getAttribute('data-mv'); userMove(k + (ui.prime ? "'" : '')); }));
  r.addEventListener('pointerdown', down); r.addEventListener('pointermove', moveP); r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up);
  window.addEventListener('keydown', key, true); document.addEventListener('visibilitychange', onVis);
  paint(); paintBest(); setTips(!S.tipsOff); setIntro(!S.introSeen);
}
function paintTime() { if (ui) ui.time.textContent = fmt(elapsed()); }
function paint() { if (!ui) return; ui.moves.textContent = S.moves; paintTime(); }
function act(a) {
  if (a === 'done') return close();
  if (a === 'play') return setIntro(false);
  if (a === 'tips') return setTips(true);
  if (a === 'hidetips') return setTips(false);
  if (ui && ui.intro) return;
  if (S.drag) return;
  if (a === 'scramble') {
    S.q.flush(); sync(); const seq = scramble(); S.moves = 0; S.hist = []; S.running = false; S.tAcc = 0; S.scrambled = true; ui.banner.hidden = true; ui.root.classList.remove('is-solved');
    S.scrambling = true; S.q.dur = scrambleDur(ctx.calm); seq.forEach(m => S.q.push(m)); S.q.done = []; S.seen = 0; S.heard = 0;
    const wait = () => { if (S.q.busy()) return setTimeout(wait, 50); S.scrambling = false; S.q.done = []; S.seen = 0; S.heard = 0; }; wait();
    ui.live.textContent = 'Scrambled with ' + seq.length + ' moves. The timer starts on your first move.';
  } else if (a === 'undo') {
    if (S.anim) { S.undoAfter = (S.undoAfter || 0) + 1; return; }   // a drag is still settling: undo once it has landed (so it undoes in order)
    const mv = S.hist.pop(); if (!mv) return; if (isFace(mv)) S.moves = Math.max(0, S.moves - 1); S.q.push(inverse(mv));
  } else if (a === 'reset') {
    S.q.flush(); S.q.state = solved(); sync(); S.moves = 0; S.hist = []; S.running = false; S.tAcc = 0; S.scrambled = false; ui.banner.hidden = true; ui.root.classList.remove('is-solved');
    ui.live.textContent = 'Back to solved.';
  }
  paint(); ctx.kick();
}
function key(e) {
  if (!active) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
  if (ui && ui.intro) { if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Tab') { e.stopImmediatePropagation(); if (/^Arrow|^ $/.test(e.key)) e.preventDefault(); } return; }   // the How to play card: Enter on Play starts
  if (e.ctrlKey || e.metaKey || e.altKey) { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); act('undo'); } return; }
  const tag = (e.target && e.target.tagName) || ''; if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if ((e.key === 'Enter' || e.key === ' ') && tag === 'BUTTON') return;   // buttons keep their own keys
  let mv = null; const L = (e.code || '').replace(/^Key/, '');
  if ('UDLRFBMES'.includes(L) && L.length === 1) mv = L + (e.shiftKey ? "'" : '');
  else if ('XYZ'.includes(L) && L.length === 1) mv = L.toLowerCase() + (e.shiftKey ? "'" : '');
  else if (e.key === 'ArrowLeft') mv = 'y'; else if (e.key === 'ArrowRight') mv = "y'"; else if (e.key === 'ArrowUp') mv = 'x'; else if (e.key === 'ArrowDown') mv = "x'";
  if (mv) { e.preventDefault(); e.stopImmediatePropagation(); if (!S.drag && !e.repeat) userMove(mv); }
  else if (/^(Space|Key[A-Z]|Digit\d)$/.test(e.code || '') || /^Arrow/.test(e.key)) { e.stopImmediatePropagation(); if (e.code === 'Space') e.preventDefault(); }   // no walking, no page scroll
}

/* dragging: on the cube turns the slice under your finger, around it turns the whole cube */
function hitCube(x, y) {
  const ndc = new T.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), rc = new T.Raycaster(); rc.setFromCamera(ndc, ctx.camera);
  const h = rc.intersectObject(S.group, true)[0]; if (!h) return null;
  let o = h.object; while (o && !o.userData.id) o = o.parent;
  const inv = S.group.quaternion.clone().invert(), local = S.group.worldToLocal(h.point.clone());
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).applyQuaternion(inv);
  const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], ax = a.indexOf(Math.max(...a)), nn = [0, 0, 0]; nn[ax] = Math.sign(n.getComponent(ax));
  const c = S.q.state.find(q => q.id === o.userData.id);
  return { p: local, n: nn, ax, cubie: c };
}
function screenOf(v) { const w = v.clone().applyMatrix4(S.group.matrixWorld).project(ctx.camera); return [(w.x * .5 + .5) * innerWidth, (1 - (w.y * .5 + .5)) * innerHeight]; }
function idle() { return !S.anim && !S.q.busy(); }
function down(e) {
  if (e.target.closest('button, .cubeui__card, .cubeui__col, .cubeui__tips') || S.lift || S.drag || (ui && ui.intro)) return;
  // a drag that starts while a move is still turning waits its turn: it begins once the cube is still
  S.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, h: null, live: false, wait: !idle() };
  if (!S.drag.wait) { sync(); S.seen = S.q.done.length; S.drag.h = hitCube(e.clientX, e.clientY); }
  try { ui.root.setPointerCapture(e.pointerId); } catch (err) {}
}
function moveP(e) {
  const D = S.drag; if (!D || e.pointerId !== D.id) return;
  if (D.wait) { if (!idle()) return; D.wait = false; sync(); S.seen = S.q.done.length; D.h = hitCube(D.x, D.y); }
  const dx = e.clientX - D.x, dy = e.clientY - D.y;
  if (!D.live) {
    if (Math.hypot(dx, dy) < 9) return;
    D.live = true;
    if (D.h) {   // which way along the face: compare the drag with the two directions lying in the face, as seen on screen
      const h = D.h, others = [0, 1, 2].filter(i => i !== h.ax), p0 = screenOf(h.p); let best = null;
      for (const u of others) {
        const uv = new T.Vector3(); uv.setComponent(u, PITCH); const s = screenOf(h.p.clone().add(uv)), sv = [s[0] - p0[0], s[1] - p0[1]], l = Math.hypot(...sv) || 1;
        const dot = (dx * sv[0] + dy * sv[1]) / l;
        if (!best || Math.abs(dot) > Math.abs(best.dot)) best = { u, dot, px: l };   // px: one cubie's width on screen
      }
      // turning about w = n x u moves the touched face along +u
      const n = new T.Vector3(...h.n), uvec = new T.Vector3(); uvec.setComponent(best.u, 1); const w = n.clone().cross(uvec);
      const wa = [Math.abs(w.x), Math.abs(w.y), Math.abs(w.z)], axis = wa.indexOf(1), wsign = Math.sign(w.getComponent(axis));
      D.axis = axis; D.layers = [h.cubie.p[axis]]; D.sign = wsign * Math.sign(best.dot || 1); D.dirScreen = best; D.scale = Math.max(40, best.px * 1.6);   // about a cubie and a half of drag is a quarter turn
      D.layer = h.cubie.p[axis];
    } else {   // around the cube: sideways turns it about y, up and down about x
      if (Math.abs(dx) > Math.abs(dy)) { D.axis = 1; D.sign = dx > 0 ? 1 : -1; } else { D.axis = 0; D.sign = dy < 0 ? -1 : 1; }
      D.layers = [-1, 0, 1]; D.layer = 'all'; D.scale = 160;
    }
  }
  const dirLen = projAlong(D, dx, dy);
  D.angle = D.sign * Math.max(-2.2, Math.min(2.2, dirLen / D.scale)) * Math.PI / 2;
  turnVisual(D.axis, D.layers, D.angle); ctx.kick();
}
function projAlong(D, dx, dy) {
  if (D.layer === 'all') return D.axis === 1 ? dx * D.sign : -dy * D.sign * -1;
  const h = D.h, p0 = screenOf(h.p), uv = new T.Vector3(); uv.setComponent(D.dirScreen.u, PITCH);
  const s = screenOf(h.p.clone().add(uv)), sv = [s[0] - p0[0], s[1] - p0[1]], l = Math.hypot(...sv) || 1;
  return (dx * sv[0] + dy * sv[1]) / l * Math.sign(D.dirScreen.dot || 1);
}
function up(e) {
  const D = S.drag; if (!D || e.pointerId !== D.id) return; S.drag = null;
  if (!D.live) { ctx.kick(); return; }
  const qn = Math.round((D.angle || 0) / (Math.PI / 2)), target = qn * Math.PI / 2;
  animTurn(D.axis, D.layers, D.angle || 0, target, settleDur(Math.abs(target - (D.angle || 0)) / (Math.PI / 2), ctx.calm), () => {
    if (qn) userMove(layerName(D.axis, D.layer, qn), true); else sync();
  });
}

function open(c) {
  ctx = c; T = c.T; active = true;
  if (!S) { try { setSpeed(localStorage.getItem('mr-cube-speed') || 'slow'); } catch (e) { setSpeed('slow'); } }   // the visitor's turn speed, remembered (Slow if nothing is)
  if (!S) build();
  ctx.scene.add(S.group); ctx.node.visible = false;
  S.lift = 1; S.seen = S.q.done.length; place();
  makeUI(); ctx.dim(.62); ctx.hook(hook); ctx.kick();
}
function close() {
  if (!active) return; active = false; S.drag = null;
  if (S.anim) { const A = S.anim; S.anim = null; sync(); A.done && A.done(); }
  S.q.flush(); sync();
  window.removeEventListener('keydown', key, true);
  if (ui) { ui.root.remove(); ui = null; }
  ctx.dim(0); S.lift = -1; ctx.kick();
}
function finishClose() {   // back on the desk: the cube keeps its state there for the rest of the visit
  place(); ctx.exit(); ctx.hook(null); ctx.hook(h2); ctx.kick();
}
function h2() { place(); return false; }   // on the desk it still follows the room's light

if (typeof window !== 'undefined') window.__mrPlay = window.__mrPlay || {};
if (typeof window !== 'undefined') window.__mrPlay.cube = { open, close, debug: () => S && { state: S.q.state, solved: isSolved(S.q.state), moves: S.moves, running: S.running, scrambled: S.scrambled, busy: S.q.busy() || !!S.anim || !!S.lift, pose: S.pose, active, speed: speedOf(), single: TURN.single } };
