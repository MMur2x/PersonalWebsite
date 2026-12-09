// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { foundTracker, progressMeter, soundMaster } from '../lib/core.js';

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
const site = readFileSync(new URL('../../../assets/js/site.js', import.meta.url), 'utf8');

test('the found total is the number of spots on the page (not a fixed number), and the Projects board is ONE of them', () => {
  const spots = [...html.matchAll(/data-spot="([a-z0-9]+)"/g)].map(m => m[1]);
  const counted = [...new Set(spots)].filter(k => k !== 'frames');   // the wall's far-off dot only points at the five frames
  assert.ok(counted.includes('projects'));
  for (const k of ['pin1', 'pin2', 'pin3', 'pin4']) assert.ok(!counted.includes(k), 'the pinned cards are not spots of their own: ' + k);
  assert.equal(counted.length, 19);   // back to 19: the board counts once, its cards are not separate spots
  const f = foundTracker(counted); assert.equal(f.total, 19);
  assert.ok(!/foundT">(18|23)</.test(html), 'the page does not hard-code an old total');
  assert.ok(/<li>19 things to find/.test(html), 'the This Portfolio card says 19');
  assert.ok(/window\.MRFound/.test(site) && /\(spotKeys\)/.test(site), 'site.js builds its tracker from the spots');
});
test('the pinboard: four card buttons after the drawer, out of the tab order until room.js shows them; no pin entries in DETAIL', () => {
  const cards = [...html.matchAll(/<button class="boardcard" type="button" data-card="(\d)" tabindex="-1" aria-label="([^"]+)"/g)];
  assert.deepEqual(cards.map(m => +m[1]), [0, 1, 2, 3]);
  cards.forEach(m => assert.match(m[2], /^Pinned card \d: /));
  assert.ok(html.indexOf('id="boardCards"') > html.indexOf('id="drawer"') && html.indexOf('id="boardCards"') < html.indexOf('id="dock"'), 'Tab goes from the drawer to the cards');
  assert.ok(!/pin1: \{ pin:/.test(site), 'no per-pin drawer entries');
  assert.ok(/Room\.board\(key === 'projects'\)/.test(site) && /Room\.board\(false\)/.test(site), 'cards on only while the Projects drawer is open');
});
test('finding everything: the reward fires once, on the last new spot; repeats and unknown spots do nothing', () => {
  const f = foundTracker(['a', 'b', 'c']);
  assert.deepEqual(f.mark('a'), { newly: true, complete: false, count: 1, total: 3 });
  assert.equal(f.mark('a').newly, false, 'looking twice counts once');
  assert.equal(f.mark('zz').newly, false);
  assert.equal(f.mark('b').complete, false);
  const last = f.mark('c'); assert.ok(last.newly && last.complete); assert.equal(last.count, 3);
  assert.equal(f.mark('c').complete, false, 'only once');
  assert.deepEqual(f.missing(), []);
  f.reset(); assert.equal(f.count, 0, 'a new visit starts at 0'); assert.deepEqual(f.missing(), ['a', 'b', 'c']);
  f.mark('a'); f.mark('b'); assert.equal(f.mark('c').complete, true, 'and can be completed again after a reset');
});
test('the loading bar never goes backwards, never sits at 99 once done, and reaches exactly 100', () => {
  const m = progressMeter({ glb: 6e6, night: 2e6 });
  const seen = [m.value()];
  // the server's Content-Length is bigger than expected: the weight grows, the shown value must not drop
  seen.push(m.update('glb', 3e6, 0)); seen.push(m.update('glb', 3.1e6, 9e6)); seen.push(m.update('glb', 9e6, 9e6));
  seen.push(m.update('night', 1e6, 0)); seen.push(m.update('night', 5e5, 0));   // a smaller report later is ignored
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], seen.join(' '));
  assert.ok(m.value() < 100, 'not done until every part is');
  m.done('glb'); assert.ok(m.value() < 100);
  m.done('night'); assert.equal(m.value(), 100); assert.ok(m.complete());
  // random reports: always monotonic, 0..100
  let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let trial = 0; trial < 200; trial++) {
    const q = progressMeter({ a: 1 + rnd() * 1e7, b: 1 + rnd() * 1e6, c: 1 + rnd() * 1e6 }); let last = 0;
    for (let k = 0; k < 40; k++) {
      const part = 'abc'[Math.floor(rnd() * 3)], v = rnd() < .1 ? q.done(part) : q.update(part, rnd() * 2e7, rnd() < .5 ? rnd() * 2e7 : 0);
      assert.ok(v >= last && v >= 0 && v <= 100); if (v === 100) assert.ok(q.complete()); last = v;
    }
  }
});

function fakeAC() {
  const P = v => ({ value: v, t: [], setTargetAtTime(x) { this.value = x; this.t.push(x); }, cancelScheduledValues() {} });
  const dest = { out: new Set() };
  return { made: 0, currentTime: 1, state: 'suspended', resumed: 0, resume() { this.resumed++; this.state = 'running'; }, destination: dest,
    createGain() { return { gain: P(1), out: new Set(), connect(d) { this.out.add(d); } }; } };
}
test('sound: off by default, made only when first asked for, and one master switch mutes everything', () => {
  let made = 0, ac = null; const S = soundMaster(() => { made++; ac = fakeAC(); return ac; });
  assert.equal(S.on, false); assert.equal(made, 0, 'no AudioContext until something asks (after a click)');
  const out = S.output(); assert.equal(made, 1); assert.equal(out.gain.value, 0, 'the master starts silent');
  assert.ok(out.out.has(ac.destination)); assert.equal(ac.resumed, 1);
  S.output(); assert.equal(made, 1, 'one context for the whole site');
  const heard = []; S.listen(v => heard.push(v));
  S.set(true); assert.equal(out.gain.value, 1); S.set(true); S.set(false); assert.equal(out.gain.value, 0);
  assert.deepEqual(heard, [true, false], 'the button hears each change once');
  const T = soundMaster(() => fakeAC()); T.set(true); assert.equal(T.output().gain.value, 1, 'switched on before the first sound: starts on');
});
