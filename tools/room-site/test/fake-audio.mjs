// A stand-in for Web Audio in node tests: enough to check what gets made, connected, started and stopped, and what each
// gain actually does over time. Every AudioParam keeps its automation events and can tell its value at any time (at(t)).
//
// It follows the rules browsers enforce, so a test fails where a browser would throw:
//   - a value curve may not overlap another automation event, and no event may fall inside a running curve (NotSupportedError)
//   - an exponential ramp may not go to 0 (RangeError); times may not be negative; a curve needs 2+ values and a duration
// Anything that breaks one of these rules is also kept in ac.errors, because sound code often wraps automation in try/catch.
//
//   import { fakeAC, withFakeAudioElement } from './fake-audio.mjs';
//   const ac = fakeAC({ time: 0, hold: true });   // hold: false leaves out cancelAndHoldAtTime (as in Firefox)
//   ac.currentTime = .5;  gainNode.gain.at(.6);  ac.nodes, ac.sources, ac.errors

export function fakeParam(now, v0 = 0, { hold = true, errors = [] } = {}) {
  const ev = [];   // { type: set | linear | exp | target | curve | hold, time, v, tc, dur, c, from }
  let base = v0;
  const key = e => e.time;   // ramps are filed by when they end, everything else by when it starts
  const curveEnd = e => e.time + e.dur;
  const fail = (Kind, msg) => { const e = new Error(msg); e.name = Kind; errors.push(e); throw e; };
  const time = t => { if (!Number.isFinite(t)) fail('TypeError', 'time is not finite: ' + t); if (t < 0) fail('RangeError', 'negative time: ' + t); return t; };
  function add(e) {
    if (e.type === 'curve') {
      const clash = ev.find(x => x.type === 'curve' ? e.time < curveEnd(x) && curveEnd(e) > x.time : x.type !== 'hold' && x.time > e.time && x.time < curveEnd(e));
      if (clash) fail('NotSupportedError', `setValueCurveAtTime(${e.time}, ${e.dur}) overlaps a ${clash.type} event at ${clash.time}`);
    } else {
      const cur = ev.find(x => x.type === 'curve' && e.time > x.time && e.time < curveEnd(x));
      if (cur) fail('NotSupportedError', `a ${e.type} event at ${e.time} falls inside the curve ${cur.time}..${curveEnd(cur)}`);
    }
    let i = ev.length; while (i > 0 && key(ev[i - 1]) > key(e)) i--;   // after any events at the same time
    ev.splice(i, 0, e);
  }
  function at(t) {
    let fn = () => base, last = null;   // the value after the latest event, and when that event left off
    for (const e of ev) {
      if (e.type === 'linear' || e.type === 'exp') {
        const t0 = last ?? e.from, a = fn(t0), b = e.v;
        if (t < e.time) {
          if (t <= t0) return fn(t);
          const u = (t - t0) / (e.time - t0);
          return e.type === 'linear' ? a + (b - a) * u : (a === 0 || a * b < 0 ? a : a * Math.pow(b / a, u));
        }
        fn = () => b; last = e.time; continue;
      }
      if (t < e.time) return fn(t);
      if (e.type === 'set' || e.type === 'hold') { const v = e.v; fn = () => v; last = e.time; }
      else if (e.type === 'target') { const s = e.time, v = fn(s), g = e.v, tc = e.tc; fn = x => (tc === 0 ? g : g + (v - g) * Math.exp(-(x - s) / tc)); last = s; }
      else if (e.type === 'curve') {
        const s = e.time, d = e.dur, c = e.c, n = c.length - 1;
        fn = x => { if (x >= s + d) return c[n]; const k = (x - s) / d * n, i = Math.floor(k); return c[i] + (c[Math.min(n, i + 1)] - c[i]) * (k - i); };
        last = s + d;
      }
    }
    return fn(t);
  }
  const p = {
    get value() { return at(now()); },
    set value(v) { if (ev.length) add({ type: 'set', time: now(), v }); else base = v; },
    get events() { return ev.map(e => ({ ...e })); },
    at,
    setValueAtTime(v, t) { add({ type: 'set', time: time(t), v }); return p; },
    linearRampToValueAtTime(v, t) { add({ type: 'linear', time: time(t), v, from: now() }); return p; },
    exponentialRampToValueAtTime(v, t) { if (v === 0) fail('RangeError', 'exponentialRampToValueAtTime: the value may not be 0'); add({ type: 'exp', time: time(t), v, from: now() }); return p; },
    setTargetAtTime(v, t, tc) { if (tc < 0) fail('RangeError', 'setTargetAtTime: negative time constant'); add({ type: 'target', time: time(t), v, tc }); return p; },
    setValueCurveAtTime(c, t, d) {
      if (!c || c.length < 2) fail('InvalidStateError', 'setValueCurveAtTime: a curve needs at least 2 values');
      if (!(d > 0)) fail('RangeError', 'setValueCurveAtTime: the duration must be positive');
      add({ type: 'curve', time: time(t), dur: d, c: Array.from(c) }); return p;
    },
    cancelScheduledValues(t) { time(t); for (let i = ev.length - 1; i >= 0; i--) if (key(ev[i]) >= t) ev.splice(i, 1); return p; }
  };
  if (hold) p.cancelAndHoldAtTime = t => {
    time(t); const v = at(t);
    for (let i = ev.length - 1; i >= 0; i--) { const e = ev[i]; if (key(e) >= t || (e.type === 'curve' && curveEnd(e) > t)) ev.splice(i, 1); }
    ev.push({ type: 'hold', time: t, v }); ev.sort((a, b) => key(a) - key(b)); return p;
  };
  return p;
}

export function fakeAC({ time = 0, sampleRate = 44100, hold = true } = {}) {
  const nodes = [], sources = [], errors = [];
  const ac = { currentTime: time, sampleRate, state: 'running', nodes, sources, errors };
  const P = v => fakeParam(() => ac.currentTime, v, { hold, errors });
  const node = (x = {}) => {
    const n = Object.assign({ out: new Set(), connect(d) { this.out.add(d); return d; }, disconnect() { this.out.clear(); } }, x);
    nodes.push(n); return n;
  };
  const src = x => {
    const s = node(Object.assign({ started: null, stopAt: undefined, onended: null, start(t = 0) { this.started = t; }, stop(t = 0) { this.stopAt = t; } }, x));
    sources.push(s); return s;
  };
  Object.assign(ac, {
    destination: node(),
    createGain: () => node({ gain: P(1) }),
    createDynamicsCompressor: () => node({ threshold: P(-24), knee: P(30), ratio: P(12), attack: P(.003), release: P(.25) }),
    createWaveShaper: () => node({ curve: null, oversample: 'none' }),
    createBiquadFilter: () => node({ type: 'lowpass', frequency: P(350), Q: P(1), gain: P(0), detune: P(0) }),
    createBufferSource: () => src({ buffer: null, loop: false, playbackRate: P(1) }),
    createOscillator: () => src({ type: 'sine', frequency: P(440), detune: P(0) }),
    createMediaElementSource: el => node({ mediaElement: el }),
    createBuffer: (ch, n, sr) => ({ length: n, sampleRate: sr, numberOfChannels: ch, data: new Float32Array(n), getChannelData() { return this.data; }, copyToChannel(a) { this.data.set(a.subarray(0, n)); } })
  });
  return ac;
}

// an <audio> element that plays nothing: new Audio() inside f() makes one of these
export class FakeAudioElement {
  constructor() { this.paused = true; this.currentTime = 0; this.src = ''; this.preload = ''; this.playbackRate = 1; this.duration = NaN; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  load() {}
}
export async function withFakeAudioElement(f) {
  const g0 = globalThis.Audio; globalThis.Audio = FakeAudioElement;
  try { return await f(); } finally { globalThis.Audio = g0; }
}
