/* All the guitar game's sound, made with Web Audio (no sound files).
   Guitar: Karplus-Strong plucked strings (a burst of noise circulating in a tuned, slightly lossy delay line), warm, with
   a little drive. Backing: synthesized kick, snare and hats, a bass following the chords and, for some songs, a soft pad,
   all lower in the mix. Every source is tracked so stopAll() really silences everything. */
const KS_RATE = 22050, KS_LEN = 1.9;   // the strings are rendered at a lower rate: a warm tone does not need the top octave

export function ksBuffer(sr, freq, secs, bright = .5, seed = 1) {   // returns a Float32Array of one plucked note
  // loop delay = N samples - half a sample (averaging with the sample after) + the allpass's fraction (kept in 0.1..1.1, stable)
  const n = Math.ceil(sr * secs), out = new Float32Array(n), P = sr / freq; let N = Math.max(2, Math.floor(P + .5)), frac = P + .5 - N;
  if (frac < .1 && N > 2) { N--; frac += 1; }
  const C = (1 - frac) / (1 + frac), buf = new Float32Array(N);
  let s = seed >>> 0 || 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
  let prev = 0; for (let i = 0; i < buf.length; i++) { const r = rnd(); prev = prev + (r - prev) * (.35 + bright * .5); buf[i] = prev; }   // a softened burst (pick, not wire brush)
  const t60 = Math.max(.9, 3.2 - Math.max(0, freq - 80) / 420), g = Math.pow(.001, 1 / (t60 * freq));
  let idx = 0, ap = 0, apIn = 0;
  for (let i = 0; i < n; i++) {
    const a = buf[idx], b = buf[(idx + 1) % buf.length], avg = (a + b) * .5 * g;
    const y = C * avg + apIn - C * ap; apIn = avg; ap = y;   // first-order allpass: the fractional part of the delay, so every note is in tune
    out[i] = a; buf[idx] = y; idx = (idx + 1) % buf.length;
  }
  let m = 0; for (let i = 0; i < Math.min(n, 2000); i++) m = Math.max(m, Math.abs(out[i]));
  const k = m > 0 ? .8 / m : 1; for (let i = 0; i < n; i++) out[i] *= k;
  const fade = Math.floor(sr * .05); for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}
export const freqOf = m => 440 * Math.pow(2, (m - 69) / 12);

export function makeAudio(ac, out) {   // out: where it all goes (the site's master volume); the speakers if none
  const live = new Set(), cache = new Map();
  const master = ac.createGain(); master.gain.value = .6; master.connect(out || ac.destination);
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = .004; comp.release.value = .2; comp.connect(master);
  const band = ac.createGain(); band.gain.value = .55; band.connect(comp);   // the backing, under the guitar
  // the guitar: light drive, then a warm low-pass and a touch of body
  const gtr = ac.createGain(); gtr.gain.value = .9;
  const drive = ac.createWaveShaper(), curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); } drive.curve = curve; drive.oversample = '2x';
  const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3400; tone.Q.value = .5;
  const body = ac.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 180; body.gain.value = 3; body.Q.value = 1;
  const gOut = ac.createGain(); gOut.gain.value = .5;
  gtr.connect(drive); drive.connect(tone); tone.connect(body); body.connect(gOut); gOut.connect(comp);
  let noise = null; function noiseBuf() { if (!noise) { noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); let s = 9; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 4294967296 * 2 - 1; } } return noise; }

  function track(src, stopAt, ...nodes) {
    const h = { src, nodes }; live.add(h);
    src.onended = () => { live.delete(h); try { src.disconnect(); nodes.forEach(n => n.disconnect()); } catch (e) {} };
    if (stopAt !== undefined) src.stop(stopAt);
    return h;
  }
  function env(g, t, peak, a, d, sus, end, rel) {   // attack, decay to a sustain level, release
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus, t + a, d / 3); g.gain.setValueAtTime(peak * sus, Math.max(t + a, end)); g.gain.linearRampToValueAtTime(0, end + rel);
  }
  function string(m, bright) {
    const key = m + ':' + bright; let b = cache.get(key);
    if (!b) { b = ac.createBuffer(1, Math.ceil(KS_RATE * KS_LEN), KS_RATE); b.copyToChannel(ksBuffer(KS_RATE, freqOf(m), KS_LEN, bright, m * 7 + 3), 0); cache.set(key, b); }
    return b;
  }
  return {
    ctx: ac, live,
    prepare(pitches) { for (const p of pitches) string(p, .5); },
    volume(v, mute) { master.gain.setTargetAtTime(mute ? 0 : v, ac.currentTime, .02); },
    pluck(m, t, hold = 0, vel = 1) {   // a note; hold > 0 keeps it ringing until stop() (a held note)
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = string(m, .5);
      const len = hold > 0 ? Math.min(KS_LEN - .05, hold + .3) : 1.2;
      g.gain.setValueAtTime(.55 * vel, t); g.gain.setValueAtTime(.55 * vel, t + len - .15); g.gain.linearRampToValueAtTime(0, t + len);
      s.connect(g); g.connect(gtr); s.start(t); const h = track(s, t + len, g);
      return { stop(at) { try { g.gain.cancelScheduledValues(at); g.gain.setValueAtTime(g.gain.value, at); g.gain.linearRampToValueAtTime(0, at + .06); s.stop(at + .08); } catch (e) {} }, h };
    },
    thunk(t) {   // a dead, muted string: what a wrong or missed note sounds like
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf();
      f.type = 'bandpass'; f.frequency.value = 170; f.Q.value = 2.2;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + .11);
      s.connect(f); f.connect(g); g.connect(gtr); s.start(t, Math.random() * .5); track(s, t + .13, f, g);
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(98, t); o.frequency.exponentialRampToValueAtTime(70, t + .08);
      og.gain.setValueAtTime(.25, t); og.gain.exponentialRampToValueAtTime(.001, t + .09); o.connect(og); og.connect(gtr); o.start(t); track(o, t + .1, og);
    },
    drum(k, t, vel = 1) {
      if (k === 'k') {
        const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
        g.gain.setValueAtTime(.95 * vel, t); g.gain.exponentialRampToValueAtTime(.001, t + .32); o.connect(g); g.connect(band); o.start(t); track(o, t + .34, g);
      } else {
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf();
        const P = { s: [1400, .42, .17, 'highpass'], h: [7600, .13, .045, 'highpass'], o: [7000, .1, .16, 'highpass'], c: [4200, .17, 1.3, 'highpass'] }[k];
        f.type = P[3]; f.frequency.value = P[0]; g.gain.setValueAtTime(P[1] * vel, t); g.gain.exponentialRampToValueAtTime(.001, t + P[2]);
        s.connect(f); f.connect(g); g.connect(band); s.start(t, Math.random() * .4); track(s, t + P[2] + .02, f, g);
        if (k === 's') { const o = ac.createOscillator(), og = ac.createGain(); o.type = 'triangle'; o.frequency.value = 185; og.gain.setValueAtTime(.22 * vel, t); og.gain.exponentialRampToValueAtTime(.001, t + .09); o.connect(og); og.connect(band); o.start(t); track(o, t + .1, og); }
      }
    },
    bass(m, t, d) {
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = freqOf(m);
      f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(420, t + .15); f.Q.value = 1.2;
      env(g, t, .34, .008, .25, .65, t + d, .07); o.connect(f); f.connect(g); g.connect(band); o.start(t); track(o, t + d + .1, f, g);
    },
    pad(root, minor, t, d) {   // a quiet held chord, two slightly detuned voices per note
      const f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 1100; env(g, t, .05, .25, .4, .85, t + d - .05, .3); f.connect(g); g.connect(band);
      const base = 57 + ((root - 9 + 12) % 12) - (root > 3 && root < 9 ? 12 : 0);
      let first = true;
      for (const iv of [0, minor ? 3 : 4, 7]) for (const det of [-6, 6]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freqOf(base + iv); o.detune.value = det; o.connect(f); o.start(t); track(o, t + d + .35, ...(first ? [f, g] : [])); first = false; }
    },
    click(t, accent) {
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = accent ? 1760 : 1320;
      g.gain.setValueAtTime(.32, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g); g.connect(master); o.start(t); track(o, t + .06, g);
    },
    stopAll() {   // everything stops now, including sounds scheduled for later
      for (const h of [...live]) { try { h.src.stop(0); } catch (e) {} try { h.src.disconnect(); h.nodes.forEach(n => n.disconnect()); } catch (e) {} live.delete(h); }
    },
    close() { this.stopAll(); try { master.disconnect(); } catch (e) {} }
  };
}
