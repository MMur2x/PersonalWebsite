/* The record player's rules, with no DOM, audio or WebGL, so they can be tested (test/records.test.mjs).
   - RECORDS: the crate (six records and a bonus one). Every recording is public domain or CC0 (see CREDITS.md).
   - the tonearm: where the needle is for a given arm angle, and the angle <-> time mapping over the real groove area
   - Deck: the player's state machine (choose, play, pause, next, previous, seek, the end of a record, 33 / 45)
   - MusicLock: only one music source at a time (the guitar game and the record player)
   - keyAction: what a key does while the record player is open (nothing anywhere else). */

export const RECORDS = [
  { id: 'clairdelune', title: 'Clair de lune', composer: 'Claude Debussy', year: 1890, about: true, performer: 'Wright Brass, U.S. Air Force Band of Flight', seconds: 235.7, art: 'moon', colors: ['#2f4a7a', '#f2e6cf', '#eeb26a'] },
  { id: 'gymnopedie', title: 'Gymnopédie No. 1', composer: 'Erik Satie', year: 1888, performer: 'Robin Alciatore, piano (Musopen)', seconds: 180.5, art: 'columns', colors: ['#c98f3c', '#f7efe2', '#5a3d22'] },
  { id: 'nocturne', title: 'Nocturne in E-flat, Op. 9 No. 2', composer: 'Frédéric Chopin', year: 1832, performer: 'Frank Lévy, piano (Musopen)', seconds: 269.1, art: 'stars', colors: ['#1f2a3d', '#f2e6cf', '#e9c79a'] },
  { id: 'cello', title: 'Cello Suite No. 1: Prélude', composer: 'J. S. Bach', year: 1720, about: true, performer: 'Chris, cello (Wikimedia Commons user Fopseh)', seconds: 154.7, art: 'waves', colors: ['#8a2f3a', '#f4e4d0', '#eeb26a'] },
  { id: 'moonlight', title: 'Moonlight Sonata: Adagio sostenuto', composer: 'Ludwig van Beethoven', year: 1801, performer: 'Paul Pitman, piano (Musopen)', seconds: 331.5, art: 'fullmoon', colors: ['#24303a', '#e8dcc4', '#9fb4c2'] },
  { id: 'aria', title: 'Goldberg Variations: Aria', composer: 'J. S. Bach', year: 1741, performer: 'Kimiko Ishizaka, piano (Open Goldberg Variations)', seconds: 298.0, art: 'steps', colors: ['#3d5a4a', '#f3ecdd', '#d9a55a'] },
  { id: 'entertainer', title: 'The Entertainer', composer: 'Scott Joplin', year: 1902, performer: 'Piano roll (Frog Legs: Ragtime Era Favorites)', seconds: 152.8, art: 'rag', colors: ['#b4692a', '#fff4e2', '#241d16'], bonus: true }
];
export function visibleRecords(list, unlocked) { return list.map((r, i) => i).filter(i => !list[i].bonus || unlocked); }
export const yearText = r => (r.about ? 'c. ' : '') + r.year;
export function fmtTime(s) { s = Math.max(0, Math.floor(s + 1e-6)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

/* ---------------------------------------------------------------- speed: 33 1/3 or 45 rpm. 45 plays the record faster and
   higher (playbackRate with preservesPitch off), as on a real turntable. */
export const RPM = { 33: 100 / 3, 45: 45 };
export function rateFor(speed) { return speed === 45 ? RPM[45] / RPM[33] : 1; }
export function spinPeriod(speed) { return 60 / RPM[speed === 45 ? 45 : 33]; }   // seconds per turn: 1.8 at 33 1/3

/* ---------------------------------------------------------------- the tonearm
   Measured from the model (three.js metres, looking down the y axis, the record player by the wardrobe):
   pivot: the arm's bearing; spindle: the record's centre; needle: the stylus with the arm at its modelled angle (0).
   Turning the arm by a (radians, about +y, as three.js turns it) swings the needle around the pivot. */
export const ARM = { pivot: [6.435, .262], spindle: [6.23, .40], needle: [6.2093, .314], rOut: .146, rIn: .062, rRest: .184 };
export function needleAt(a, G = ARM) {   // where the needle is (x, z) with the arm turned by a
  const dx = G.needle[0] - G.pivot[0], dz = G.needle[1] - G.pivot[1], c = Math.cos(a), s = Math.sin(a);
  return [G.pivot[0] + dx * c + dz * s, G.pivot[1] - dx * s + dz * c];
}
export function radiusAt(a, G = ARM) { const p = needleAt(a, G); return Math.hypot(p[0] - G.spindle[0], p[1] - G.spindle[1]); }
// the arm angle that puts the needle r from the spindle, on the outer side of the record (the radius falls as the angle grows)
export function angleForRadius(r, G = ARM) {
  let lo = -1.2, hi = .3;   // radiusAt(lo) is far outside the record, radiusAt(hi) near the spindle
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (radiusAt(m, G) > r) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// the groove runs at constant pitch, so at a steady speed the needle moves inwards at a steady rate: radius is linear in time
export function radiusForTime(t, dur, G = ARM) { const u = dur > 0 ? Math.min(1, Math.max(0, t / dur)) : 0; return G.rOut - (G.rOut - G.rIn) * u; }
export function timeForRadius(r, dur, G = ARM) { return Math.min(1, Math.max(0, (G.rOut - r) / (G.rOut - G.rIn))) * dur; }
export function armAngleFor(t, dur, G = ARM) { return angleForRadius(radiusForTime(t, dur, G), G); }
export function timeForArmAngle(a, dur, G = ARM) { return timeForRadius(radiusAt(a, G), dur, G); }
export const ARM_REST = () => angleForRadius(ARM.rRest);
// the angle that points the needle at a spot on the turntable (x, z): dragging the arm follows the pointer along its arc
export function angleToward(x, z, G = ARM) {
  const want = Math.atan2(-(z - G.pivot[1]), x - G.pivot[0]), base = Math.atan2(-(G.needle[1] - G.pivot[1]), G.needle[0] - G.pivot[0]);
  let a = want - base; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a;
}

/* one music source at a time: the lock lives in lib/core.js (the room holds the one instance) */
export { MusicLock } from '../lib/core.js';

/* ---------------------------------------------------------------- the deck: what the record player is doing
   states: 'empty' (no record chosen), 'cue' (the arm is on its way to the groove), 'play', 'pause' (arm up, platter stopping),
   'seek' (the arm is held over the record), 'end' (the record ran out: the arm goes back to its rest).
   env: { sound(v), audio: { load(rec), play(fromT), pause(), seek(t), rate(r), fadeOut(), fadeIn() }, locked(), now() }
   Every change goes through here, so the UI, the keys and the tests all see the same rules. */
export class Deck {
  constructor(env, list = RECORDS) {
    this.env = env; this.list = list; this.idx = -1; this.state = 'empty'; this.t = 0; this.speed = 33;
    this.playAll = true; this.wasPlaying = false;
  }
  get record() { return this.idx >= 0 ? this.list[this.idx] : null; }
  get dur() { const r = this.record; return r ? (this.realDur || r.seconds) : 0; }
  playable() { return visibleRecords(this.list, !!(this.env.locked && !this.env.locked())); }
  choose(i) {
    const rec = this.list[i]; if (!rec) return false;
    if (rec.bonus && this.env.locked && this.env.locked()) return false;   // the bonus record: find everything first
    this.idx = i; this.t = 0; this.realDur = 0; this.speed = 33; this.env.audio.rate(rateFor(33));   // a new record always starts at 33
    this.env.audio.load(rec); return this.play(0);
  }
  play(from) {
    if (!this.record) return false;
    this.env.sound(true);   // pressing play switches the site's sound on (the speaker button shows it)
    if (from !== undefined) this.t = from;
    if (this.t >= this.dur - .05) this.t = 0;
    this.state = 'cue'; this.env.audio.play(this.t); return true;
  }
  cued() { if (this.state === 'cue') this.state = 'play'; }   // the needle is down: the music is playing
  pause() { if (this.state !== 'play' && this.state !== 'cue') return false; this.state = 'pause'; this.env.audio.pause(); return true; }
  toggle() { if (!this.record) return this.choose(this.playable()[0]); return this.state === 'play' || this.state === 'cue' ? this.pause() : this.play(); }
  step(d) {   // next (+1) / previous (-1) in the crate (only records you can play); previous restarts the record if you are past 3 s
    const ids = this.playable(); if (!ids.length) return false;
    if (d < 0 && this.record && this.t > 3) { this.seek(0); return true; }
    const k = ids.indexOf(this.idx), n = k < 0 ? 0 : (k + d + ids.length) % ids.length;
    return this.choose(ids[n]);
  }
  next() { return this.step(1); }
  prev() { return this.step(-1); }
  hold() { if (!this.record) return false; this.wasPlaying = this.state === 'play' || this.state === 'cue'; this.state = 'seek'; this.env.audio.fadeOut(); return true; }   // the arm is lifted by hand
  seek(t, drop = true) {
    if (!this.record) return false;
    this.t = Math.max(0, Math.min(this.dur - .05, t)); this.env.audio.seek(this.t);
    if (drop && this.state === 'seek') { if (this.wasPlaying) { this.state = 'play'; this.env.audio.fadeIn(); } else this.state = 'pause'; }
    return true;
  }
  tick(t) { this.t = t; }   // the audio clock
  ended() {   // the record ran out: the arm goes back; with Play all on, the next one starts (the bonus one only once unlocked)
    if (!this.record) return null;
    this.state = 'end'; this.t = this.dur;
    if (!this.playAll) return null;
    const ids = this.playable(), k = ids.indexOf(this.idx);
    if (k < 0 || k >= ids.length - 1) return null;   // the last record in the crate: the crate is done
    return ids[k + 1];
  }
  setSpeed(s) { this.speed = s === 45 ? 45 : 33; this.env.audio.rate(rateFor(this.speed)); return this.speed; }
  stop() { if (this.state === 'empty') return; this.state = 'end'; this.env.audio.pause(); }
  get playing() { return this.state === 'play' || this.state === 'cue'; }
}

/* ---------------------------------------------------------------- keys, only while the record player is open
   screen: 'how' | 'crate' | 'player'. Returns an action name or null (null: the key is not the record player's). */
export function keyAction(e, open, screen) {
  if (!open) return null;
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key, c = e.code || '';
  if (k === 'Escape') return 'back';
  if (screen === 'how') return null;
  if (c === 'Space' || k === ' ') return 'toggle';
  if (c === 'KeyN') return 'next';
  if (c === 'KeyP') return 'prev';
  if (k === 'ArrowLeft') return 'back10';
  if (k === 'ArrowRight') return 'fwd10';
  if (c === 'Digit3' || c === 'Numpad3') return 'speed33';
  if (c === 'Digit4' || c === 'Numpad4') return 'speed45';
  return null;
}
/* Esc: one level back (player -> crate -> put it back). null: put it back. */
export function backOf(screen) { return ({ player: 'crate', crate: null, how: null })[screen] ?? null; }
