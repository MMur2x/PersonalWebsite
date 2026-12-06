/* The record player's sound. A record streams from an <audio> element (it starts playing before the whole file is here) and
   runs through Web Audio into the site's master output (the speaker button mutes it):
     <audio> -> fade (pause / seek / arm lifts) -> warmth (a gentle low-pass, with Crackle on) -> volume -> master
     crackle (faint surface noise and the odd tick, Crackle on, only while the needle is down) ----^
     needle drop (a soft thump) and the run-in hiss --------------------------------------------^
   Nothing here makes a sound until the visitor presses Play: the AudioContext is the site's, made on their first click.
   Fades are short ramps on a gain, never a jump, so pausing, seeking and changing records never click. */
const FADE = .12, WARM_HZ = 7200, OPEN_HZ = 20000, CRACKLE = .016;
// the volume slider (0-1) to a gain: the default .8 plays the files as they are (matched to the guitar within ~2 dB), and full
// volume stops at 1.12, just under 0 dBFS for the loudest peak in any file (they peak at -1 dBFS at most): never clips
export const volGain = v => (v <= .8 ? v * 1.25 : 1 + (v - .8) * .6);

export function makeRecordAudio(ac, out) {
  const el = new Audio(); el.preload = 'none'; el.crossOrigin = 'anonymous';
  try { el.preservesPitch = false; el.mozPreservesPitch = false; el.webkitPreservesPitch = false; } catch (e) {}   // 45 rpm: faster AND higher, like a real turntable
  const src = ac.createMediaElementSource(el);
  const fade = ac.createGain(); fade.gain.value = 0;
  const warm = ac.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = WARM_HZ; warm.Q.value = .5;
  const vol = ac.createGain(); vol.gain.value = volGain(.8);
  src.connect(fade); fade.connect(warm); warm.connect(vol); vol.connect(out || ac.destination);
  // surface noise: two seconds of soft hiss with random ticks, looped (made once, only when first needed)
  let noiseBuf = null, noise = null; const noiseGain = ac.createGain(); noiseGain.gain.value = 0; const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2600; nf.Q.value = .6;
  noiseGain.connect(nf); nf.connect(vol);
  function makeNoise() {
    if (noiseBuf) return noiseBuf;
    const sr = ac.sampleRate, n = sr * 2, b = ac.createBuffer(1, n, sr), d = b.getChannelData(0); let s = 12345, lp = 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < n; i++) { lp += ((rnd() * 2 - 1) - lp) * .35; d[i] = lp * .25; }
    for (let k = 0; k < 26; k++) {   // ticks and pops
      const at = Math.floor(rnd() * (n - 400)), amp = .25 + rnd() * .75, len = 30 + Math.floor(rnd() * 160);
      for (let i = 0; i < len; i++) d[at + i] += (rnd() * 2 - 1) * amp * Math.exp(-i / (len * .25));
    }
    const edge = Math.floor(sr * .01); for (let i = 0; i < edge; i++) { const g = i / edge; d[i] *= g; d[n - 1 - i] *= g; }   // the loop seam is silent
    return (noiseBuf = b);
  }
  let crackleOn = true, needle = false, wantPlay = false, pauseT = 0, srcT = 0, srcNext = null, startAt = 0;
  function setNoise(on, now) {
    const g = on && crackleOn ? CRACKLE : 0, t = now ?? ac.currentTime;
    if (g && !noise) { noise = ac.createBufferSource(); noise.buffer = makeNoise(); noise.loop = true; noise.connect(noiseGain); noise.start(); }
    noiseGain.gain.cancelScheduledValues(t); noiseGain.gain.setTargetAtTime(g, t, .08);
  }
  function ramp(to, dur) {   // an S-shaped fade (raised cosine): no corner at either end
    const g = fade.gain, t = ac.currentTime, from = g.value;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);   // also stops a fade still running (a curve can't overlap another)
    const c = new Float32Array(24); for (let i = 0; i < 24; i++) c[i] = from + (to - from) * (.5 - .5 * Math.cos(Math.PI * i / 23));
    try { g.setValueCurveAtTime(c, t + .001, dur); } catch (e) { try { g.cancelScheduledValues(0); g.value = from; g.linearRampToValueAtTime(to, t + dur); } catch (e2) { g.value = to; } }
  }
  function thump(t) {   // the needle meeting the record: a soft low knock and a breath of hiss
    const sr = ac.sampleRate, n = Math.floor(sr * .18), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0); let s = 99;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
    for (let i = 0; i < n; i++) { const u = i / sr, att = u < .006 ? .5 - .5 * Math.cos(Math.PI * u / .006) : 1; d[i] = att * (Math.sin(2 * Math.PI * 62 * u) * Math.exp(-u * 38) * .9 + rnd() * Math.exp(-u * 24) * .18); }   // a 6 ms soft attack: a knock, not a click
    const s1 = ac.createBufferSource(), g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.value = .55;
    s1.buffer = b; s1.connect(lp); lp.connect(g); g.connect(vol); s1.start(t); s1.onended = () => { try { s1.disconnect(); lp.disconnect(); g.disconnect(); } catch (e) {} };
  }
  function start() { try { if (Math.abs(el.currentTime - startAt) > .05) el.currentTime = startAt; } catch (e) {} const p = el.play(); if (p && p.catch) p.catch(() => {}); ramp(1, FADE); }
  const A = {
    el, ac,
    // a new record: the one playing fades out first and only then is taken off (changing src mid-wave would click)
    load(rec, base) {
      const sounding = !el.paused && fade.gain.value > .001; wantPlay = false; needle = false; ramp(0, FADE); setNoise(false); clearTimeout(pauseT); clearTimeout(srcT);
      srcNext = (base || '') + 'assets/audio/records/' + rec.id + '.mp3?v=1';
      const put = () => { const u = srcNext; srcNext = null; if (!u) return; el.src = u; el.preload = 'auto'; el.load(); if (wantPlay) start(); };
      if (sounding) srcT = setTimeout(put, FADE * 1000 + 30); else put();
    },
    // the needle goes down: a thump, a moment of run-in crackle, then the music fades in (fromT seconds into the record)
    drop(fromT, lead) {
      wantPlay = true; needle = true; const t = ac.currentTime;
      if (lead > 0) { thump(t); setNoise(true, t); }
      startAt = fromT; if (!srcNext) { try { if (Math.abs(el.currentTime - fromT) > .05) el.currentTime = fromT; } catch (e) {} }
      const go = () => { if (!wantPlay) return; if (srcNext) return; start(); ramp(1, lead > 0 ? .5 : FADE); };   // (a record still being swapped starts when it is on)
      if (lead > 0) setTimeout(go, lead * 1000); else go();
    },
    lift() { wantPlay = false; needle = false; ramp(0, FADE); setNoise(false); clearTimeout(pauseT); pauseT = setTimeout(() => { if (!wantPlay) el.pause(); }, FADE * 1000 + 40); },   // fades out, then pauses: no click
    fadeOut() { ramp(0, FADE); setNoise(false); },   // the arm is held up by hand: the music fades while you hold it
    fadeIn() { ramp(1, FADE * 1.5); setNoise(needle); },
    seek(t) { startAt = t; if (!srcNext) { try { el.currentTime = t; } catch (e) {} } },   // also where a record about to start starts from
    rate(r) { el.playbackRate = r; },
    time: () => el.currentTime || 0,
    duration: () => (isFinite(el.duration) ? el.duration : 0),
    volume(v) { vol.gain.setTargetAtTime(volGain(v), ac.currentTime, .03); },
    crackle(on) { crackleOn = on; warm.frequency.setTargetAtTime(on ? WARM_HZ : OPEN_HZ, ac.currentTime, .05); setNoise(needle); },
    stop() { wantPlay = false; needle = false; ramp(0, FADE); setNoise(false); clearTimeout(pauseT); pauseT = setTimeout(() => el.pause(), FADE * 1000 + 40); },   // a record being swapped in still goes on (silently), so Play works after
    get needle() { return needle; },
    get __fade() { return fade.gain; },   // for the tests
    close() { A.stop(); try { if (noise) noise.stop(); } catch (e) {} }
  };
  return A;
}
