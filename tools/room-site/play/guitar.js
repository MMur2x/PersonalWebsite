/* The guitar by the wardrobe, playable: a five-lane rhythm game. Loaded the first time you click the guitar
   (assets/js/play-guitar.js). Six public-domain tunes, and a seventh once everything in the room is found, transcribed for this site (play/songs.src.js -> play/charts).
   The audio clock is the master: notes are placed and judged on what you hear (the output timestamp), and the game's
   own canvas is drawn only while it is open. Scores and settings last for the visit only (nothing is stored). */
import { tempoMap, notesOf, Scorer, Matcher, Clock, LANE_COLORS, PERFECT, GOOD, visibleSongs } from './guitar-core.js';
import { makeAudio } from './guitar-audio.js';
import ode from './charts/ode.json';
import saints from './charts/saints.json';
import greensleeves from './charts/greensleeves.json';
import elise from './charts/elise.json';
import mountainking from './charts/mountainking.json';
import williamtell from './charts/williamtell.json';
import jinglebells from './charts/jinglebells.json';

export const CHARTS = [ode, saints, greensleeves, elise, mountainking, williamtell, jinglebells];
const KEYS = { KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyG: 4, Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4 };
const KEY_LABEL = ['A', 'S', 'D', 'F', 'G'];
const best = {}, settings = { level: 'easy', vol: .6, mute: false, offset: 0, calibrated: false, sel: 0 };   // memory only

let ctx = null, T = null, ui = null, A = null, ac = null, game = null, active = false, raf = 0, timer = 0, lift = 0, liftTo = 0, cal = null, botOn = false;
const fmtLen = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');

/* what you are hearing right now (the audio output clock), for a given performance.now() time */
function heard(p) {
  const now = performance.now(); if (p === undefined) p = now;
  if (ac.getOutputTimestamp) { const ts = ac.getOutputTimestamp(); if (ts && ts.contextTime > 0 && ts.performanceTime > 0) return ts.contextTime + (p - ts.performanceTime) / 1000; }
  return ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) - (now - p) / 1000;
}

/* ---------------------------------------------------------------- the guitar lifting off its stand, and the camera */
function poses() {
  const n = ctx.node, r = ctx.rest, c = new T.Box3().setFromObject(n).getCenter(new T.Vector3());
  return { r, c };
}
let base = null;
function hook(dt) {
  if (!base) base = poses();
  let busy = false;
  if (lift !== liftTo) {
    lift = liftTo > lift ? Math.min(liftTo, lift + dt / (ctx.calm ? .2 : .8)) : Math.max(liftTo, lift - dt / (ctx.calm ? .2 : .7)); busy = true;
  }
  const e = lift * lift * (3 - 2 * lift), n = ctx.node;
  n.position.copy(base.r.p).add(new T.Vector3(-.32 * e, .14 * e, 0));   // off the stand, towards you
  n.quaternion.copy(base.r.q).slerp(new T.Quaternion(), .45 * e);       // and a little more upright
  if (lift === 0 && liftTo === 0 && busy) { done(); return false; }   // back on its stand, exactly
  return busy;
}
function view() {   // stand back from the guitar and look at it; on a wide screen it sits to the right of the highway
  const c = base.c, wide = innerWidth > innerHeight * 1.15;
  return { e: [c.x - 1.55, c.y + .5, c.z + (wide ? -.55 : 0)], t: [c.x - .3, c.y + .05, c.z + (wide ? -.62 : 0)] };
}
function setOrder(o) { ctx.node.traverse(m => { if (m.isMesh) m.renderOrder = o; }); }

/* ---------------------------------------------------------------- panels */
const CSS = `
.gtrui { position: fixed; inset: 0; z-index: 60; font-family: var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; user-select: none; -webkit-user-select: none; }
.gtrui canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: none; touch-action: none; }
.gtrui[data-s="play"] canvas, .gtrui[data-s="pause"] canvas, .gtrui[data-s="results"] canvas { display: block; }
.gtrui__panel { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(640px, calc(100vw - 24px)); max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); overflow: auto; padding: 22px; border-radius: 20px; background: rgba(24, 20, 17, .93); border: 1px solid rgba(255, 238, 214, .22); box-shadow: 0 30px 80px -30px rgba(0, 0, 0, .9); display: none; }
.gtrui[data-s="select"] [data-p="select"], .gtrui[data-s="cal"] [data-p="cal"], .gtrui[data-s="pause"] [data-p="pause"], .gtrui[data-s="results"] [data-p="results"], .gtrui[data-s="load"] [data-p="load"] { display: block; }
.gtrui h2 { margin: 0 0 4px; font-size: 1.3rem; font-weight: 800; letter-spacing: -.01em; }
.gtrui p { margin: 0; }
.gtrui__sub { color: #cfc6b8; font-size: .84rem; margin-bottom: 14px !important; }
.gtrui button { font: 600 .85rem/1.1 var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; background: rgba(48, 42, 36, .95); border: 1px solid rgba(255, 238, 214, .26); border-radius: 12px; padding: 10px 14px; cursor: pointer; }
.gtrui button:hover { background: rgba(70, 60, 50, .98); }
.gtrui button:focus-visible, .gtrui input:focus-visible { outline: 2px solid #f6cf9a; outline-offset: 2px; }
.gtrui .is-main { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.gtrui__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.gtrui__levels { margin: 0 0 12px; }
.gtrui__levels button[aria-checked="true"] { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.gtrui__songs { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 6px; }
.gtrui__song { width: 100%; display: grid !important; grid-template-columns: 1fr auto; gap: 2px 12px; text-align: left; padding: 10px 14px !important; }
.gtrui__song b { font-size: .95rem; } .gtrui__song small { color: #cfc6b8; font-weight: 500; font-size: .74rem; }
.gtrui__song .r { text-align: right; }
.gtrui__dots { display: inline-flex; gap: 4px; justify-content: flex-end; align-items: center; }
.gtrui__dots i { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid #eeb26a; } .gtrui__dots i.on { background: #eeb26a; }
.gtrui__how { font-size: .78rem; color: #cfc6b8; margin: 4px 0 12px !important; line-height: 1.5; }
.gtrui__how kbd { font: inherit; font-weight: 700; color: #f4efe6; }
.gtrui__opts { gap: 10px 14px; font-size: .8rem; color: #cfc6b8; margin-bottom: 14px; }
.gtrui__opts label { display: inline-flex; gap: 8px; align-items: center; }
.gtrui input[type=range] { width: 120px; accent-color: #eeb26a; }
.gtrui__hint { display: none; font-size: .76rem; color: #eeb26a; margin-bottom: 10px !important; }
@media (orientation: portrait) and (pointer: coarse) { .gtrui__hint { display: block; } }
.gtrui__big { font-size: 2.2rem; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.gtrui__stars { font-size: 1.5rem; color: #eeb26a; letter-spacing: 3px; margin: 2px 0 10px !important; }
.gtrui__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 16px; }
.gtrui__grid div { background: rgba(255, 238, 214, .06); border-radius: 10px; padding: 8px 10px; font-size: .74rem; color: #cfc6b8; }
.gtrui__grid b { display: block; font-size: 1.05rem; color: #f4efe6; font-variant-numeric: tabular-nums; }
.gtrui__pausebtn { position: absolute; top: 14px; right: 14px; display: none; }
.gtrui[data-s="play"] .gtrui__pausebtn { display: block; }
.gtrui__pads { position: absolute; left: 0; right: 0; bottom: 0; height: 26%; display: none; }
.gtrui[data-s="play"] .gtrui__pads.on { display: block; }
.gtrui__pads button { position: absolute; bottom: 0; height: 100%; border-radius: 16px 16px 0 0; background: transparent; border: 0; touch-action: none; }
.gtrui__calbig { font-size: 3rem; text-align: center; margin: 10px 0 !important; color: #eeb26a; }
.gtrui__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
`;
function el(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
function makeUI() {
  if (!document.getElementById('gtrui-css')) { const st = document.createElement('style'); st.id = 'gtrui-css'; st.textContent = CSS; document.head.appendChild(st); }
  const touch = matchMedia('(pointer: coarse)').matches;
  const r = el(`<div class="gtrui playui" role="dialog" aria-label="Guitar game" data-s="load">
    <canvas aria-hidden="true"></canvas>
    <button type="button" class="gtrui__pausebtn" data-a="pause" aria-label="Pause">&#10074;&#10074; Pause</button>
    <div class="gtrui__pads" data-pads></div>
    <div class="gtrui__panel" data-p="load"><p>Tuning up&hellip;</p></div>
    <div class="gtrui__panel" data-p="select">
      <h2>Play the guitar</h2><p class="gtrui__sub">Six old tunes, free for anyone to play.</p>
      <p class="gtrui__hint">Tip: turn your phone sideways for a wider highway.</p>
      <div class="gtrui__row gtrui__levels" role="radiogroup" aria-label="Difficulty"><button type="button" role="radio" data-lv="easy">Easy</button><button type="button" role="radio" data-lv="normal">Normal</button></div>
      <ul class="gtrui__songs" data-songs></ul>
      <p class="gtrui__how">${touch ? 'Tap the coloured lanes' : 'Press <kbd>A S D F G</kbd> (or <kbd>1</kbd>&ndash;<kbd>5</kbd>)'} as each note reaches the line. Hold long notes. Normal adds chords and can be failed. ${touch ? 'The Pause button pauses.' : '<kbd>P</kbd> pauses, <kbd>Esc</kbd> puts the guitar back.'}</p>
      <div class="gtrui__row gtrui__opts">
        <label>Volume <input type="range" min="0" max="1" step="0.05" data-vol aria-label="Volume"></label>
        <button type="button" data-a="mute" aria-pressed="false">Mute</button>
        <button type="button" data-a="cal">Timing: <span data-off>0</span> ms</button>
      </div>
      <div class="gtrui__row"><button type="button" data-a="quit">Put the guitar back</button></div>
    </div>
    <div class="gtrui__panel" data-p="cal">
      <h2>Timing</h2><p class="gtrui__sub">Press any lane key (or tap below) on each click. The first four are a count-in.</p>
      <p class="gtrui__calbig" data-calbig>&ndash;</p>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="tap" style="flex:1;padding:22px">Tap</button></div>
      <p class="gtrui__how" data-calmsg style="margin-top:12px!important"></p>
      <div class="gtrui__row"><button type="button" data-a="calgo">Start</button><button type="button" data-a="calreset">Reset to 0</button><button type="button" data-a="back">Done</button></div>
    </div>
    <div class="gtrui__panel" data-p="pause"><h2>Paused</h2><p class="gtrui__sub" data-pinfo></p>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="resume">Resume</button><button type="button" data-a="restart">Restart</button><button type="button" data-a="quit">Quit</button></div></div>
    <div class="gtrui__panel" data-p="results"><h2 data-rh>Nice playing</h2><p class="gtrui__sub" data-rs></p>
      <p class="gtrui__big" data-rscore>0</p><p class="gtrui__stars" data-rstars aria-label=""></p>
      <div class="gtrui__grid"><div>Accuracy<b data-racc></b></div><div>Longest streak<b data-rstreak></b></div><div>Perfect<b data-rp></b></div><div>Good<b data-rg></b></div><div>Missed<b data-rm></b></div><div>Best this visit<b data-rbest></b></div></div>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="restart">Retry</button><button type="button" data-a="back">Song select</button><button type="button" data-a="quit">Quit</button></div></div>
    <p class="gtrui__sr" aria-live="polite" data-live></p>
  </div>`);
  document.body.appendChild(r);
  const $ = s => r.querySelector(s);
  ui = { root: r, cv: $('canvas'), g: $('canvas').getContext('2d'), songs: $('[data-songs]'), vol: $('[data-vol]'), live: $('[data-live]'), pads: $('[data-pads]'), touch };
  ui.vol.value = settings.vol; ui.vol.addEventListener('input', () => { settings.vol = +ui.vol.value; settings.mute = false; sound(); });
  r.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { e.stopPropagation(); act(b.getAttribute('data-a')); } });
  r.querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => { settings.level = b.getAttribute('data-lv'); paintSelect(); }));
  for (let i = 0; i < 5; i++) {   // touch: one pad per lane, placed over the frets every frame
    const b = el(`<button type="button" tabindex="-1" aria-hidden="true"></button>`); b.dataset.lane = i;
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} press(i, e.timeStamp); });
    const up = e => { e.preventDefault(); release(i, e.timeStamp); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    ui.pads.appendChild(b);
  }
  ui.pads.classList.toggle('on', touch);
  window.addEventListener('keydown', keyDown, true); window.addEventListener('keyup', keyUp, true); window.addEventListener('blur', blurAll);
  document.addEventListener('visibilitychange', onHidden); window.addEventListener('resize', resize);
  resize();
}
function screen(s) {
  ui.root.setAttribute('data-s', s);
  const f = { select: '[data-songs] button', pause: '[data-a="resume"]', results: '[data-a="restart"]', cal: '[data-a="calgo"]' }[s];
  if (f) setTimeout(() => { const b = ui && ui.root.querySelector('[data-p="' + s + '"] ' + f) || (ui && ui.root.querySelector(f)); if (b && s === 'select') { const sel = ui.root.querySelector('[data-song="' + settings.sel + '"]'); (sel || b).focus({ preventScroll: true }); } else if (b) b.focus({ preventScroll: true }); }, 20);
}
function sound() { if (A) A.volume(settings.vol, settings.mute); if (ui) { const m = ui.root.querySelector('[data-a="mute"]'); m.setAttribute('aria-pressed', String(settings.mute)); m.textContent = settings.mute ? 'Unmute' : 'Mute'; } }
function paintSelect() {
  ui.root.querySelectorAll('[data-lv]').forEach(b => b.setAttribute('aria-checked', String(b.getAttribute('data-lv') === settings.level)));
  const shown = visibleSongs(CHARTS, !!(ctx.unlocked && ctx.unlocked()));
  ui.songs.innerHTML = shown.map(i => { const c = CHARTS[i];
    const b = best[c.id + '|' + settings.level];
    return `<li><button type="button" class="gtrui__song" data-song="${i}"><b>${c.title}</b><span class="r gtrui__dots" role="img" aria-label="Difficulty ${c.stars} of 5">${'<i class="on"></i>'.repeat(c.stars)}${'<i></i>'.repeat(5 - c.stars)}</span>
      <small>${c.composer}, ${c.year < 1600 ? 'c. ' : ''}${c.year} &middot; ${fmtLen(c.seconds)}</small><small class="r">${c.level}${b ? ' &middot; best ' + b.score.toLocaleString() + ' ' + '&#9733;'.repeat(b.stars) : ''}</small></button></li>`;
  }).join('');
  ui.songs.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); settings.sel = +b.getAttribute('data-song'); startSong(settings.sel); }));
  ui.root.querySelector('[data-off]').textContent = Math.round(settings.offset * 1000);
  sound();
}
function act(a) {
  if (a === 'quit') return close();
  if (a === 'pause') return pause();
  if (a === 'resume') return resume();
  if (a === 'restart') { const i = game ? game.idx : settings.sel; endSong(); return startSong(i); }
  if (a === 'back') { endSong(); calStop(); paintSelect(); return screen('select'); }
  if (a === 'mute') { settings.mute = !settings.mute; return sound(); }
  if (a === 'cal') { screen('cal'); return calReset(); }
  if (a === 'calgo') return calStart();
  if (a === 'calreset') { settings.offset = 0; settings.calibrated = false; return calMsg('Timing reset to 0 ms.'); }
  if (a === 'tap') return calTap(performance.now());
}

/* ---------------------------------------------------------------- playing a song */
function startSong(i) {
  const chart = CHARTS[i], lv = settings.level, notes = notesOf(chart, lv), tm = tempoMap(chart.tempo), spb = 60 / chart.tempo[0][1];
  if (ctx.sound) ctx.sound(true);   // starting a song switches the site's sound on (the speaker button shows it)
  A.prepare([...new Set(notes.map(n => n.pitch))]);
  const back = [];
  for (const [b, k] of chart.drums) back.push({ t: tm.time(b), f: at => A.drum(k, at, b % 1 ? .75 : 1) });
  for (const [b, p, d] of chart.bass) back.push({ t: tm.time(b), f: at => A.bass(p, at, tm.time(b + d) - tm.time(b)) });
  for (const [b, root, minor, d] of chart.pad) back.push({ t: tm.time(b), f: at => A.pad(root, minor, at, tm.time(b + d) - tm.time(b)) });
  const count = Math.round(4 * spb * 1000) / 1000;   // a count-in of four clicks
  for (let k = 1; k <= 4; k++) back.push({ t: -k * spb, f: at => A.click(at, k === 4) });
  back.sort((a, b) => a.t - b.t);
  game = { idx: i, chart, lv, notes, tm, lanes: chart[lv].lanes, sc: new Scorer(notes.length, lv === 'normal'), m: new Matcher(notes), clock: new Clock(), back, bi: 0,
    held: new Map(), down: [0, 0, 0, 0, 0], fx: [], travel: lv === 'easy' ? 1.9 : 1.55, last: -1e9, end: Math.max(chart.seconds, notes.length ? (notes[notes.length - 1].end || notes[notes.length - 1].t) : 0) + 1.2, over: false, hits: [], late: 0, lead: 1 };
  game.clock.begin(ac.currentTime + .12, count + .5);
  document.dispatchEvent(new CustomEvent('room:song', { detail: { id: chart.id, title: chart.title } }));
  ui.live.textContent = chart.title + ', ' + (lv === 'easy' ? 'Easy' : 'Normal') + '. Starting.';
  screen('play'); schedule(); clearInterval(timer); timer = setInterval(schedule, 25); loop();
}
function schedule() {   // the backing, a little ahead on the audio clock
  if (!game || game.clock.paused || game.over) return;
  const now = ac.currentTime, horizon = now + .2, start = game.clock.start, B = game.back;
  while (game.bi < B.length && start + B[game.bi].t < horizon) { const ev = B[game.bi++], at = start + ev.t; if (at >= now - .005) { ev.f(at); game.lead = Math.min(game.lead, at - now); } else game.late++; }
}
function songNow(p) { return game.clock.paused ? game.clock.pos : heard(p) - game.clock.start; }
function press(lane, p) {
  if (!game || game.clock.paused || game.over || lane >= game.lanes) return;
  if (game.down[lane]) return; game.down[lane] = 1;
  const t = songNow(p) - settings.offset, r = game.m.press(lane, t);
  if (r) {
    game.sc.hit(r.kind); game.hits.push(r.diff);
    const n = r.note, held = n.end > 0, h = A.pluck(n.pitch, ac.currentTime, held ? n.end - t : 0);
    if (held) game.held.set(lane, { n, h, last: Math.max(t, n.t) });
    game.fx.push({ lane, t: performance.now(), k: r.kind });
  } else { A.thunk(ac.currentTime); game.sc.stray(); if (game.sc.canFail) game.fx.push({ lane, t: performance.now(), k: 'X' }); }
}
function release(lane, p) {
  if (!game) return; game.down[lane] = 0;
  const H = game.held.get(lane); if (!H) return;
  holdScore(H, Math.min(songNow(p) - settings.offset, H.n.end)); H.h.stop(ac.currentTime); game.held.delete(lane);
}
function holdScore(H, t) { if (t > H.last) { game.sc.sustain(game.tm.beat(t) - game.tm.beat(H.last)); H.last = t; } }
function update() {
  const t = songNow() - settings.offset, sc = game.sc;
  for (const n of game.m.expire(t)) { sc.miss(); A.thunk(ac.currentTime); game.fx.push({ lane: n.lane, t: performance.now(), k: 'M' }); }
  for (const [lane, H] of game.held) { holdScore(H, Math.min(t, H.n.end)); if (t >= H.n.end) { game.held.delete(lane); } }
  if (botOn) bot(t);
  if (sc.failed && !game.over) return finish(true);
  if (t > game.end && !game.over) finish(false);
}
function bot(t) {   // debugging: plays every note (Room debug only), to check the charts, clock and judging stay in sync
  const N = game.notes;
  for (let i = game.m.from; i < N.length && N[i].t <= t + .002; i++) if (!game.m.state[i] && t >= N[i].t) {
    const n = N[i]; game.down[n.lane] = 0; press(n.lane, performance.now()); if (!n.end) setTimeout(() => game && (game.down[n.lane] = 0), 30);
  }
  for (const [lane, H] of game.held) if (t >= H.n.end - .01) release(lane, performance.now());
}
function finish(failed) {
  const g = game; g.over = true; clearInterval(timer);
  for (const [lane] of g.held) release(lane, performance.now());
  if (failed) { A.stopAll(); A.thunk(ac.currentTime); }
  const sc = g.sc, key = g.chart.id + '|' + g.lv, b = best[key];
  if (!failed && (!b || sc.score > b.score)) best[key] = { score: sc.score, stars: sc.stars, acc: sc.accuracy };
  const $ = s => ui.root.querySelector(s);
  $('[data-rh]').textContent = failed ? 'Try again' : sc.stars >= 5 ? 'Flawless' : sc.stars >= 4 ? 'Great playing' : sc.stars >= 3 ? 'Nice playing' : 'Keep at it';
  $('[data-rs]').textContent = g.chart.title + ' · ' + (g.lv === 'easy' ? 'Easy' : 'Normal') + (failed ? ' · the crowd lost you, that one is hard on Normal' : '');
  $('[data-rscore]').textContent = sc.score.toLocaleString();
  $('[data-rstars]').textContent = failed ? '' : '★'.repeat(sc.stars) + '☆'.repeat(5 - sc.stars); $('[data-rstars]').setAttribute('aria-label', failed ? '' : sc.stars + ' of 5 stars');
  $('[data-racc]').textContent = sc.accuracy.toFixed(1) + '%'; $('[data-rstreak]').textContent = sc.best;
  $('[data-rp]').textContent = sc.P; $('[data-rg]').textContent = sc.G; $('[data-rm]').textContent = sc.M;
  const nb = best[key]; $('[data-rbest]').textContent = nb ? nb.score.toLocaleString() : '–';
  ui.live.textContent = (failed ? 'Song failed. ' : 'Song finished. ') + 'Score ' + sc.score + ', accuracy ' + sc.accuracy.toFixed(0) + ' percent.';
  setTimeout(() => { if (game === g) screen('results'); }, failed ? 400 : 900);
}
function endSong() { if (!game) return; clearInterval(timer); A.stopAll(); game = null; }
function pause() {
  if (!game || game.over || game.clock.paused) return;
  for (const [lane] of game.held) release(lane, performance.now());
  game.clock.pause(heard()); A.stopAll(); clearInterval(timer);
  ui.root.querySelector('[data-pinfo]').textContent = game.chart.title + ' · ' + Math.max(0, Math.round(game.clock.pos / game.chart.seconds * 100)) + '% through';
  screen('pause');
}
function resume() {   // starts 1.5 s before where you stopped, so you can find the beat again
  if (!game || !game.clock.paused) return;
  const pre = 1.5; game.clock.resume(heard(), pre);
  const from = game.clock.pos - pre; game.bi = game.back.findIndex(e => e.t >= from - 1e-6); if (game.bi < 0) game.bi = game.back.length;
  game.down = [0, 0, 0, 0, 0]; screen('play'); schedule(); timer = setInterval(schedule, 25); ui.cv.focus && ui.root.focus && null;
}
function onHidden() { if (document.hidden) { pause(); if (cal) calStop(); } }

/* ---------------------------------------------------------------- keys */
function keyDown(e) {
  if (!active) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
  const s = ui.root.getAttribute('data-s'), lane = KEYS[e.code];
  if (s === 'play') {
    if (e.code === 'KeyP' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) pause(); return; }
    if (lane !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) press(lane, e.timeStamp); return; }
  } else if (s === 'cal' && lane !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) calTap(e.timeStamp); return; }
  else if (s === 'pause' && e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); resume(); return; }
  else if (s === 'select' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    const bs = [...ui.songs.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    e.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, (i < 0 ? 0 : i) + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  }
  if (/^(Key[A-Z]|Digit\d|Space)$/.test(e.code) || /^Arrow/.test(e.key)) { if (!/INPUT/.test(e.target.tagName || '')) e.stopImmediatePropagation(); }   // nothing reaches the walking controls
}
function keyUp(e) { if (!active) return; const lane = KEYS[e.code]; if (lane !== undefined) { e.stopImmediatePropagation(); release(lane, e.timeStamp); } }
function blurAll() { if (game) for (let i = 0; i < 5; i++) release(i, performance.now()); }

/* ---------------------------------------------------------------- calibration: tap along to clicks */
function calReset() { calStop(); ui.root.querySelector('[data-calbig]').textContent = Math.round(settings.offset * 1000) + ' ms'; calMsg(settings.calibrated ? 'Calibrated for this visit.' : 'Not calibrated yet: the default is 0 ms.'); }
function calMsg(s) { ui.root.querySelector('[data-calmsg]').textContent = s; ui.root.querySelector('[data-calbig]').textContent = Math.round(settings.offset * 1000) + ' ms'; }
function calStart() {
  calStop(); const gap = .6, t0 = ac.currentTime + .3, clicks = [];
  for (let k = 0; k < 12; k++) { clicks.push(t0 + k * gap); A.click(t0 + k * gap, k % 4 === 0); }
  cal = { clicks, taps: [], gap, end: setTimeout(calDone, (12 * gap + .8) * 1000) };
  calMsg('Listen… tap on every click.');
}
function calTap(p) { if (!cal) return; const h = heard(p); cal.taps.push(h); ui.root.querySelector('[data-calbig]').textContent = '•'.repeat(Math.min(12, cal.taps.length)); }
function calDone() {
  const c = cal; cal = null; if (!c) return;
  const d = c.taps.map(t => { let best = 1e9; for (const k of c.clicks.slice(4)) if (Math.abs(t - k) < Math.abs(best)) best = t - k; return best; }).filter(x => Math.abs(x) < c.gap * .45).sort((a, b) => a - b);
  if (d.length < 5) return calMsg('Not enough taps landed near the clicks. Try again.');
  const med = d[Math.floor(d.length / 2)];
  settings.offset = Math.max(-.25, Math.min(.25, med)); settings.calibrated = true;
  calMsg('Set to ' + Math.round(settings.offset * 1000) + ' ms from ' + d.length + ' taps.');
  ui.root.querySelector('[data-off]').textContent = Math.round(settings.offset * 1000);
}
function calStop() { if (cal) { clearTimeout(cal.end); cal = null; } if (A) A.stopAll(); }

/* ---------------------------------------------------------------- drawing the highway */
let W = 0, H = 0, DPR = 1;
function resize() { if (!ui) return; DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; ui.cv.width = Math.round(W * DPR); ui.cv.height = Math.round(H * DPR); }
function geo() {
  const lanes = game.lanes, laneW = Math.min(W * (W > H ? .085 : .17), 104) * (lanes === 3 ? 1.15 : 1), cx = W > H * 1.15 ? W * .42 : W / 2;
  const yH = H * .84, yTop = H * .1, K = 2.4, yV = (yTop * (1 + K) - yH) / K;
  return { lanes, laneW, cx, yH, yTop, K, yV, x0: cx - lanes * laneW / 2 };
}
function proj(G, lanePos, u) { const s = 1 / (1 + G.K * Math.max(-.2, u)); return { x: G.cx + (G.x0 + lanePos * G.laneW - G.cx) * s, y: G.yV + (G.yH - G.yV) * s, s }; }
function loop() {
  cancelAnimationFrame(raf);
  if (!game || !active) return;
  raf = requestAnimationFrame(loop);
  if (!game.clock.paused && !game.over) update();
  if (game) draw();
}
function draw() {
  const g = ui.g, G = geo(), t = songNow(), tr = game.travel, calm = ctx.calm, now = performance.now();
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  // the highway
  const a = proj(G, 0, 1), b = proj(G, G.lanes, 1), c = proj(G, G.lanes, -.08), d = proj(G, 0, -.08);
  const grad = g.createLinearGradient(0, a.y, 0, c.y); grad.addColorStop(0, 'rgba(20,16,13,0)'); grad.addColorStop(.25, 'rgba(20,16,13,.78)'); grad.addColorStop(1, 'rgba(20,16,13,.9)');
  g.fillStyle = grad; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
  g.lineWidth = 1; g.strokeStyle = 'rgba(255,238,214,.14)';
  for (let i = 0; i <= G.lanes; i++) { const p = proj(G, i, 1), q = proj(G, i, -.08); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
  // beat and bar lines
  const tm = game.tm, barLen = game.chart.ts[0] * 4 / game.chart.ts[1], step = barLen < 2 ? .5 : 1;
  for (let bt = Math.ceil(tm.beat(t) / step) * step; ; bt += step) {
    const u = (tm.time(bt) - t) / tr; if (u > 1) break; if (u < -.05) continue;
    const bar = Math.abs(bt / barLen - Math.round(bt / barLen)) < 1e-6, p = proj(G, 0, u), q = proj(G, G.lanes, u);
    g.strokeStyle = bar ? 'rgba(255,238,214,.3)' : 'rgba(255,238,214,.1)'; g.lineWidth = bar ? 2 : 1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
  }
  // held-note tails, then the notes, far to near
  const N = game.notes, st = game.m.state, vis = [];
  for (let i = Math.max(0, game.m.from - 8); i < N.length; i++) { const n = N[i], u = (n.t - t - settings.offset) / tr; if (u > 1.02) break; if ((n.end ? (n.end - t) / tr : u) < -.2) continue; vis.push([n, u, st[i]]); }
  for (const [n, u, s] of vis) {
    if (!n.end) continue;
    const H2 = game.held.get(n.lane), holding = H2 && H2.n === n, u0 = Math.max(holding ? 0 : u, -.05), u1 = Math.min(1, (n.end - t - settings.offset) / tr); if (u1 <= u0 || (s === 1 && !holding)) continue;
    const p0 = proj(G, n.lane + .5, u0), p1 = proj(G, n.lane + .5, u1), w0 = G.laneW * .13 * p0.s, w1 = G.laneW * .13 * p1.s;
    g.fillStyle = s === 2 ? 'rgba(140,130,120,.35)' : LANE_COLORS[n.lane]; g.globalAlpha = holding ? 1 : .75;
    g.beginPath(); g.moveTo(p0.x - w0, p0.y); g.lineTo(p1.x - w1, p1.y); g.lineTo(p1.x + w1, p1.y); g.lineTo(p0.x + w0, p0.y); g.fill(); g.globalAlpha = 1;
  }
  for (let k = vis.length - 1; k >= 0; k--) {
    const [n, u, s] = vis[k]; if (s === 1 || u > 1.02 || u < -.2) continue;
    const p = proj(G, n.lane + .5, u), rx = G.laneW * .38 * p.s, ry = rx * .5;
    g.globalAlpha = s === 2 ? .35 : Math.min(1, (1.02 - u) * 6);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(p.x, p.y + ry * .35, rx, ry, 0, 0, 7); g.fill();
    g.fillStyle = s === 2 ? '#6f675f' : LANE_COLORS[n.lane]; g.beginPath(); g.ellipse(p.x, p.y, rx, ry, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(p.x, p.y - ry * .15, rx * .42, ry * .36, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
  }
  // the frets on the hit line
  for (let i = 0; i < G.lanes; i++) {
    const p = proj(G, i + .5, 0), r = G.laneW * .36, on = game.down[i];
    g.lineWidth = 4; g.strokeStyle = LANE_COLORS[i]; g.fillStyle = on ? LANE_COLORS[i] : 'rgba(20,16,13,.85)';
    g.beginPath(); g.ellipse(p.x, p.y, r, r * .5, 0, 0, 7); g.fill(); g.stroke();
    if (!ui.touch && W > 520) { g.fillStyle = on ? '#1d1610' : 'rgba(244,239,230,.75)'; g.font = '700 12px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(KEY_LABEL[i], p.x, p.y + 1); }
  }
  // hits: a ring and a word (just the word when motion is reduced)
  game.fx = game.fx.filter(f => now - f.t < 450);
  for (const f of game.fx) {
    const age = (now - f.t) / 450, p = proj(G, f.lane + .5, 0), col = f.k === 'P' ? '#fff4d6' : f.k === 'G' ? '#cfe8ff' : '#e0443c';
    if (!calm && (f.k === 'P' || f.k === 'G')) { g.strokeStyle = LANE_COLORS[f.lane]; g.globalAlpha = 1 - age; g.lineWidth = 3; g.beginPath(); g.ellipse(p.x, p.y, G.laneW * (.4 + age * .5), G.laneW * (.2 + age * .25), 0, 0, 7); g.stroke(); }
    g.globalAlpha = 1 - age; g.fillStyle = col; g.font = '800 ' + Math.round(Math.max(12, G.laneW * .2)) + 'px Inter, system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(f.k === 'P' ? 'Perfect' : f.k === 'G' ? 'Good' : 'Miss', p.x, p.y - G.laneW * (.55 + (calm ? 0 : age * .3))); g.globalAlpha = 1;
  }
  // score, multiplier, streak, rock meter, progress
  const sc = game.sc, left = proj(G, 0, 0).x, right = proj(G, G.lanes, 0).x, roomy = left > 150;   // a narrow (portrait) screen puts the score top left
  const sx = roomy ? left - 18 : 14, sy = roomy ? G.yH - 40 : 92; g.textAlign = roomy ? 'right' : 'left';
  g.textBaseline = 'alphabetic'; g.fillStyle = '#f4efe6'; g.font = '800 26px Inter, system-ui, sans-serif'; g.fillText(sc.score.toLocaleString(), sx, sy);
  g.font = '600 13px Inter, system-ui, sans-serif'; g.fillStyle = '#cfc6b8'; g.fillText(sc.streak ? sc.streak + ' in a row' : '', sx, sy + 22);
  const m = sc.mult; g.fillStyle = m > 1 ? ['#f4efe6', '#f4efe6', '#f2c230', '#f08a2c', '#e0443c'][m] : 'rgba(244,239,230,.6)'; g.font = '800 ' + (m > 1 ? 30 : 22) + 'px Inter, system-ui, sans-serif'; g.fillText('×' + m, sx, sy - 34);
  const mh = Math.min(220, H * .32), mx = Math.min(right + 22, W - 20), my = roomy ? G.yH - mh : 120;   // the rock meter: low is red, high is green
  g.fillStyle = 'rgba(20,16,13,.8)'; g.fillRect(mx, my, 12, mh);
  const v = sc.meter; g.fillStyle = v < .25 ? '#e0443c' : v < .55 ? '#f2c230' : '#3fbf4f'; g.fillRect(mx, my + mh * (1 - v), 12, mh * v);
  g.strokeStyle = 'rgba(255,238,214,.3)'; g.lineWidth = 1; g.strokeRect(mx + .5, my + .5, 11, mh - 1);
  const pr = Math.max(0, Math.min(1, t / game.chart.seconds)); g.fillStyle = 'rgba(255,238,214,.18)'; g.fillRect(a.x, a.y - 10, b.x - a.x, 3); g.fillStyle = '#eeb26a'; g.fillRect(a.x, a.y - 10, (b.x - a.x) * pr, 3);
  if (t < 0) { const beatsLeft = Math.ceil(-t / (60 / game.chart.tempo[0][1])); if (beatsLeft <= 4) { g.textAlign = 'center'; g.fillStyle = '#eeb26a'; g.font = '800 54px Inter, system-ui, sans-serif'; g.fillText(beatsLeft, G.cx, H * .45); } }
  // the touch pads sit over the frets
  if (ui.touch) { const bs = ui.pads.children; for (let i = 0; i < 5; i++) { const s = bs[i]; if (i >= G.lanes) { s.style.display = 'none'; continue; } s.style.display = 'block'; const l = proj(G, i, -.05).x, r = proj(G, i + 1, -.05).x; s.style.left = l + 'px'; s.style.width = (r - l) + 'px'; } }
}

/* ---------------------------------------------------------------- open and close */
async function open(c) {
  ctx = c; T = c.T; active = true; base = null;
  ac = ctx.audio(); if (!ac) { ctx.exit(); return; }
  if (!A || A.ctx !== ac) A = makeAudio(ac, ctx.out ? ctx.out() : null);
  makeUI(); sound();
  base = poses(); setOrder(30); liftTo = 1; ctx.hook(hook); ctx.view(view()); ctx.dim(.6);
  paintSelect(); screen('select');
  if (ctx.song !== undefined && CHARTS[ctx.song]) { settings.sel = ctx.song; startSong(ctx.song); }   // came from the reward card's bonus song button
}
function close() {
  if (!active) return; active = false;
  endSong(); calStop(); cancelAnimationFrame(raf);
  window.removeEventListener('keydown', keyDown, true); window.removeEventListener('keyup', keyUp, true); window.removeEventListener('blur', blurAll);
  document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize);
  if (ui) { ui.root.remove(); ui = null; }
  ctx.view(null); ctx.dim(0); liftTo = 0; ctx.kick();
}
function done() { setOrder(0); ctx.hook(null); ctx.exit(); }

window.__mrPlay = window.__mrPlay || {};
window.__mrPlay.guitar = {
  open,
  debug: {   // for the automated checks
    state: () => game && { id: game.chart.id, lv: game.lv, t: songNow(), over: game.over, paused: game.clock.paused, score: game.sc.score, P: game.sc.P, G: game.sc.G, M: game.sc.M, total: game.notes.length, best: game.sc.best, mult: game.sc.mult, meter: game.sc.meter, failed: game.sc.failed, hits: game.hits.slice(), screen: ui && ui.root.getAttribute('data-s'), live: A.live.size, late: game.late, lead: game.lead, pos: game.clock.pos },
    bot: on => { botOn = on; }, start: (i, lv) => { settings.level = lv; startSong(i); }, pause, resume, live: () => A ? A.live.size : 0, active: () => active, charts: CHARTS.map(c => ({ id: c.id, seconds: c.seconds })),
    settings
  }
};
