/* Rubik's cube logic: no three.js, no DOM, so it can be tested on its own (tools/room-site/test/cube.test.mjs).
   The cube is 26 cubies at integer positions -1..1 on each axis. Each cubie carries its stickers as
   { n: outward normal [x, y, z], c: colour }. A move turns every cubie in one slice a quarter turn about an axis,
   which turns both its position and its sticker normals. Axes: x = right, y = up, z = towards the viewer (front).
   Faces: U (y=1) D (y=-1) R (x=1) L (x=-1) F (z=1) B (z=-1); slices M (x=0, turns like L), E (y=0, like D), S (z=0, like F);
   whole-cube turns x (like R), y (like U), z (like F). A trailing ' is counter-clockwise, 2 is a half turn. */
export const COLORS = { U: '#f4f4f0', D: '#f2c230', R: '#d42b2b', L: '#f07d1e', F: '#1e9e4f', B: '#1f5fd1' };   // white top, yellow bottom, red right, orange left, green front, blue back (standard scheme)
const FACE_N = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
// move -> [axis 0|1|2, layers (which coordinates along the axis), quarter turns about +axis (+1 = counter-clockwise seen from +axis)]
export const MOVES = {
  U: [1, [1], -1], D: [1, [-1], 1], R: [0, [1], -1], L: [0, [-1], 1], F: [2, [1], -1], B: [2, [-1], 1],
  M: [0, [0], 1], E: [1, [0], 1], S: [2, [0], -1],
  x: [0, [-1, 0, 1], -1], y: [1, [-1, 0, 1], -1], z: [2, [-1, 0, 1], -1]
};
export const FACE_MOVES = ['U', 'D', 'L', 'R', 'F', 'B'];

// a quarter turn (+1) about an axis, right-handed
function rot(v, axis, q) {
  let [x, y, z] = v; q = ((q % 4) + 4) % 4;
  for (let i = 0; i < q; i++) {
    if (axis === 0) { const t = y; y = -z; z = t; }        // about x: (y, z) -> (-z, y)
    else if (axis === 1) { const t = z; z = -x; x = t; }   // about y: (z, x) -> (-x, z)
    else { const t = x; x = -y; y = t; }                   // about z: (x, y) -> (-y, x)
  }
  return [x, y, z];
}

export function solved() {
  const cubies = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (!x && !y && !z) continue;
    const st = [];
    for (const f in FACE_N) { const n = FACE_N[f]; if ((n[0] && n[0] === x) || (n[1] && n[1] === y) || (n[2] && n[2] === z)) st.push({ n: n.slice(), c: COLORS[f] }); }
    // id: where the cubie started; q: its turn as a 3x3 integer matrix (columns = where the local x, y, z axes now point)
    cubies.push({ id: x + ',' + y + ',' + z, p: [x, y, z], st, m: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
  }
  return cubies;
}
export function clone(s) { return s.map(c => ({ id: c.id, p: c.p.slice(), st: c.st.map(t => ({ n: t.n.slice(), c: t.c })), m: c.m.map(a => a.slice()) })); }

// parse "R", "R'", "R2", "x'" -> { m: 'R', q: quarter turns about the axis }
export function parse(mv) {
  const k = mv[0], d = MOVES[k]; if (!d) throw new Error('unknown move ' + mv);
  const mod = mv.slice(1), times = mod === "'" ? -1 : mod === '2' ? 2 : mod === '' ? 1 : NaN;
  if (isNaN(times)) throw new Error('unknown move ' + mv);
  return { m: k, axis: d[0], layers: d[1], q: d[2] * times };
}
export function inverse(mv) { const k = mv[0], mod = mv.slice(1); return mod === '2' ? mv : mod === "'" ? k : k + "'"; }
export function invertSeq(seq) { return seq.slice().reverse().map(inverse); }

export function apply(state, mv) {   // in place; returns the state
  const { axis, layers, q } = typeof mv === 'string' ? parse(mv) : mv;
  for (const c of state) {
    if (layers.indexOf(c.p[axis]) < 0) continue;
    c.p = rot(c.p, axis, q);
    for (const t of c.st) t.n = rot(t.n, axis, q);
    c.m = c.m.map(col => rot(col, axis, q));
  }
  return state;
}
export function applyAll(state, seq) { for (const mv of seq) apply(state, mv); return state; }

// the six faces as seen: direction -> list of [position key, colour] ; used for comparisons and solved detection
export function facelets(state) {
  const out = {};
  for (const c of state) for (const t of c.st) out[c.p.join(',') + '|' + t.n.join(',')] = t.c;
  return out;
}
export function same(a, b) {
  const fa = facelets(a), fb = facelets(b), ka = Object.keys(fa);
  if (ka.length !== Object.keys(fb).length) return false;
  for (const k of ka) if (fa[k] !== fb[k]) return false;
  return true;
}
// solved: every one of the six outward directions shows a single colour (however the whole cube is turned)
export function isSolved(state) {
  const face = {};
  for (const c of state) for (const t of c.st) {
    const k = t.n.join(','); if (face[k] === undefined) face[k] = t.c; else if (face[k] !== t.c) return false;
  }
  return Object.keys(face).length === 6;
}

// 20-25 random face turns; never the same face twice in a row (so no move is undone by the next one, and no two merge)
export function scramble(rand = Math.random, n) {
  n = n || 20 + Math.floor(rand() * 6);
  const seq = []; let last = '';
  while (seq.length < n) {
    const f = FACE_MOVES[Math.floor(rand() * 6)]; if (f === last) continue;
    const r = rand(); seq.push(f + (r < 1 / 3 ? '' : r < 2 / 3 ? "'" : '2')); last = f;
  }
  return seq;
}

/* the move queue: input adds moves; the view animates them one after another. The logical state only ever changes
   when a move starts, in order, so key mashing can never leave the cube between two states. step() returns
   { move, t } for the animation in progress (t from 0 to 1) or null. */
export class Queue {
  constructor(state, dur = .17) { this.state = state; this.q = []; this.cur = null; this.t = 0; this.dur = dur; this.done = []; }
  push(mv) { parse(mv); this.q.push(mv); }
  busy() { return !!this.cur || this.q.length > 0; }
  step(dt) {
    if (this.cur) { this.t += this.dur > 0 ? dt / this.dur : 1; if (this.t >= 1) { this.done.push(this.cur); this.cur = null; } }
    if (!this.cur && this.q.length) { this.cur = this.q.shift(); apply(this.state, this.cur); this.t = this.dur > 0 ? 0 : 1; if (this.t >= 1) { this.done.push(this.cur); this.cur = null; return this.step(0); } }
    return this.cur ? { move: this.cur, t: Math.min(1, this.t) } : null;
  }
  flush() { if (this.cur) { this.done.push(this.cur); this.cur = null; } while (this.q.length) { const m = this.q.shift(); apply(this.state, m); this.done.push(m); } }
}

// a fixed, valid scrambled state for the cube as it sits on the desk (it was left mixed up)
export const DESK_SCRAMBLE = "R U2 F' L D' B2 U R' F2 D L2 B' U' R2 F D2 L' U B R'".split(' ');
