// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { solved, clone, apply, applyAll, invertSeq, inverse, same, isSolved, scramble, parse, Queue, MOVES, DESK_SCRAMBLE } from '../play/cube-core.js';

function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const ALL = Object.keys(MOVES).flatMap(k => [k, k + "'", k + '2']);
// every whole-cube orientation (24): the solved cube turned any way is still solved
const ORIENT = (() => { const out = [], seen = new Set(); const st = [[]]; while (st.length) { const s = st.shift(); const c = applyAll(solved(), s), key = JSON.stringify(Object.entries(Object.fromEntries(c.flatMap(q => q.st.map(t => [t.n.join(), t.c])))).sort()); if (seen.has(key)) continue; seen.add(key); out.push(c); if (s.length < 4) for (const m of ['x', 'y', 'z']) st.push(s.concat(m)); } return out; })();

test('a new cube is solved, 26 cubies, 54 stickers', () => {
  const s = solved(); assert.equal(s.length, 26); assert.equal(s.reduce((n, c) => n + c.st.length, 0), 54); assert.ok(isSolved(s));
});
test('24 whole-cube orientations, all count as solved', () => {
  assert.equal(ORIENT.length, 24); for (const o of ORIENT) assert.ok(isSolved(o));
});
test('every move, then its inverse, gives back the same state', () => {
  const r = rng(7);
  for (let trial = 0; trial < 40; trial++) {
    const base = applyAll(solved(), scramble(r));
    for (const mv of ALL) { const s = apply(clone(base), mv); apply(s, inverse(mv)); assert.ok(same(s, base), mv); }
  }
});
test('four quarter turns are the identity; a half turn is two quarters', () => {
  for (const k of Object.keys(MOVES)) {
    const s = solved(); for (let i = 0; i < 4; i++) apply(s, k); assert.ok(same(s, solved()), k);
    assert.ok(same(apply(solved(), k + '2'), applyAll(solved(), [k, k])), k + '2');
  }
});
test('scramble then its inverse solves the cube (1000 scrambles)', () => {
  const r = rng(42);
  for (let i = 0; i < 1000; i++) { const seq = scramble(r); const s = applyAll(solved(), seq); applyAll(s, invertSeq(seq)); assert.ok(same(s, solved())); assert.ok(isSolved(s)); }
});
test('scrambles: 20-25 moves, face turns only, never the same face twice in a row (so no move is undone right away)', () => {
  const r = rng(3);
  for (let i = 0; i < 2000; i++) {
    const seq = scramble(r); assert.ok(seq.length >= 20 && seq.length <= 25, String(seq.length));
    for (let j = 0; j < seq.length; j++) { assert.ok('UDLRFB'.includes(seq[j][0])); if (j) { assert.notEqual(seq[j][0], seq[j - 1][0]); assert.notEqual(seq[j], inverse(seq[j - 1])); } }
    assert.ok(!isSolved(applyAll(solved(), seq)), 'a scramble must leave the cube mixed up');
  }
});
test('solved detection is never true for an unsolved state', () => {
  // independent check: a state is solved exactly when it equals the solved cube in one of the 24 orientations
  const r = rng(11);
  const isReallySolved = s => ORIENT.some(o => same(s, o));
  let unsolvedSeen = 0, solvedSeen = 0;
  for (let i = 0; i < 3000; i++) {
    const n = 1 + Math.floor(r() * 6), seq = [];   // short random sequences, so some of them come back to solved
    for (let j = 0; j < n; j++) seq.push(ALL[Math.floor(r() * ALL.length)]);
    const s = applyAll(solved(), seq), truth = isReallySolved(s);
    assert.equal(isSolved(s), truth, seq.join(' '));
    truth ? solvedSeen++ : unsolvedSeen++;
  }
  assert.ok(solvedSeen > 20 && unsolvedSeen > 1000);
  // one sticker out of place is not solved
  const s = solved(); const t = s[0].st[0]; const other = s.find(c => c.st.some(u => u.c !== t.c)).st.find(u => u.c !== t.c); [t.c, other.c] = [other.c, t.c];
  assert.ok(!isSolved(s));
});
test('the desk cube is a real, mixed-up cube state', () => {
  const s = applyAll(solved(), DESK_SCRAMBLE); assert.ok(!isSolved(s)); applyAll(s, invertSeq(DESK_SCRAMBLE)); assert.ok(isSolved(s));
});
test('rapid key presses through the queue never corrupt the cube', () => {
  const r = rng(99);
  for (let trial = 0; trial < 60; trial++) {
    const q = new Queue(solved(), trial % 3 === 0 ? 0 : .17), direct = solved(), log = [];
    for (let k = 0; k < 400; k++) {
      // a burst of keys, then a random slice of time (sometimes zero: several keys in one frame)
      const n = Math.floor(r() * 4); for (let j = 0; j < n; j++) { const mv = ALL[Math.floor(r() * ALL.length)]; q.push(mv); log.push(mv); }
      q.step(r() < .3 ? 0 : r() * .1);
      // the cube is always a valid cube: 26 cubies on 26 different positions, every sticker pointing outwards
      const pos = new Set(q.state.map(c => c.p.join()));
      assert.equal(pos.size, 26);
      for (const c of q.state) for (const t of c.st) for (let a = 0; a < 3; a++) if (t.n[a]) assert.equal(c.p[a], t.n[a]);
    }
    while (q.busy()) q.step(.05);
    applyAll(direct, log);
    assert.ok(same(q.state, direct)); assert.deepEqual(q.done, log);
  }
});
test('parse rejects unknown moves', () => { assert.throws(() => parse('Q')); assert.throws(() => parse("R3")); });
test('A1: every turn is slower than before (single 170 ms, queued 70 ms, scramble 45 ms) unless motion is reduced', async () => {
  (await import('../play/cube.js')).setSpeed('slow');
  const { TURN, queuedDur, scrambleDur, settleDur, easeTurn } = await import('../play/cube.js');
  const OLD = { single: .17, queued: .07, scramble: .045 };
  assert.ok(TURN.single > OLD.single, 'single ' + TURN.single);
  assert.ok(Math.abs(TURN.single - .85) < .01, 'single turns are 850 ms (Slow, the default)');
  assert.ok(queuedDur(0, false) > OLD.single, 'one move on its own');
  for (let n = 0; n <= 100; n++) { const d = queuedDur(n, false); assert.ok(d > OLD.queued && d >= .55, n + ' waiting: ' + d); }   // queued keys never faster than 550 ms (Slow)
  for (let n = 1; n < 20; n++) assert.ok(queuedDur(n, false) <= queuedDur(n - 1, false), 'a longer queue is never slower');
  assert.ok(scrambleDur(false) > OLD.scramble && Math.abs(scrambleDur(false) - .15) < .02, 'scramble about 150 ms a move');
  for (const f of [.05, .3, .5, 1]) assert.ok(settleDur(f, false) >= .55, 'a let-go drag settles at the slow pace: ' + f);
  assert.ok(Math.abs(settleDur(1, false) - TURN.single) < 1e-9, 'a whole quarter left to go takes a single turn');
  // reduced motion keeps the fast path
  assert.ok(queuedDur(0, true) < OLD.single && scrambleDur(true) === 0);
  // ease-in-out: starts and ends gently (no snap), symmetric
  assert.equal(easeTurn(0), 0); assert.equal(easeTurn(1), 1); assert.ok(Math.abs(easeTurn(.5) - .5) < 1e-9);
  assert.ok(easeTurn(.05) < .01 && 1 - easeTurn(.95) < .01, 'gentle at both ends');
  for (let t = 0; t < 1; t += .01) assert.ok(easeTurn(t + .01) >= easeTurn(t));
});

test('Turn speed: Slow 0.85 s (default), Normal 0.6 s, Fast 0.4 s; half turns 1.5x; queued keys stay smooth', async () => {
  const { TURN, SPEEDS, setSpeed, speedOf, moveDur, queuedDur, settleDur } = await import('../play/cube.js');
  assert.deepEqual(SPEEDS, { slow: .85, normal: .6, fast: .4 });
  assert.equal(setSpeed('nonsense'), 'slow', 'an unknown value falls back to Slow');
  assert.equal(TURN.single, .85); assert.equal(TURN.queuedMin, .55); assert.equal(TURN.queuedStep, .18); assert.equal(TURN.scramble, .15); assert.equal(TURN.calm, .06);
  for (const k of ['slow', 'normal', 'fast']) {
    setSpeed(k); assert.equal(speedOf(), k); assert.equal(TURN.single, SPEEDS[k]);
    assert.ok(TURN.queuedMin < TURN.single, k + ': a queue can be a little quicker than one move');
    assert.ok(TURN.queuedMin >= TURN.single * .6, k + ': but never snaps (' + TURN.queuedMin + ')');
    assert.equal(queuedDur(0, false), TURN.single, k + ': one move takes a single turn');
    for (let n = 0; n < 40; n++) assert.ok(queuedDur(n, false) >= TURN.queuedMin);
    assert.ok(Math.abs(moveDur('U2', 0, false) - TURN.single * 1.5) < 1e-9, k + ': a half turn is 1.5x a quarter');
    assert.ok(Math.abs(moveDur("x2", 0, false) - TURN.single * 1.5) < 1e-9);
    assert.equal(moveDur("R'", 0, false), TURN.single); assert.equal(moveDur(null, 0, false), TURN.single);
    assert.equal(moveDur('U2', 0, true), TURN.calm, k + ': reduced motion keeps its fast path');
    assert.ok(Math.abs(settleDur(1, false) - TURN.single) < 1e-9);
  }
  setSpeed('slow');
});
test('a slow queue never skips or half-turns a move: every pushed move lands, in order, with any frame rate', async () => {
  const { Queue, solved, apply, scramble } = await import('../play/cube-core.js');
  const { setSpeed, moveDur } = await import('../play/cube.js');
  for (const k of ['slow', 'normal', 'fast']) {
    setSpeed(k);
    const seq = scramble().slice(0, 25).concat(['U2', 'x2', "R'", 'M']), q = new Queue(solved()), direct = solved();
    seq.forEach(m => q.push(m)); seq.forEach(m => apply(direct, m));
    let frames = 0; while (q.busy() && frames < 1e5) { q.dur = moveDur(q.cur, q.q.length, false); q.step([.004, .016, .033, .1][frames % 4]); frames++; }
    assert.deepEqual(q.done, seq, k + ': all moves, in order'); assert.deepEqual(q.state, direct, k + ': the same cube as applying them directly');
  }
  setSpeed('slow');
});
