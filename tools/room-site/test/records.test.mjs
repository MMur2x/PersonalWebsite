// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync, readFileSync } from 'node:fs';
import { RECORDS, visibleRecords, fmtTime, rateFor, spinPeriod, ARM, radiusAt, angleForRadius, armAngleFor, timeForArmAngle, needleAt, angleToward, Deck, keyAction, backOf, MusicLock } from '../play/records-core.js';

const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ''} ${a} vs ${b}`);
function fakeEnv(locked = true) {
  const log = [], sound = { on: false };
  const env = {
    log, sound: v => { log.push('sound:' + v); sound.on = !!v; }, locked: () => locked, soundState: sound,
    audio: { load: r => log.push('load:' + r.id), play: t => log.push('play:' + t), pause: () => log.push('pause'), seek: t => log.push('seek:' + t), rate: r => log.push('rate:' + r), fadeOut: () => log.push('fadeOut'), fadeIn: () => log.push('fadeIn') }
  };
  return env;
}

test('the crate: six records and a locked bonus one, none of them a guitar song, every file there and under ~3.4 MB', () => {
  assert.equal(RECORDS.length, 7);
  assert.equal(RECORDS.filter(r => r.bonus).length, 1);
  assert.ok(RECORDS[6].bonus);
  const guitar = ['ode', 'saints', 'greensleeves', 'elise', 'mountainking', 'williamtell', 'jinglebells'];
  for (const r of RECORDS) {
    assert.ok(!guitar.includes(r.id), r.id);
    const f = new URL('../../../assets/audio/records/' + r.id + '.mp3', import.meta.url);
    assert.ok(existsSync(f), r.id + '.mp3');
    assert.ok(statSync(f).size < 3.4e6, r.id + ' size');
    for (const k of ['title', 'composer', 'performer']) assert.ok(r[k] && r[k].length > 2, r.id + ' ' + k);
    assert.equal(r.colors.length, 3);
  }
  const credits = readFileSync(new URL('../../../CREDITS.md', import.meta.url), 'utf8');
  for (const r of RECORDS) assert.ok(credits.includes(r.id + '.mp3'), 'CREDITS.md lists ' + r.id);
});

test('the bonus record is locked until everything is found', () => {
  assert.deepEqual(visibleRecords(RECORDS, false), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(visibleRecords(RECORDS, true), [0, 1, 2, 3, 4, 5, 6]);
  const env = fakeEnv(true), d = new Deck(env);
  assert.equal(d.choose(6), false, 'locked');
  assert.equal(d.record, null);
  const env2 = fakeEnv(false), d2 = new Deck(env2);
  assert.equal(d2.choose(6), true);
  assert.equal(d2.record.id, 'entertainer');
});

test('tonearm: the model pose, the lead-in, the middle and the run-out', () => {
  near(radiusAt(0), .0885, .0005, 'modelled pose');
  near(radiusAt(-25 * Math.PI / 180), .1875, .002, '-25 deg');
  // start: the needle on the lead-in (just inside the edge of a 30 cm... here 30 cm-scale model record, r .15)
  const dur = 200, a0 = armAngleFor(0, dur), aM = armAngleFor(dur / 2, dur), a1 = armAngleFor(dur, dur);
  near(radiusAt(a0), ARM.rOut, 1e-6, 'start'); near(radiusAt(a1), ARM.rIn, 1e-6, 'end'); near(radiusAt(aM), (ARM.rOut + ARM.rIn) / 2, 1e-6, 'middle');
  assert.ok(a0 < aM && aM < a1, 'the arm swings inwards as the record plays');
  near(a0 * 180 / Math.PI, -14.4, .8, 'lead-in angle'); near(a1 * 180 / Math.PI, 7, 1, 'run-out angle');
  // and back: angle -> time
  for (const t of [0, 1, 37.5, 100, 163, 199.9, 200]) near(timeForArmAngle(armAngleFor(t, dur), dur), t, 1e-3, 't=' + t);
  near(timeForArmAngle(-.8, dur), 0, 0, 'outside the record: the start'); near(timeForArmAngle(.3, dur), dur, 0, 'past the run-out: the end');
  // dragging: pointing at where the needle is gives back the same angle
  for (const a of [-.4, -.2, 0, .1]) { const p = needleAt(a); near(angleToward(p[0], p[1]), a, 1e-9, 'drag ' + a); }
  // the rest sits beyond the record's edge (the needle never lands on the record at rest)
  assert.ok(radiusAt(angleForRadius(ARM.rRest)) > .15 + .02);
});

test('33 1/3 and 45: one turn every 1.8 s at 33, faster and higher at 45 (playbackRate, pitch not kept)', () => {
  near(spinPeriod(33), 1.8, 1e-9); near(spinPeriod(45), 60 / 45, 1e-9);
  assert.equal(rateFor(33), 1); near(rateFor(45), 1.35, 1e-9);
  const env = fakeEnv(), d = new Deck(env); d.choose(0);
  assert.equal(d.setSpeed(45), 45); near(+env.log[env.log.length - 1].slice(5), 1.35, 1e-9);
  assert.equal(d.setSpeed(33), 33); assert.equal(env.log[env.log.length - 1], 'rate:1');
  d.setSpeed(45); d.choose(1); assert.equal(d.speed, 33, 'a new record starts at 33');
  const src = readFileSync(new URL('../play/records-audio.js', import.meta.url), 'utf8');
  assert.match(src, /preservesPitch = false/);
});

test('play, pause, next, previous, seeking with the arm held', () => {
  const env = fakeEnv(), d = new Deck(env);
  assert.equal(d.state, 'empty');
  d.choose(2); assert.equal(d.record.id, 'nocturne'); assert.equal(d.state, 'cue'); assert.deepEqual(env.log.slice(-2), ['sound:true', 'play:0']);
  d.cued(); assert.equal(d.state, 'play'); assert.ok(d.playing);
  d.tick(42); d.pause(); assert.equal(d.state, 'pause'); assert.equal(env.log[env.log.length - 1], 'pause');
  d.toggle(); assert.equal(d.state, 'cue'); assert.equal(env.log[env.log.length - 1], 'play:42', 'carries on where it paused');
  d.cued(); d.next(); assert.equal(d.record.id, 'cello');
  d.tick(1); d.prev(); assert.equal(d.record.id, 'nocturne', 'previous within 3 s: the record before');
  d.cued(); d.tick(50); d.prev(); assert.equal(d.record.id, 'nocturne', 'previous after 3 s: back to the start'); assert.equal(d.t, 0);
  d.choose(5); d.cued(); d.next(); assert.equal(d.record.id, 'clairdelune', 'next wraps round (bonus locked)');
  d.prev(); assert.equal(d.record.id, 'aria');
  // the arm lifted by hand: the music fades, then comes back where it is dropped
  d.cued(); d.hold(); assert.equal(d.state, 'seek'); assert.equal(env.log[env.log.length - 1], 'fadeOut');
  d.seek(120, false); assert.equal(d.state, 'seek'); d.seek(120); assert.equal(d.state, 'play'); assert.equal(env.log[env.log.length - 1], 'fadeIn'); assert.equal(d.t, 120);
  d.pause(); d.hold(); d.seek(10); assert.equal(d.state, 'pause', 'dropped while paused: stays paused');
});

test('the end of a record: Play all goes on to the next one (not past the last); One record stops', () => {
  const env = fakeEnv(), d = new Deck(env);
  d.choose(0); d.cued(); assert.equal(d.ended(), 1); assert.equal(d.state, 'end');
  d.choose(5); d.cued(); assert.equal(d.ended(), null, 'the last record (the bonus one is locked)');
  const d2 = new Deck(fakeEnv(false)); d2.choose(5); d2.cued(); assert.equal(d2.ended(), 6, 'unlocked: the bonus record is next');
  d.playAll = false; d.choose(1); d.cued(); assert.equal(d.ended(), null);
  d.play(); assert.equal(d.t, 0, 'Play after the end starts it again');
});

test('sound: pressing Play switches the site sound on; nothing is played before then', () => {
  const env = fakeEnv(), d = new Deck(env);
  assert.equal(env.soundState.on, false); assert.deepEqual(env.log, []);
  d.choose(3); assert.equal(env.soundState.on, true);
  assert.ok(env.log.indexOf('sound:true') < env.log.indexOf('play:0'));
});

test('one music source at a time: a guitar song pauses the record, which carries on afterwards', () => {
  const L = new MusicLock();
  assert.equal(L.claim('records'), null);
  assert.equal(L.claim('guitar'), 'records', 'the record is paused');
  assert.equal(L.release('guitar'), 'records', 'and resumes when the guitar is put back');
  assert.equal(L.cur, 'records');
  assert.equal(L.claim('records'), null);
  assert.equal(L.release('records'), null);
  // a record started while the guitar plays stops the guitar
  L.claim('guitar'); assert.equal(L.claim('records'), 'guitar');
  L.release('records'); L.release('guitar');
  // the record paused by its own button first: nothing to resume
  L.claim('records'); L.release('records'); L.claim('guitar'); assert.equal(L.release('guitar'), null);
  // the room uses the same lock (one instance)
  const room = readFileSync(new URL('../room.src.js', import.meta.url), 'utf8'), gtr = readFileSync(new URL('../play/guitar.js', import.meta.url), 'utf8');
  assert.match(room, /new MusicLock\(\)/); assert.match(gtr, /ctx\.music\.claim/); assert.match(gtr, /ctx\.music\.release/);
});

test('keys: only while the record player is open, and never the walking keys elsewhere', () => {
  const k = (key, code, extra) => Object.assign({ key, code }, extra || {});
  for (const e of [k(' ', 'Space'), k('n', 'KeyN'), k('p', 'KeyP'), k('ArrowLeft', 'ArrowLeft'), k('3', 'Digit3'), k('Escape', 'Escape'), k('w', 'KeyW')]) assert.equal(keyAction(e, false, 'player'), null, 'closed: ' + e.code);
  assert.equal(keyAction(k(' ', 'Space'), true, 'player'), 'toggle');
  assert.equal(keyAction(k('n', 'KeyN'), true, 'player'), 'next');
  assert.equal(keyAction(k('p', 'KeyP'), true, 'crate'), 'prev');
  assert.equal(keyAction(k('ArrowLeft', 'ArrowLeft'), true, 'player'), 'back10');
  assert.equal(keyAction(k('ArrowRight', 'ArrowRight'), true, 'player'), 'fwd10');
  assert.equal(keyAction(k('3', 'Digit3'), true, 'player'), 'speed33');
  assert.equal(keyAction(k('4', 'Digit4'), true, 'player'), 'speed45');
  assert.equal(keyAction(k('Escape', 'Escape'), true, 'player'), 'back');
  assert.equal(keyAction(k(' ', 'Space'), true, 'how'), null, 'the How to use card: only Esc');
  assert.equal(keyAction(k('n', 'KeyN', { ctrlKey: true }), true, 'player'), null, 'browser shortcuts are left alone');
  for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']) assert.equal(keyAction(k(c.slice(3).toLowerCase(), c), true, 'player'), null, c + ' is not a record player key');
  assert.equal(backOf('player'), 'crate'); assert.equal(backOf('crate'), null);
});

test('volume: the default plays the files as they are; full volume never clips a -1 dBFS peak', async () => {
  const { volGain } = await import('../play/records-audio.js');
  near(volGain(.8), 1, 1e-9); assert.equal(volGain(0), 0);
  assert.ok(volGain(1) * Math.pow(10, -1 / 20) < 1, 'peak under 0 dBFS at full volume');
  for (let v = 0; v < 1; v += .05) assert.ok(volGain(v + .05) > volGain(v), 'always louder as it goes up');
});

test('fades: quick changes (pause then play within the fade) never leave the music stuck silent', async () => {
  const { makeRecordAudio } = await import('../play/records-audio.js');
  // a fake Web Audio with the one rule that matters: a value curve may not overlap another automation event
  let now = 0; const mkParam = v => { const p = { value: v, ev: [], cancelAndHoldAtTime(t) { p.value = p.at(t); p.ev = []; }, cancelScheduledValues(t) { p.ev = p.ev.filter(e => e.t0 < t); },
      at(t) { for (const e of p.ev) if (t >= e.t0 && t <= e.t1) return e.c[Math.min(e.c.length - 1, Math.floor((t - e.t0) / (e.t1 - e.t0) * (e.c.length - 1)))]; const done = p.ev.filter(e => e.t1 < t).pop(); return done ? done.c[done.c.length - 1] : p.value; },
      setValueCurveAtTime(c, t, d) { if (p.ev.some(e => t < e.t1 && t + d > e.t0)) throw new Error('NotSupportedError: overlap'); p.ev.push({ t0: t, t1: t + d, c: Array.from(c) }); },
      setValueAtTime(x, t) { p.ev.push({ t0: t, t1: t, c: [x] }); }, linearRampToValueAtTime(x, t) { p.ev.push({ t0: now, t1: t, c: [p.value, x] }); }, setTargetAtTime(x) { p.value = x; } }; return p; };
  let hold = true; const mkP = v => { const p = mkParam(v); if (!hold) delete p.cancelAndHoldAtTime; return p; };   // Firefox has no cancelAndHoldAtTime
  const node = () => ({ connect() {}, disconnect() {}, gain: mkP(1), frequency: mkParam(1), Q: mkParam(1), type: '' });
  const ac = { get currentTime() { return now; }, sampleRate: 8000, createGain: node, createBiquadFilter: node, createMediaElementSource: node, destination: {},
    createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: () => Object.assign(node(), { start() {}, stop() {} }) };
  const g0 = globalThis.Audio; globalThis.Audio = class { constructor() { this.paused = true; this.currentTime = 0; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } load() {} };
  try {
   for (const h of [true, false]) {
    hold = h; now = 0; const A = makeRecordAudio(ac, {});
    const lv = () => A.__fade.at(now);
    A.load({ id: 'aria' }); A.drop(0, 0); now = .05; A.lift(); now = .4;   // Pause while it is still fading in
    assert.ok(lv() < .01, 'paused mid fade-in: silent, ' + lv());
    A.drop(1, 0); now = .45; A.fadeOut(); now = .48; A.fadeIn(); now = .9;   // Play, then the arm lifted and dropped at once
    assert.ok(lv() > .99, 'back at full level: ' + lv());
    A.fadeOut(); now = .93; A.lift(); now = 1.3; assert.ok(lv() < .01, 'lifted: silent, ' + lv());
   }
   // a seek in the moment between the needle landing and the music starting is kept
   { hold = true; now = 0; const A = makeRecordAudio(ac, {}); A.load({ id: 'aria' }); A.drop(0, .06); A.seek(120); await new Promise(r => setTimeout(r, 90)); assert.equal(A.el.currentTime, 120, 'the seek wins over the start position'); }
  } finally { globalThis.Audio = g0; }
});

test('time labels', () => { assert.equal(fmtTime(0), '0:00'); assert.equal(fmtTime(65.9), '1:05'); assert.equal(fmtTime(331.5), '5:31'); });
