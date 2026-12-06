/* Small pieces of the site's logic with no DOM or WebGL in them, so the tests can check them (test/core.test.mjs).
   room.src.js bundles the progress meter and the sound master; found.js (for site.js) is built from foundTracker. */

/* ---------------------------------------------------------------- what you have found in the room
   keys: every spot that counts (the room's hotspots, minus any that only point at others). The total is their number,
   so adding a spot to the page raises it by itself. Memory only: a new visit starts at 0. */
export function foundTracker(keys) {
  const all = [...new Set(keys)];
  let seen = new Set(), done = false;
  return {
    get total() { return all.length; },
    get count() { return seen.size; },
    has: k => seen.has(k),
    missing: () => all.filter(k => !seen.has(k)),
    // returns what changed: newly (first look at this one) and complete (this look was the last one: fires once per visit)
    mark(k) {
      if (!all.includes(k) || seen.has(k)) return { newly: false, complete: false, count: seen.size, total: all.length };
      seen.add(k); const complete = !done && seen.size === all.length; if (complete) done = true;
      return { newly: true, complete, count: seen.size, total: all.length };
    },
    reset() { seen = new Set(); done = false; }
  };
}

/* ---------------------------------------------------------------- the loading bar
   parts: { name: expectedBytes }. Each part reports (loaded, total) as it downloads; a part's weight is the larger of what
   was expected and what the server says (Content-Length), so the bar is in real bytes. The value never goes backwards,
   stays below 100 until every part is done, and is exactly 100 once they all are. */
export function progressMeter(parts) {
  const P = {};
  for (const k in parts) P[k] = { exp: Math.max(1, +parts[k] || 1), got: 0, total: 0, done: false };
  let shown = 0;
  function raw() {
    let w = 0, g = 0, all = true;
    for (const k in P) { const p = P[k], size = Math.max(p.exp, p.total); w += size; g += p.done ? size : Math.min(p.got, size * .995); if (!p.done) all = false; }
    return all ? 100 : Math.min(99, w ? g / w * 100 : 0);
  }
  return {
    update(k, loaded, total) { const p = P[k]; if (!p) return shown; p.got = Math.max(p.got, +loaded || 0); if (total > 0) p.total = Math.max(p.total, total); return this.value(); },
    done(k) { const p = P[k]; if (p) p.done = true; return this.value(); },
    add(k, expected) { if (!P[k]) P[k] = { exp: Math.max(1, +expected || 1), got: 0, total: 0, done: false }; return this.value(); },
    value() { shown = Math.max(shown, Math.floor(raw())); return shown; },
    complete: () => Object.keys(P).every(k => P[k].done)
  };
}

/* ---------------------------------------------------------------- one volume for the whole site
   Everything that makes a sound (the guitar, the doors) connects to output(), a single gain. It starts at 0 (off) and the
   AudioContext is only made on the first call from a click, tap or key, so nothing can play before you interact. */
export function soundMaster(makeContext) {
  let ac = null, gain = null, on = false;
  const listeners = new Set();
  function ctx() {
    if (!ac) { ac = makeContext(); if (!ac) return null; gain = ac.createGain(); gain.gain.value = on ? 1 : 0; gain.connect(ac.destination); }
    if (ac.state === 'suspended' && ac.resume) ac.resume();
    return ac;
  }
  return {
    context: ctx,
    output() { return ctx() ? gain : null; },
    get on() { return on; },
    get made() { return !!ac; },   // has an AudioContext been made yet (only after a click, tap or key)
    set(v) {
      v = !!v; if (v === on) return on; on = v;
      if (gain) { const t = ac.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(on ? 1 : 0, t, .015); }
      listeners.forEach(f => f(on)); return on;
    },
    listen(f) { listeners.add(f); return () => listeners.delete(f); }
  };
}

/* ---------------------------------------------------------------- one music source at a time (the guitar game, the record player)
   claim(src): src starts making music; returns the source it interrupts (to be paused), or null. That one is remembered.
   release(src): src stopped; returns the interrupted source to resume (it becomes the current one again), or null. */
export class MusicLock {
  constructor() { this.cur = null; this.held = null; }
  claim(src) { if (this.cur === src) return null; const p = this.cur; if (p) this.held = p; this.cur = src; return p; }
  release(src) {
    if (this.cur !== src) { if (this.held === src) this.held = null; return null; }
    this.cur = null; const r = this.held; this.held = null; if (r) this.cur = r; return r;
  }
}
