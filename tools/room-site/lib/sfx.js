/* ---------------------------------------------------------------- small synthesized sounds (game-audio skill: Web Audio only, no files)
   Short, quiet one-shots for things that made no sound before: the cube's turns, the pinboard drawer, a pet option being
   picked, Osiris purring when you click it, the guitar game's multiplier going up. Every one:
   - goes through the site's one master gain (out()), so the speaker button and mute work as for every other sound;
   - is skipped entirely while sound is off (on() false): no AudioContext is made and nothing is scheduled;
   - is well under the music (peaks .03-.08; the records play at .8 and the guitar's band at .55);
   - is cheap: a few nodes that stop themselves, and one shared noise buffer per AudioContext.
   makeSfx({ audio, out, on }): audio() returns the shared AudioContext (made on the first click, tap or key), out() the master gain,
   on() whether sound is on. */
export function makeSfx(c) {
  let noise = null;
  function ready() {
    if (!c.on()) return null;
    let a; try { a = c.audio(); } catch (e) { return null; }
    const o = a && c.out(); if (!a || !o) return null;
    if (!noise || noise.sampleRate !== a.sampleRate) {   // one second of white noise, made once
      noise = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noise.getChannelData(0); let s = 12345;
      for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
    }
    return { a, o, t: a.currentTime + .01 };
  }
  // a burst of filtered noise with a fast attack and an exponential fall
  function burst(A, { at = 0, dur, type = 'bandpass', f, q = 1, peak, sweep }) {
    const s = A.a.createBufferSource(), fl = A.a.createBiquadFilter(), g = A.a.createGain(), t = A.t + at;
    s.buffer = noise; s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (sweep) fl.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(.006, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(A.o); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  }
  // a soft sine note
  function tone(A, { at = 0, f, dur, peak, type = 'sine' }) {
    const o = A.a.createOscillator(), g = A.a.createGain(), t = A.t + at;
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.o); o.start(t); o.stop(t + dur + .02);
  }
  return {
    /** the cube: one layer clicking into place (plastic on plastic) */
    click() {
      const A = ready(); if (!A) return;
      burst(A, { dur: .028, f: 3400, q: 2.2, peak: .05 });
      burst(A, { at: .018, dur: .035, f: 1900, q: 1.6, peak: .03 });
    },
    /** the pinboard's drawer: a soft wooden slide, and a small knock as it closes */
    drawer(open) {
      const A = ready(); if (!A) return;
      burst(A, { dur: .26, type: 'lowpass', f: open ? 500 : 1200, sweep: open ? 1300 : 450, q: .7, peak: .035 });
      if (!open) burst(A, { at: .22, dur: .09, type: 'lowpass', f: 220, q: .8, peak: .07 });
    },
    /** a picker option chosen: a quiet wooden tick */
    tick() {
      const A = ready(); if (!A) return;
      tone(A, { f: 1180, dur: .05, peak: .03, type: 'triangle' });
      burst(A, { dur: .02, f: 2600, q: 3, peak: .015 });
    },
    /** Osiris, clicked: a short, gentle purr (quieter and shorter than the one a new cat arrives with) */
    purr() {
      const A = ready(); if (!A) return;
      const dur = 1.1, s = A.a.createBufferSource(), lp = A.a.createBiquadFilter(), am = A.a.createGain(), lfo = A.a.createOscillator(), depth = A.a.createGain(), g = A.a.createGain(), t = A.t;
      s.buffer = noise; s.loop = true; lp.type = 'lowpass'; lp.frequency.value = 340;
      lfo.frequency.value = 25; depth.gain.value = .45; am.gain.value = .55; lfo.connect(depth); depth.connect(am.gain);   // the purr's flutter
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(.07, t + .18); g.gain.setValueAtTime(.07, t + dur - .35); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.connect(lp); lp.connect(am); am.connect(g); g.connect(A.o);
      s.start(t); lfo.start(t); s.stop(t + dur + .02); lfo.stop(t + dur + .02);
    },
    /** the guitar game: the multiplier went up (x2, x3, x4): two quick soft notes, higher for each step */
    chime(level) {
      const A = ready(); if (!A) return;
      const base = 660 * Math.pow(2, (Math.max(2, Math.min(4, level)) - 2) * 2 / 12);
      tone(A, { f: base, dur: .28, peak: .035 });
      tone(A, { at: .07, f: base * 1.5, dur: .34, peak: .03 });
    }
  };
}
