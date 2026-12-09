// node --test test/   (from tools/room-site)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSfx } from '../lib/sfx.js';
import { fakeAC } from './fake-audio.mjs';

const NAMES = ['click', 'drawer', 'tick', 'purr', 'chime'];
function rig(on) {
  let made = 0; const ac = fakeAC({ time: 5 }), out = ac.createGain();
  const sfx = makeSfx({ audio: () => { made++; return ac; }, out: () => out, on: () => on });
  return { sfx, ac, out, made: () => made };
}

test('sound off: no AudioContext is asked for and nothing is scheduled', () => {
  const r = rig(false);
  NAMES.forEach(n => r.sfx[n](true));
  assert.equal(r.made(), 0);
  assert.equal(r.ac.sources.length, 0);
});

test('sound on: every sound starts and stops itself shortly, through the master output only, quietly', () => {
  for (const n of NAMES) {
    const r = rig(true); r.sfx[n](n === 'chime' ? 3 : false);
    assert.ok(r.ac.sources.length > 0, n + ' scheduled nothing');
    for (const s of r.ac.sources) { assert.ok(s.started >= 5, n + ' started in the past'); assert.ok(s.stopAt > s.started && s.stopAt - 5 < 1.5, n + ' must stop itself within 1.5 s'); }
    assert.equal(r.ac.errors.length, 0, n + ': ' + r.ac.errors.join(', '));
    // nothing goes straight to the speakers: only into the site's master gain
    assert.ok(!r.ac.nodes.some(x => x.out.has(r.ac.destination)), n + ' bypassed the master gain');
    const peaks = r.ac.nodes.filter(x => x.gain && x !== r.out && x.gain.events).flatMap(x => x.gain.events.map(e => e.v));
    assert.ok(peaks.length && Math.max(...peaks) <= .08, n + ' is louder than .08 (' + Math.max(...peaks) + ')');
  }
});

test('the noise buffer is made once per AudioContext', () => {
  const r = rig(true); r.sfx.click(); r.sfx.drawer(true); r.sfx.purr();
  const bufs = new Set(r.ac.sources.filter(s => s.buffer).map(s => s.buffer));
  assert.equal(bufs.size, 1);
});
