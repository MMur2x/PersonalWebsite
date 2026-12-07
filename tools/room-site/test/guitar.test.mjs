// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tempoMap, judge, Scorer, Matcher, Clock, notesOf, checkChart, visibleSongs, PERFECT, GOOD } from '../play/guitar-core.js';
import { makeAudio, ksBuffer, freqOf } from '../play/guitar-audio.js';
import { fakeAC } from './fake-audio.mjs';
import { SONGS } from '../play/songs.src.js';
import { build } from '../play/make-charts.mjs';

const CH = SONGS.map(s => JSON.parse(readFileSync(new URL('../play/charts/' + s.id + '.json', import.meta.url))));
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

test('seven charts (six, plus the bonus song), all valid, and up to date with the transcriptions', () => {
  assert.equal(CH.length, 7);
  for (let i = 0; i < 7; i++) {
    assert.deepEqual(checkChart(CH[i]), [], CH[i].id);
    assert.deepEqual(build(SONGS[i]), CH[i], CH[i].id + ': run node play/make-charts.mjs');
  }
});
test('difficulty order: Ode easiest ... William Tell hardest (notes per second on Normal rise)', () => {
  const six = CH.slice(0, 6), nps = six.map(c => c.normal.notes.filter(n => !n[4]).length / c.seconds);
  assert.ok(nps[0] < nps[4] && nps[0] < nps[5] && nps[1] < nps[5], nps.map(x => x.toFixed(2)).join(' '));
  assert.deepEqual(six.map(c => c.stars), [1, 2, 3, 3, 4, 5]);
  const mk = CH[4]; assert.ok(mk.tempo.length >= 4 && mk.tempo.every((t, i) => !i || t[1] > mk.tempo[i - 1][1]), 'the Mountain King keeps speeding up');
  assert.deepEqual(CH[2].ts, [6, 8]);
});
test('Easy: 3-4 lanes, single notes, nothing held; Normal: 5 lanes with chords and held notes', () => {
  for (const c of CH) {
    assert.ok(c.easy.lanes >= 3 && c.easy.lanes <= 4);
    assert.ok(c.easy.notes.every(n => n[3] === 0 && n[1] < c.easy.lanes));
    assert.ok(c.normal.notes.some(n => n[4]), c.id + ' chords');
    if (c.id !== 'williamtell') assert.ok(c.normal.notes.some(n => n[3] > 0), c.id + ' held notes');
    assert.ok(new Set(c.normal.notes.map(n => n[1])).size === 5, c.id + ' uses all five lanes');
    assert.ok(c.easy.notes.length < c.normal.notes.length);
  }
});
test('a higher note is never in a lane left of a lower one (within a phrase)', () => {
  for (const c of CH) for (const lv of ['easy', 'normal']) {
    const barLen = c.ts[0] * 4 / c.ts[1], phrase = barLen * 2 * (barLen < 2 ? 2 : 1), mel = c[lv].notes.filter(n => !n[4]);
    for (const a of mel) for (const b of mel) if (Math.floor(a[0] / phrase + 1e-9) === Math.floor(b[0] / phrase + 1e-9) && a[2] < b[2]) assert.ok(a[1] <= b[1], `${c.id} ${lv} ${a} ${b}`);
  }
});
test('notes stay playable: never two in one lane closer than the Good window allows to tell apart', () => {
  for (const c of CH) for (const lv of ['easy', 'normal']) {
    const ns = notesOf(c, lv), last = {};
    for (const n of ns) { if (last[n.lane] !== undefined) assert.ok(n.t - last[n.lane] >= .085 - 1e-9, `${c.id} ${lv} ${n.t}`); last[n.lane] = n.end || n.t; }
    if (lv === 'easy') for (let i = 1; i < ns.length; i++) assert.ok(ns[i].t - ns[i - 1].t >= .36 - 1e-9, c.id + ' easy gap');
  }
});
test('backing: drums and bass cover the song and line up with the beat grid', () => {
  for (const c of CH) {
    assert.ok(c.drums.length > 20 && c.bass.length > 10);
    for (const [b] of c.drums) assert.ok(b >= 0 && b <= c.beats && Math.abs(b * 4 - Math.round(b * 4)) < 1e-6, c.id + ' drum ' + b);
    for (const [b, p, d] of c.bass) assert.ok(b >= 0 && b + d <= c.beats + 1e-6 && p >= 28 && p <= 64, c.id + ' bass');
  }
});
test('tempo map: beat <-> time round trip, with tempo changes', () => {
  const tm = tempoMap([[0, 120], [8, 60], [12, 180]]);
  assert.equal(tm.time(8), 4); assert.equal(tm.time(12), 8); assert.ok(Math.abs(tm.time(15) - 9) < 1e-9);
  for (let b = -2; b < 30; b += .37) assert.ok(Math.abs(tm.beat(tm.time(b)) - b) < 1e-9);
});
test('judging windows: Perfect within 45 ms, Good within 90 ms, otherwise nothing', () => {
  assert.equal(PERFECT, .045); assert.equal(GOOD, .09);
  for (const s of [1, -1]) {
    assert.equal(judge(0), 'P'); assert.equal(judge(s * .045), 'P'); assert.equal(judge(s * .0451), 'G');
    assert.equal(judge(s * .09), 'G'); assert.equal(judge(s * .0901), null); assert.equal(judge(s * .5), null);
  }
});
test('matching presses: the earliest waiting note in the lane; late notes become misses', () => {
  const notes = [{ t: 1, lane: 0 }, { t: 1.088, lane: 0 }, { t: 1.5, lane: 2 }];
  const m = new Matcher(notes);
  assert.equal(m.press(1, 1), null, 'wrong lane');
  assert.equal(m.press(0, 1.01).note, notes[0]);
  assert.equal(m.press(0, 1.09).note, notes[1]);
  assert.equal(m.press(0, 1.1), null, 'both used');
  assert.deepEqual(m.expire(1.58), [], 'the window is still open at +80 ms');
  assert.deepEqual(m.expire(1.6), [notes[2]]);
  assert.equal(m.press(2, 1.6), null, 'a missed note cannot be hit afterwards');
});
test('multiplier: x1, then up one every 10 in a row, at most x4; a miss resets it', () => {
  const s = new Scorer(100, true), seen = [];
  for (let i = 0; i < 45; i++) { s.hit('P'); seen.push(s.mult); }
  assert.deepEqual([seen[0], seen[8], seen[9], seen[18], seen[19], seen[28], seen[29], seen[44]], [1, 1, 2, 2, 3, 3, 4, 4]);
  s.miss(); assert.equal(s.mult, 1); assert.equal(s.streak, 0); assert.equal(s.best, 45);
  const t = new Scorer(10, true); t.hit('P'); assert.equal(t.score, 50); t.hit('G'); assert.equal(t.score, 80);
  for (let i = 0; i < 8; i++) t.hit('P'); t.hit('P'); assert.equal(t.score, 80 + 8 * 50 + 100, 'the 11th in a row scores double');
});
test('rock meter: Normal can fail, Easy never does; stars follow accuracy', () => {
  const n = new Scorer(100, true), e = new Scorer(100, false);
  for (let i = 0; i < 30; i++) { n.miss(); e.miss(); }
  assert.ok(n.failed); assert.ok(!e.failed); assert.ok(e.meter > 0);
  const before = n.score; n.hit('P'); assert.equal(n.score, before, 'nothing counts after failing');
  const p = new Scorer(10, false); for (let i = 0; i < 10; i++) p.hit('P'); assert.equal(p.stars, 5); assert.equal(p.accuracy, 100);
  const q = new Scorer(10, false); for (let i = 0; i < 5; i++) q.hit('P'); for (let i = 0; i < 5; i++) q.miss(); assert.equal(q.stars, 1);
  const r = new Scorer(10, false); for (let i = 0; i < 10; i++) r.hit('G'); assert.equal(r.accuracy, 75); assert.equal(r.stars, 2);
  const st = new Scorer(10, true); st.hit('P'); st.stray(); assert.equal(st.streak, 0); const ez = new Scorer(10, false); ez.hit('P'); ez.stray(); assert.equal(ez.streak, 1);
});
test('pause and resume never make the song clock drift', () => {
  const r = rng(5);
  for (let trial = 0; trial < 200; trial++) {
    const c = new Clock(); let at = 10 + r() * 5, played = 0, rewound = 0; c.begin(at, 2); played = -2;
    for (let k = 0; k < 20; k++) {
      const run = r() * 3; at += run; played += run;
      assert.ok(Math.abs(c.now(at) - played) < 1e-9);
      c.pause(at); const gap = r() * 10; at += gap; assert.ok(Math.abs(c.now(at) - played) < 1e-9, 'the clock stands still while paused');
      const pre = r() < .5 ? 0 : 1.5; c.resume(at, pre); played -= pre; rewound += pre;
      assert.ok(Math.abs(c.now(at) - played) < 1e-9);
    }
    assert.ok(Math.abs(c.now(at) + rewound - (c.now(at) + rewound)) < 1e-9);
  }
});

test('the bonus song: public domain, charted like the others, and hidden until everything in the room is found', () => {
  const b = CH[6];
  assert.equal(b.id, 'jinglebells'); assert.equal(b.bonus, true); assert.equal(b.level, 'Bonus');
  assert.ok(CH.every(c => c.year < 1900), 'every tune was published before 1900 (public domain)');
  assert.ok(CH.slice(0, 6).every(c => !c.bonus), 'only the seventh is a bonus');
  assert.ok(b.seconds > 45 && b.seconds < 120, 'a full-length song: ' + b.seconds);
  assert.ok(b.normal.notes.length > b.easy.notes.length && b.easy.notes.length >= 40);
  assert.deepEqual(visibleSongs(CH, false), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(visibleSongs(CH, true), [0, 1, 2, 3, 4, 5, 6]);
});

const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ''} ${a} vs ${b}`);
/* a stand-in AudioContext (test/fake-audio.mjs): what gets started, stopped and connected, and what each gain does over time */
test('quitting stops all audio, including sounds scheduled for later', () => {
  const ac = fakeAC({ time: 5 }), A = makeAudio(ac);
  A.pluck(64, 5.1, 2); A.thunk(5.2); for (const k of ['k', 's', 'h', 'o', 'c']) A.drum(k, 6); A.bass(40, 7, 1); A.pad(9, 1, 8, 2); A.click(9);
  assert.ok(A.live.size > 10);
  A.stopAll();
  assert.equal(A.live.size, 0);
  for (const s of ac.sources) { assert.notEqual(s.started, null); assert.equal(s.stopAt, 0, 'stopped now, not later'); assert.equal(s.out.size, 0, 'and disconnected'); }
  A.close(); assert.ok([...ac.nodes].every(n => !n.out.has(ac.destination)), 'nothing is connected to the speakers');
});
test("all of the game's sound goes through the output it is given (the site's master volume), never straight to the speakers", () => {
  const ac = fakeAC({ time: 5 }), out = ac.createGain(), A = makeAudio(ac, out);
  A.pluck(64, 5.1); A.drum('k', 5.2); A.click(5.3);
  assert.ok(ac.nodes.some(n => n.out.has(out)), 'something feeds the master');
  assert.ok(ac.nodes.every(n => n === out || !n.out.has(ac.destination)), 'nothing but the master reaches the speakers');
});
test('every sound fades to silence by the time it stops, with automation a browser accepts', () => {
  const ac = fakeAC({ time: 5 }), A = makeAudio(ac);
  A.pluck(64, 5.1); A.pluck(52, 5.1, 1.2, .7); A.thunk(5.2); for (const k of ['k', 's', 'h', 'o', 'c']) A.drum(k, 6, .8); A.bass(40, 7, 1); A.pad(9, 1, 8, 2); A.pad(2, 0, 8, 2); A.click(9); A.click(9.5, true);
  assert.deepEqual(ac.errors.map(e => e.message), [], 'nothing a browser would refuse');
  let n = 0;
  for (const h of A.live) for (const g of h.nodes.filter(x => x.gain && !x.frequency)) {   // the gain nodes (a filter has a gain too)
    n++; const end = h.src.stopAt, peak = Math.max(...[0, .25, .5, .75].map(u => g.gain.at(h.src.started + (end - h.src.started) * u)));
    assert.ok(peak > .001, 'it makes a sound');
    assert.ok(g.gain.at(end) <= .0015, `silent when its source stops (${g.gain.at(end)} at ${end})`);
  }
  assert.ok(n >= 12, 'every kind of sound was checked: ' + n);
});
test('a held note let go early fades out in about 60 ms and stops just after, never with a jump', () => {
  const ac = fakeAC({ time: 5 }), A = makeAudio(ac), h = A.pluck(64, 5.1, 1.5), g = h.h.nodes[0].gain;
  ac.currentTime = 5.6; h.stop(5.6);
  assert.deepEqual(ac.errors.map(e => e.message), []);
  near(g.at(5.6), .55, .01, 'still at full level when let go');
  assert.ok(g.at(5.63) > .2 && g.at(5.63) < .35, 'half way down 30 ms later: ' + g.at(5.63));
  assert.equal(g.at(5.66), 0); near(h.h.src.stopAt, 5.68, 1e-9, 'the source stops once it is silent');
});
test('volume and mute glide (a 20 ms time constant), never jump', () => {
  const ac = fakeAC({ time: 5 }), out = ac.createGain(), A = makeAudio(ac, out), master = ac.nodes.find(n => n.out.has(out));
  near(master.gain.at(5), .6, 1e-9);
  A.volume(.3, false); assert.ok(master.gain.at(5.005) > .5, 'no jump'); near(master.gain.at(5.2), .3, 1e-3);
  ac.currentTime = 6; A.volume(.3, true); assert.ok(master.gain.at(6.005) > .2, 'mute: no jump either'); near(master.gain.at(6.2), 0, 1e-3);
});
test('the plucked string is in tune (Karplus-Strong with a fractional delay)', () => {
  for (const m of [40, 52, 64, 76, 86]) {
    const sr = 22050, x = ksBuffer(sr, freqOf(m), .6), f = freqOf(m);
    // where the fundamental's energy peaks: a fine DFT scan around the expected pitch, +-60 cents
    let bestV = -1, bestC = 0;
    for (let c = -60; c <= 60; c += 1) { const ff = f * Math.pow(2, c / 1200); let re = 0, im = 0; for (let i = 1500; i < 12000; i++) { const w = 2 * Math.PI * ff * i / sr; re += x[i] * Math.cos(w); im += x[i] * Math.sin(w); } if (re * re + im * im > bestV) { bestV = re * re + im * im; bestC = c; } }
    assert.ok(Math.abs(bestC) <= 5, m + ': ' + bestC + ' cents');
  }
});

/* ------------------------------------------------------------ mobile-fixes: the menu, the settings and the accessibility modes */
import { PALETTES, LANE_SHAPES, laneColors, laneOrder, DEFAULT_KEYS, laneForKey, keyName, travelTime, backOf, countWord, SPEEDS } from '../play/guitar-core.js';
test('colour modes: each palette changes the lane colours, has five distinct colours, and every lane has its own shape', () => {
  const std = laneColors('standard');
  for (const m of ['deuteranopia', 'protanopia', 'tritanopia', 'contrast']) {
    const c = laneColors(m); assert.equal(c.length, 5); assert.equal(new Set(c).size, 5, m + ' colours are distinct');
    assert.notDeepEqual(c, std, m + ' differs from standard');
  }
  assert.equal(new Set(LANE_SHAPES).size, 5, 'five different shapes'); assert.deepEqual(laneColors('nope'), std);
});
test('left-handed order mirrors the lanes; keys follow screen positions; 1-5 work too', () => {
  assert.deepEqual(laneOrder(5, false), [0, 1, 2, 3, 4]); assert.deepEqual(laneOrder(5, true), [4, 3, 2, 1, 0]); assert.deepEqual(laneOrder(3, true), [2, 1, 0]);
  assert.equal(laneForKey('KeyA', DEFAULT_KEYS, 5, false), 0); assert.equal(laneForKey('KeyA', DEFAULT_KEYS, 5, true), 4);
  assert.equal(laneForKey('Digit2', DEFAULT_KEYS, 5, false), 1); assert.equal(laneForKey('KeyG', DEFAULT_KEYS, 4, false), undefined, 'no fifth lane on a 4-lane chart');
  const remap = ['KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote']; assert.equal(laneForKey('KeyL', remap, 5, false), 2); assert.equal(laneForKey('KeyA', remap, 5, false), undefined);
  assert.equal(keyName('KeyA'), 'A'); assert.equal(keyName('Digit3'), '3'); assert.equal(keyName('Semicolon'), ';'); assert.equal(keyName('ArrowLeft'), '←');
});
test('slower note speeds give more time; Esc goes back one level', () => {
  assert.ok(travelTime('easy', 'slow') > travelTime('easy', 'normal')); assert.ok(travelTime('normal', 'practice') > travelTime('normal', 'slow'));
  assert.equal(travelTime('easy'), 1.9); assert.ok(SPEEDS.practice > SPEEDS.slow);
  assert.equal(backOf('how', 'first'), null, 'the first How to play: Esc puts the guitar back'); assert.equal(backOf('how', 'menu'), 'menu');
  assert.equal(backOf('settings', 'menu'), 'menu'); assert.equal(backOf('settings', 'pause'), 'pause'); assert.equal(backOf('cal'), 'settings');
  assert.equal(backOf('menu'), null); assert.equal(backOf('results'), 'menu');
  assert.equal(countWord(6), 'Six'); assert.equal(countWord(7), 'Seven'); assert.equal(countWord(12), '12');
});
