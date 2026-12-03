// node play/make-charts.mjs  (from tools/room-site): songs.src.js -> play/charts/<id>.json
// Lanes follow the melody: within each phrase a higher note is never left of a lower one. Easy keeps the stronger,
// slower notes on 3-4 lanes; Normal plays the whole tune on 5 lanes and adds two-note chords and held notes.
import { SONGS } from './songs.src.js';
import { tempoMap, checkChart } from './guitar-core.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(s) { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('bad pitch ' + s); return 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); }
function chordOf(s, tr) { const m = /^([A-G])([#b]?)(m?)$/.exec(s.trim()); if (!m) throw new Error('bad chord ' + s); return { root: ((NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + tr) % 12 + 12) % 12, minor: !!m[3] }; }
const r3 = x => Math.round(x * 1000) / 1000;

export function build(song) {
  const barLen = song.ts[0] * 4 / song.ts[1];
  const mel = [], chords = [], partStarts = []; let beat = 0;
  for (const f of song.form) {
    const [name, tr] = Array.isArray(f) ? f : [f, 0], [mtxt, ctxt] = song.parts[name];
    if (!mtxt) throw new Error(song.id + ': no part ' + name);
    const bars = mtxt.split('|'), cbars = ctxt.split('|');
    if (bars.length !== cbars.length) throw new Error(song.id + ' ' + name + ': ' + bars.length + ' bars of tune, ' + cbars.length + ' of chords');
    partStarts.push(beat);
    bars.forEach((bar, bi) => {
      const toks = bar.trim().split(/\s+/); let at = 0, len;
      for (const tok of toks) {
        const [p, d] = tok.split(':'); len = +d; if (!(len > 0)) throw new Error(song.id + ': bad length ' + tok);
        if (p !== 'r') mel.push({ b: r3(beat + at), p: midi(p) + tr, len });
        at += len;
      }
      // a bar must be full, except a pickup bar at the very start
      const pickup = beat === 0 && bi === 0 && song.form.indexOf(f) === 0 && name === 'P';
      if (Math.abs(at - barLen) > 1e-6 && !pickup) throw new Error(song.id + ' ' + name + ' bar ' + (bi + 1) + ': ' + at + ' beats, not ' + barLen);
      const halves = cbars[bi].trim().split('/');
      halves.forEach((c, hi) => chords.push({ b: r3(beat + hi * at / halves.length), len: at / halves.length, ...chordOf(c, tr) }));
      beat += at;
    });
  }
  const beats = r3(beat), tm = tempoMap(song.tempo.map(([bar, bpm]) => [bar * barLen, bpm]));
  const tempo = song.tempo.map(([bar, bpm]) => [r3(bar * barLen), bpm]);
  const lo = Math.min(...mel.map(n => n.p)), hi = Math.max(...mel.map(n => n.p));
  const phraseLen = barLen * (song.chordEvery || 2) * (barLen < 2 ? 2 : 1);

  function lanesFor(notes, n) {   // pitch -> lane, phrase by phrase
    const out = new Map(); const groups = new Map();
    for (const x of notes) { const g = Math.floor(x.b / phraseLen + 1e-9); (groups.get(g) || groups.set(g, []).get(g)).push(x); }
    for (const g of groups.values()) {
      const ps = [...new Set(g.map(x => x.p))].sort((a, b) => a - b), k = ps.length, mean = g.reduce((s, x) => s + x.p, 0) / g.length;
      const off = k <= n ? Math.round((n - k) * (hi > lo ? (mean - lo) / (hi - lo) : .5)) : 0;
      for (const x of g) { const r = ps.indexOf(x.p); out.set(x, k <= n ? off + r : Math.floor(r * n / k)); }
    }
    return out;
  }
  const secs = x => tm.time(x.b + x.len) - tm.time(x.b);
  function thin(minGap, strongFirst) {   // keep notes at least minGap seconds apart, preferring notes on the beat
    const keep = []; let last = -1e9;
    for (let i = 0; i < mel.length; i++) {
      const x = mel[i], t = tm.time(x.b); if (t - last < minGap) continue;
      if (strongFirst && x.b % 1 !== 0) {   // an off-beat note gives way to an on-beat one coming soon
        const nx = mel[i + 1]; if (nx && nx.b % 1 === 0 && tm.time(nx.b) - last >= minGap && tm.time(nx.b) - t < minGap) continue;
      }
      keep.push(x); last = t;
    }
    return keep;
  }
  // Easy: 3-4 lanes, single notes, no held notes
  const easyNotes = thin(.36, true), eL = lanesFor(easyNotes, song.easyLanes);
  const easy = { lanes: song.easyLanes, notes: easyNotes.map(x => [x.b, eL.get(x), x.p, 0]) };
  // Normal: 5 lanes, the whole tune (only notes closer than 85 ms merge), held notes, chords on strong downbeats
  const normNotes = thin(.085, false), nL = lanesFor(normNotes, 5), notes = [];
  for (const x of normNotes) {
    const lane = nL.get(x), held = x.len >= 1 && secs(x) >= .85 ? r3(x.len - .25) : 0;
    notes.push([x.b, lane, x.p, held]);
    const down = Math.abs(x.b / barLen - Math.round(x.b / barLen)) < 1e-6;
    if (down && x.len >= .5 && x.b > 0) {   // a two-note chord: a fourth below to the left, or a fifth above to the right
      if (lane >= 2) notes.push([x.b, lane - 2, x.p - 5, held, 1]); else notes.push([x.b, lane + 2, x.p + 7, held, 1]);
    }
  }
  notes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const normal = { lanes: 5, notes };

  // backing: bass follows the chords, drums by style
  const bass = [], drums = [], pad = [];
  const B = c => 40 + ((c.root - 4 + 12) % 12);   // roots between E2 and D#3
  for (const c of chords) {
    const r = B(c), fifth = r + 7, third = r + (c.minor ? 3 : 4), sixth = r + 9, L = c.len;
    const put = (o, p, d) => { if (o < L - 1e-6) bass.push([r3(c.b + o), p, r3(Math.min(d, L - o))]); };
    switch (song.bass) {
      case 'two': put(0, r, 1.8); put(2, fifth - 12 < 33 ? fifth : fifth - 12, 1.8); break;
      case 'walk': [r, third, fifth, sixth].forEach((p, i) => put(i, p, .9)); break;
      case 'six8': put(0, r, 1.3); put(1.5, fifth - 12 < 33 ? fifth : fifth - 12, 1.3); break;
      case 'one': put(0, r, L * .9); break;
      case 'drive': for (let o = 0; o < L; o += .5) put(o, (o * 2) % 4 === 3 ? fifth - 12 : r, .4); break;
      case 'galop': for (let o = 0; o < L; o += .5) put(o, o % 1 ? fifth - 12 : r, .35); break;
    }
    if (song.pad) pad.push([c.b, c.root, c.minor ? 1 : 0, c.len]);
  }
  const DR = {   // [offset, kind]: k kick, s snare, h hat, o open hat
    rock: [[0, 'k'], [1, 's'], [2, 'k'], [3, 's'], ...[0, .5, 1, 1.5, 2, 2.5, 3, 3.5].map(o => [o, 'h'])],
    march: [[0, 'k'], [1, 's'], [2, 'k'], [3, 's'], [3.5, 's'], ...[0, 1, 2, 3].map(o => [o, 'h'])],
    six8: [[0, 'k'], [1.5, 's'], ...[0, .5, 1, 1.5, 2, 2.5].map(o => [o, 'h'])],
    waltz38: [[0, 'k'], [.5, 'h'], [1, 'h']],
    drive: [[0, 'k'], [1, 'k'], [1, 's'], [2, 'k'], [3, 'k'], [3, 's'], ...[.5, 1.5, 2.5, 3.5].map(o => [o, 'o']), ...[0, 1, 2, 3].map(o => [o, 'h'])],
    galop: [[0, 'k'], [1, 's'], [1.75, 's'], [.5, 'h'], [1.5, 'h']]
  }[song.drums];
  for (let b = 0; b < beats - 1e-6; b += barLen) {
    if (b === 0 && song.form[0] === 'P') continue;   // no drums under the pickup
    for (const [o, k] of DR) if (b + o < beats - 1e-6) drums.push([r3(b + o), k]);
  }
  for (const s of partStarts) if (s > 0 && s < beats - 1e-6) drums.push([s, 'c']);
  drums.push([r3(Math.max(0, beats - barLen)), 'c']);
  drums.sort((a, b) => a[0] - b[0]);

  const chart = {
    id: song.id, title: song.title, composer: song.composer, year: song.year, level: song.level, stars: song.stars, ts: song.ts,
    tempo, beats, seconds: r3(tm.time(beats)), easy, normal, bass, drums, pad, ...(song.bonus ? { bonus: true } : {})
  };
  const err = checkChart(chart); if (err.length) throw new Error(song.id + ': ' + err.slice(0, 5).join('; '));
  return chart;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(dirname(fileURLToPath(import.meta.url)), 'charts'); mkdirSync(out, { recursive: true });
  for (const s of SONGS) {
    const c = build(s); writeFileSync(join(out, s.id + '.json'), JSON.stringify(c));
    console.log(s.id.padEnd(14), (c.seconds.toFixed(0) + 's').padStart(5), 'easy', String(c.easy.notes.length).padStart(4), 'normal', String(c.normal.notes.length).padStart(4),
      'held', c.normal.notes.filter(n => n[3] > 0).length, 'chords', c.normal.notes.filter(n => n[4]).length);
  }
}
