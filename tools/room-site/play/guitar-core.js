/* The guitar game's rules, with no DOM or audio, so they can be tested (test/guitar.test.mjs).
   Times are in seconds on the song's own clock (0 = the first beat); beats are quarter notes. */

export const PERFECT = .045, GOOD = .09;
export const LANE_COLORS = ['#3fbf4f', '#e0443c', '#f2c230', '#3f7fe0', '#f08a2c'];   // green, red, yellow, blue, orange

/* tempo map: [[beat, bpm], ...] sorted by beat, first at beat 0 */
export function tempoMap(changes) {
  const segs = []; let t = 0;
  for (let i = 0; i < changes.length; i++) {
    const [b, bpm] = changes[i], next = i + 1 < changes.length ? changes[i + 1][0] : Infinity;
    segs.push({ b, bpm, t, spb: 60 / bpm }); if (next !== Infinity) t += (next - b) * 60 / bpm;
  }
  return {
    segs,
    time(beat) { if (beat < 0) return beat * segs[0].spb; let s = segs[0]; for (const x of segs) if (x.b <= beat) s = x; return s.t + (beat - s.b) * s.spb; },
    beat(time) { if (time < 0) return time / segs[0].spb; let s = segs[0]; for (const x of segs) if (x.t <= time) s = x; return s.b + (time - s.t) / s.spb; }
  };
}

/* judging: how far off a press was, with the player's calibration offset already taken out */
export function judge(diff) { const a = Math.abs(diff); return a <= PERFECT ? 'P' : a <= GOOD ? 'G' : null; }

/* the playable notes of a chart, with times: [{t, lane, pitch, end (sustain end time or 0), beat, len}] sorted by time */
export function notesOf(chart, level) {
  const tm = tempoMap(chart.tempo);
  return chart[level].notes.map(([b, lane, pitch, len], i) => ({ i, beat: b, lane, pitch, len, t: tm.time(b), end: len > 0 ? tm.time(b + len) : 0 }))
    .sort((a, b) => a.t - b.t || a.lane - b.lane);
}

/* score, streak, multiplier and the rock meter */
export class Scorer {
  constructor(total, canFail) { this.total = total; this.canFail = canFail; this.score = 0; this.streak = 0; this.best = 0; this.P = 0; this.G = 0; this.M = 0; this.meter = .5; this.failed = false; this.hold = 0; this.held = 0; }
  get mult() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }
  hit(kind) {
    if (this.failed) return;
    this.score += (kind === 'P' ? 50 : 30) * this.mult;   // at the multiplier earned so far: the 11th note in a row is the first at x2
    this.streak++; this.best = Math.max(this.best, this.streak);
    kind === 'P' ? this.P++ : this.G++; this.bump(kind === 'P' ? .025 : .015);
  }
  miss() { if (this.failed) return; this.M++; this.streak = 0; this.bump(-.08); }
  stray() { if (this.failed || !this.canFail) return; this.streak = 0; this.bump(-.03); }   // a press with nothing to play (Normal only)
  sustain(beats) { if (!this.failed) { this.hold += beats * 25 * this.mult; const whole = Math.floor(this.hold) - this.held; this.held += whole; this.score += whole; } }   // whole points only
  bump(d) { this.meter = Math.max(0, Math.min(1, this.meter + d)); if (this.canFail && this.meter <= 0) this.failed = true; else if (!this.canFail) this.meter = Math.max(.02, this.meter); }
  get judged() { return this.P + this.G + this.M; }
  get accuracy() { return this.judged ? (this.P + this.G * .75) / this.total * 100 : 0; }
  get stars() { const a = this.accuracy; return a >= 97 ? 5 : a >= 90 ? 4 : a >= 78 ? 3 : a >= 60 ? 2 : 1; }
}

/* matching presses to notes: the earliest unjudged note in that lane whose window holds the press */
export class Matcher {
  constructor(notes) { this.notes = notes; this.state = notes.map(() => 0); this.from = 0; }   // 0 waiting, 1 hit, 2 missed
  press(lane, t) {
    for (let i = this.from; i < this.notes.length; i++) {
      const n = this.notes[i]; if (n.t - t > GOOD) break;
      if (this.state[i] || n.lane !== lane) continue;
      const k = judge(t - n.t); if (k) { this.state[i] = 1; return { note: n, kind: k, diff: t - n.t }; }
    }
    return null;
  }
  expire(t) {   // notes whose window has passed unplayed: misses
    const out = [];
    for (let i = this.from; i < this.notes.length; i++) {
      const n = this.notes[i]; if (t - n.t <= GOOD) break;
      if (!this.state[i]) { this.state[i] = 2; out.push(n); }
    }
    while (this.from < this.notes.length && this.state[this.from] && t - this.notes[this.from].t > GOOD) this.from++;
    return out;
  }
}

/* the song clock: runs on the audio clock (the master), and pausing never makes it drift.
   now(audioTime) is the song position. Resuming starts a little before where you stopped (pre) so you can get ready. */
export class Clock {
  constructor() { this.start = 0; this.paused = true; this.pos = 0; }
  begin(at, lead) { this.start = at + lead; this.paused = false; this.pos = -lead; }
  now(at) { return this.paused ? this.pos : at - this.start; }
  pause(at) { if (!this.paused) { this.pos = at - this.start; this.paused = true; } }
  resume(at, pre = 0) { if (this.paused) { this.start = at - (this.pos - pre); this.paused = false; } }
}

/* the song list: the bonus song (chart.bonus) shows only once it is unlocked (everything in the room found) */
export function visibleSongs(charts, unlocked) { return charts.map((c, i) => i).filter(i => !charts[i].bonus || unlocked); }

/* checking a chart: used by the tests and by make-charts.mjs */
export function checkChart(c) {
  const err = [];
  if (!c.id || !c.title || !c.composer) err.push('missing title');
  if (!Array.isArray(c.tempo) || c.tempo[0][0] !== 0) err.push('tempo must start at beat 0');
  for (let i = 1; i < c.tempo.length; i++) if (!(c.tempo[i][0] > c.tempo[i - 1][0])) err.push('tempo changes out of order');
  for (const [, bpm] of c.tempo) if (!(bpm >= 40 && bpm <= 240)) err.push('bpm ' + bpm);
  for (const lv of ['easy', 'normal']) {
    const L = c[lv]; if (!L) { err.push('no ' + lv); continue; }
    if (lv === 'easy' && !(L.lanes >= 3 && L.lanes <= 4)) err.push('easy lanes ' + L.lanes);
    if (lv === 'normal' && L.lanes !== 5) err.push('normal lanes');
    let last = -1; const at = new Map();
    for (const n of L.notes) {
      const [b, lane, p, len] = n;
      if (!(b >= 0 && b < c.beats)) err.push(lv + ' beat out of range ' + b);
      if (!(lane >= 0 && lane < L.lanes)) err.push(lv + ' lane ' + lane);
      if (!(p >= 28 && p <= 96)) err.push(lv + ' pitch ' + p);
      if (!(len >= 0) || b + len > c.beats + 1e-6) err.push(lv + ' length ' + len);
      if (lv === 'easy' && len > 0) err.push('easy has no sustains');
      if (b < last) err.push(lv + ' not sorted'); last = b;
      const k = b.toFixed(4), s = at.get(k) || []; if (s.includes(lane)) err.push(lv + ' two notes in one lane at ' + b); s.push(lane); at.set(k, s);
      if (lv === 'easy' && s.length > 1) err.push('easy has no chords');
    }
    if (L.notes.length < 40) err.push(lv + ' too few notes');
  }
  return err;
}
