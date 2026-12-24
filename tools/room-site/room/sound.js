  // room/sound.js: the master sound gain. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* sound: everything (the doors' creak, the guitar game) goes through one master gain, off until you switch it on with the
     speaker button or start a song. The AudioContext is made on the first click, tap or key that needs it, never before.
     The choice lasts for this visit only. */
  var SND = soundMaster(function () { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { return new C(); } catch (e) { return null; } });
  SND.listen(function (v) { document.dispatchEvent(new CustomEvent('room:sound', { detail: { on: v } })); });
  function audio() { return SND.context(); }
  // small one-shot sounds where there were none (lib/sfx.js): the pinboard drawer here; the cube, the pet picker and the guitar's multiplier through ctx.sfx
  var SFX = makeSfx({ audio: audio, out: function () { return SND.output(); }, on: function () { return SND.on; } });
  function creak(open) {
    if (!SND.on) return;   // muted: not even made
    var a = audio(), out = SND.output(); if (!a || !out) return;
    var sr = a.sampleRate, dur = calm ? .3 : open ? .62 : .46, n = Math.ceil(sr * dur), b = a.createBuffer(1, n, sr), x = b.getChannelData(0), ph = 0, seed = 7;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < n; i++) {   // stick-slip: a train of tiny clicks whose rate wanders as the hinge turns
      var u = i / n, rate = open ? 34 + 26 * Math.sin(u * 3.1) + 10 * Math.sin(u * 17) : 48 - 22 * u;
      ph += rate / sr; if (ph >= 1) { ph -= 1; x[i] = .5 + .5 * rnd(); }
      x[i] += (rnd() - .5) * .03; x[i] *= Math.sin(Math.PI * Math.min(1, u * 1.15));
    }
    var t = a.currentTime + .01, s = a.createBufferSource(), f1 = a.createBiquadFilter(), f2 = a.createBiquadFilter(), g = a.createGain();
    s.buffer = b; f1.type = 'bandpass'; f1.frequency.value = open ? 1250 : 1050; f1.Q.value = 7; f2.type = 'bandpass'; f2.frequency.value = 2400; f2.Q.value = 9;
    g.gain.value = .05; s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g); g.connect(out); s.start(t);
    if (!open) {   // the door meeting the frame
      var m = Math.ceil(sr * .12), kb = a.createBuffer(1, m, sr), y = kb.getChannelData(0);
      for (i = 0; i < m; i++) y[i] = (rnd() * 2 - 1) * Math.exp(-i / (sr * .018));
      var ks = a.createBufferSource(), lp = a.createBiquadFilter(), kg = a.createGain(); ks.buffer = kb; lp.type = 'lowpass'; lp.frequency.value = 260; kg.gain.value = .22;
      ks.connect(lp); lp.connect(kg); kg.connect(out); ks.start(t + (calm ? .22 : SHUT_DUR * .86));
    }
  }

