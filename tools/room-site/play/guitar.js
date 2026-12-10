/* The guitar by the wardrobe, playable: a five-lane rhythm game. Loaded the first time you click the guitar
   (assets/js/play-guitar.js). Six public-domain tunes, and a seventh once everything in the room is found, transcribed for this site (play/songs.src.js -> play/charts).
   Screens: How to play (first time) -> the menu (difficulty, songs, how to play, settings) -> a song (pause, results).
   The audio clock is the master: notes are placed and judged on what you hear (the output timestamp), and the game's
   own canvas is drawn only while it is open. Scores and settings last for the visit only (nothing is stored). */
import { tempoMap, notesOf, Scorer, Matcher, Clock, PERFECT, GOOD, visibleSongs, PALETTES, LANE_SHAPES, laneColors, laneOrder, DEFAULT_KEYS, laneForKey, keyName, travelTime, backOf, countWord } from './guitar-core.js';
import { makeAudio } from './guitar-audio.js';
import ode from './charts/ode.json';
import saints from './charts/saints.json';
import greensleeves from './charts/greensleeves.json';
import elise from './charts/elise.json';
import mountainking from './charts/mountainking.json';
import williamtell from './charts/williamtell.json';
import jinglebells from './charts/jinglebells.json';

export const CHARTS = [ode, saints, greensleeves, elise, mountainking, williamtell, jinglebells];
const best = {}, settings = {   // memory only: kept for the visit, never stored
  level: 'easy', vol: .6, offset: 0, calibrated: false, sel: 0,
  palette: 'standard', big: false, speed: 'normal', calmFx: false, lefty: false, keys: DEFAULT_KEYS.slice()
};
let introSeen = false;

let ctx = null, T = null, ui = null, A = null, ac = null, game = null, active = false, raf = 0, timer = 0, lift = 0, liftTo = 0, cal = null, botOn = false;
const fmtLen = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
const calmFx = () => !!(ctx && ctx.calm) || settings.calmFx;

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

/* ---------------------------------------------------------------- shapes: every lane has one, so colour is never the only cue */
const SVG_SHAPE = {
  circle: '<circle cx="12" cy="12" r="7.5"/>',
  triangle: '<path d="M12 3.5 20.5 19.5H3.5Z"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  diamond: '<path d="M12 2.5 21.5 12 12 21.5 2.5 12Z"/>',
  star: '<path d="M12 2.8l2.7 6 6.5.6-4.9 4.3 1.5 6.4L12 16.8 6.2 20.1l1.5-6.4-4.9-4.3 6.5-.6Z"/>'
};
function drawShape(g, kind, x, y, r, sy) {   // a flat glyph on a note or fret (sy squashes it into the highway's perspective)
  g.beginPath();
  if (kind === 'circle') g.ellipse(x, y, r * .8, r * .8 * sy, 0, 0, 7);
  else if (kind === 'triangle') { g.moveTo(x, y - r * sy); g.lineTo(x + r * .95, y + r * .75 * sy); g.lineTo(x - r * .95, y + r * .75 * sy); }
  else if (kind === 'square') g.rect(x - r * .72, y - r * .72 * sy, r * 1.44, r * 1.44 * sy);
  else if (kind === 'diamond') { g.moveTo(x, y - r * sy); g.lineTo(x + r, y); g.lineTo(x, y + r * sy); g.lineTo(x - r, y); }
  else { for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * sy); } }
  g.closePath(); g.fill();
}
const light = hex => { const v = parseInt(hex.slice(1), 16), r = v >> 16, gg = v >> 8 & 255, b = v & 255; return (.299 * r + .587 * gg + .114 * b) > 165; };
const ink = hex => light(hex) ? '#14110e' : 'rgba(255,255,255,.92)';   // the glyph on a note: dark on light notes, white on dark ones

/* ---------------------------------------------------------------- panels */
const CSS = `
.gtrui { position: fixed; inset: 0; z-index: 60; font-family: var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; user-select: none; -webkit-user-select: none; }
.gtrui canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: none; touch-action: none; }
.gtrui[data-s="play"] canvas, .gtrui[data-s="pause"] canvas, .gtrui[data-s="results"] canvas { display: block; }
.gtrui__panel { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(640px, calc(100vw - 24px)); max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)); overflow: auto; overscroll-behavior: contain; padding: 22px; border-radius: 20px; background: rgba(24, 20, 17, .95); border: 1px solid rgba(255, 238, 214, .22); box-shadow: 0 30px 80px -30px rgba(0, 0, 0, .9); display: none; }
.gtrui[data-s="how"] [data-p="how"], .gtrui[data-s="menu"] [data-p="menu"], .gtrui[data-s="settings"] [data-p="settings"], .gtrui[data-s="cal"] [data-p="cal"], .gtrui[data-s="pause"] [data-p="pause"], .gtrui[data-s="results"] [data-p="results"], .gtrui[data-s="load"] [data-p="load"] { display: block; }
.gtrui h2 { margin: 0 0 4px; font-size: 1.3rem; font-weight: 800; letter-spacing: -.01em; }
.gtrui h3 { margin: 16px 0 8px; font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #e9c79a; }
.gtrui p { margin: 0; }
.gtrui__sub { color: #ddd5c8; font-size: .9rem; margin-bottom: 6px !important; }
.gtrui button { font: 600 .88rem/1.15 var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; background: rgba(48, 42, 36, .95); border: 1px solid rgba(255, 238, 214, .26); border-radius: 12px; padding: 11px 15px; min-height: 44px; cursor: pointer; }
.gtrui button:hover { background: rgba(70, 60, 50, .98); }
.gtrui button:focus-visible, .gtrui input:focus-visible { outline: 2px solid #f6cf9a; outline-offset: 2px; }
.gtrui .is-main { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.gtrui .is-main:hover { background: #f3c07f; }
.gtrui__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.gtrui__foot { margin-top: 18px; }
.gtrui__levels button[aria-checked="true"] { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; }
.gtrui__songs { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.gtrui__song { width: 100%; display: grid !important; grid-template-columns: 1fr auto; gap: 2px 12px; text-align: left; padding: 10px 14px !important; }
.gtrui__song b { font-size: .98rem; } .gtrui__song small { color: #ddd5c8; font-weight: 500; font-size: .8rem; }
.gtrui__song .r { text-align: right; }
.gtrui__locked { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; align-items: center; padding: 10px 14px; border-radius: 12px; border: 1px dashed rgba(255, 238, 214, .3); color: #ddd5c8; font-size: .88rem; }
.gtrui__locked svg { width: 18px; height: 18px; grid-row: span 2; color: #e9c79a; } .gtrui__locked b { color: #f4efe6; }
.gtrui__dots { display: inline-flex; gap: 4px; justify-content: flex-end; align-items: center; }
.gtrui__dots i { width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid #eeb26a; } .gtrui__dots i.on { background: #eeb26a; }
.gtrui__list { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 10px; font-size: .95rem; line-height: 1.5; color: #ece5d8; }
.gtrui__list b { color: #fff; }
.gtrui kbd { min-width: 26px; height: 26px; display: inline-grid; place-items: center; padding: 0 6px; margin: 0 1px; border-radius: 7px; font: 700 .8rem/1 var(--sans, Inter, system-ui, sans-serif); color: #fff; background: rgba(238, 178, 106, .16); border: 1px solid rgba(255, 238, 214, .32); box-shadow: 0 2px 0 rgba(255, 238, 214, .22); vertical-align: 1px; }
.gtrui__demo { display: flex; justify-content: center; gap: 8px; margin: 16px 0 4px; padding: 14px 10px 10px; border-radius: 14px; background: linear-gradient(180deg, rgba(20, 16, 13, .2), rgba(20, 16, 13, .9)); border: 1px solid rgba(255, 238, 214, .14); }
.gtrui__demo span { display: grid; justify-items: center; gap: 6px; width: 52px; font-size: .8rem; font-weight: 700; color: #f4efe6; }
.gtrui__demo i { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; border: 3px solid var(--c); background: rgba(20, 16, 13, .9); }
.gtrui__demo svg { width: 22px; height: 22px; fill: var(--c); }
.gtrui__demo span::before { content: ""; width: 3px; height: 34px; border-radius: 2px; background: linear-gradient(var(--c), transparent); opacity: .55; order: -1; }
.gtrui__opts { display: grid; gap: 10px; font-size: .92rem; color: #ece5d8; }
.gtrui__opts label { display: flex; gap: 10px; align-items: center; min-height: 36px; cursor: pointer; }
.gtrui__opts input[type=checkbox], .gtrui__opts input[type=radio] { width: 20px; height: 20px; accent-color: #eeb26a; margin: 0; flex: none; }
.gtrui fieldset { border: 0; margin: 0; padding: 0; display: grid; gap: 4px; } .gtrui legend { font-weight: 700; color: #f4efe6; margin-bottom: 4px; padding: 0; }
.gtrui__sw { display: inline-flex; gap: 3px; margin-left: auto; } .gtrui__sw i { width: 12px; height: 12px; border-radius: 3px; }
.gtrui input[type=range] { width: 160px; accent-color: #eeb26a; }
.gtrui__keys { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.gtrui__keys button { padding: 8px 4px; display: grid; justify-items: center; gap: 4px; font-size: .8rem; }
.gtrui__keys button svg { width: 16px; height: 16px; fill: var(--c); }
.gtrui__keys button[aria-pressed="true"] { background: #eeb26a; color: #1d1610; }
.gtrui__note { font-size: .82rem; color: #ddd5c8; }
.gtrui__hint { display: none; font-size: .82rem; color: #eeb26a; margin-top: 6px !important; }
@media (orientation: portrait) and (pointer: coarse) { .gtrui__hint { display: block; } }
@media (pointer: coarse) { @media not all and (any-hover: hover) { .gtrui [data-keyset] { display: none; } } }   /* a touch-only phone has no keys to remap */
.gtrui__big { font-size: 2.2rem; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.gtrui__stars { font-size: 1.5rem; color: #eeb26a; letter-spacing: 3px; margin: 2px 0 10px !important; }
.gtrui__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 16px; }
.gtrui__grid div { background: rgba(255, 238, 214, .06); border-radius: 10px; padding: 8px 10px; font-size: .8rem; color: #ddd5c8; }
.gtrui__grid b { display: block; font-size: 1.05rem; color: #f4efe6; font-variant-numeric: tabular-nums; }
.gtrui__pausebtn { position: absolute; top: max(14px, env(safe-area-inset-top, 0px)); right: max(14px, env(safe-area-inset-right, 0px)); display: none; }
.gtrui[data-s="play"] .gtrui__pausebtn { display: block; }
.gtrui__pads { position: absolute; left: 0; right: 0; bottom: 0; height: 26%; display: none; }
.gtrui[data-s="play"] .gtrui__pads.on { display: block; }
.gtrui__pads button { position: absolute; bottom: 0; height: 100%; border-radius: 16px 16px 0 0; background: transparent; border: 0; touch-action: none; }
.gtrui__calbig { font-size: 3rem; text-align: center; margin: 10px 0 !important; color: #eeb26a; }
.gtrui__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 480px) { .gtrui__panel { padding: 18px 16px; } .gtrui__grid { grid-template-columns: repeat(2, 1fr); } .gtrui__demo span { width: 44px; } .gtrui__demo i { width: 36px; height: 36px; } }
`;
const svg = (kind, cls) => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ' class="' + cls + '"' : ''}>${SVG_SHAPE[kind]}</svg>`;
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function el(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
function makeUI() {
  if (!document.getElementById('gtrui-css')) { const st = document.createElement('style'); st.id = 'gtrui-css'; st.textContent = CSS; document.head.appendChild(st); }
  const touch = matchMedia('(pointer: coarse)').matches, touchOnly = (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);
  const keysLine = 'press <kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><kbd>F</kbd><kbd>G</kbd> (or <kbd>1</kbd>&ndash;<kbd>5</kbd>)';
  const r = el(`<div class="gtrui playui" role="dialog" aria-label="Guitar game" data-s="load">
    <canvas aria-hidden="true"></canvas>
    <button type="button" class="gtrui__pausebtn" data-a="pause" aria-label="Pause">&#10074;&#10074; Pause</button>
    <div class="gtrui__pads" data-pads></div>
    <div class="gtrui__panel" data-p="load"><p>Tuning up&hellip;</p></div>
    <div class="gtrui__panel howcard" data-p="how" role="group" aria-labelledby="gHowH">
      <h2 id="gHowH">How to play</h2>
      <div class="gtrui__demo" data-demo aria-hidden="true"></div>
      <ul class="gtrui__list howcard__list">
        <li>Notes slide down the lanes. <b>Hit each note as it reaches the line</b>: ${touchOnly ? '<b>tap its lane</b>' : keysLine + ', or tap the lanes on a touch screen'}.</li>
        <li><b>Hold long notes</b>: keep ${touchOnly ? 'your finger' : 'the key'} down until the tail ends.</li>
        <li><b>Easy</b> has three or four lanes and one note at a time. <b>Normal</b> uses all five, adds chords (two notes at once) and can be failed if you miss too many.</li>
        <li>${touchOnly ? 'The <b>Pause</b> button pauses. <b>Put the guitar back</b> is in the menu.' : '<kbd>P</kbd> pauses. <kbd>Esc</kbd> puts the guitar back.'}</li>
      </ul>
      <div class="gtrui__row gtrui__foot howcard__foot"><button type="button" class="is-main howcard__go" data-a="play">Play &rarr;</button><button type="button" data-a="howback" hidden>Back to the menu</button></div>
    </div>
    <div class="gtrui__panel" data-p="menu" role="group" aria-labelledby="gMenuH">
      <h2 id="gMenuH">Play the guitar</h2><p class="gtrui__sub" data-count></p>
      <p class="gtrui__hint">Tip: turn your phone sideways for a wider highway.</p>
      <h3 id="gDiffH">Difficulty</h3>
      <div class="gtrui__row gtrui__levels" role="radiogroup" aria-labelledby="gDiffH"><button type="button" role="radio" data-lv="easy">Easy</button><button type="button" role="radio" data-lv="normal">Normal</button></div>
      <h3 id="gSongsH">Songs</h3>
      <ul class="gtrui__songs" data-songs aria-labelledby="gSongsH"></ul>
      <h3>More</h3>
      <div class="gtrui__row"><button type="button" data-a="how">Instructions</button><button type="button" data-a="settings">Settings</button><button type="button" data-a="quit">Put the guitar back</button></div>
    </div>
    <div class="gtrui__panel" data-p="settings" role="group" aria-labelledby="gSetH">
      <h2 id="gSetH">Settings</h2><p class="gtrui__sub">For this visit only. Changes apply straight away, even mid-song.</p>
      <h3>Sound</h3>
      <div class="gtrui__opts">
        <label>Volume <input type="range" min="0" max="1" step="0.05" data-vol aria-label="Volume"></label>
        <div class="gtrui__row"><button type="button" data-a="mute" aria-pressed="false">Sound: on</button><button type="button" data-a="cal">Timing: <span data-off>0</span> ms</button></div>
        <p class="gtrui__note">Sound is the same switch as the speaker button in the room.</p>
      </div>
      <h3>Accessibility</h3>
      <div class="gtrui__opts">
        <fieldset data-pals><legend>Colours</legend></fieldset>
        <label><input type="checkbox" data-set="big"> Bigger notes</label>
        <fieldset data-speeds><legend>Note speed</legend>
          <label><input type="radio" name="gspeed" value="normal"> Normal</label>
          <label><input type="radio" name="gspeed" value="slow"> Slower notes (more time to read them)</label>
          <label><input type="radio" name="gspeed" value="practice"> Practice (slowest, and Normal can&rsquo;t be failed)</label>
        </fieldset>
        <label><input type="checkbox" data-set="calmFx"> Reduce flashes and shake</label>
        <label><input type="checkbox" data-set="lefty"> Left-handed lane order</label>
        <fieldset data-keyset><legend>Keys (left to right)</legend><div class="gtrui__keys" data-keys></div>
          <p class="gtrui__note" data-keymsg>Choose a lane, then press the key you want for it.</p>
          <div class="gtrui__row"><button type="button" data-a="keysreset">Reset keys</button></div></fieldset>
      </div>
      <div class="gtrui__row gtrui__foot"><button type="button" class="is-main" data-a="setback">Done</button></div>
    </div>
    <div class="gtrui__panel" data-p="cal">
      <h2>Timing</h2><p class="gtrui__sub">Press any lane key (or tap below) on each click. The first four are a count-in.</p>
      <p class="gtrui__calbig" data-calbig>&ndash;</p>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="tap" style="flex:1;padding:22px">Tap</button></div>
      <p class="gtrui__note" data-calmsg style="margin-top:12px"></p>
      <div class="gtrui__row gtrui__foot"><button type="button" data-a="calgo">Start</button><button type="button" data-a="calreset">Reset to 0</button><button type="button" data-a="calback">Done</button></div>
    </div>
    <div class="gtrui__panel" data-p="pause"><h2>Paused</h2><p class="gtrui__sub" data-pinfo></p>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="resume">Resume</button><button type="button" data-a="restart">Restart</button><button type="button" data-a="settings">Settings</button><button type="button" data-a="menu">Songs</button><button type="button" data-a="quit">Put the guitar back</button></div></div>
    <div class="gtrui__panel" data-p="results"><h2 data-rh>Nice playing</h2><p class="gtrui__sub" data-rs></p>
      <p class="gtrui__big" data-rscore>0</p><p class="gtrui__stars" data-rstars aria-label=""></p>
      <div class="gtrui__grid"><div>Accuracy<b data-racc></b></div><div>Longest streak<b data-rstreak></b></div><div>Perfect<b data-rp></b></div><div>Good<b data-rg></b></div><div>Missed<b data-rm></b></div><div>Best this visit<b data-rbest></b></div></div>
      <div class="gtrui__row"><button type="button" class="is-main" data-a="restart">Retry</button><button type="button" data-a="menu">Songs</button><button type="button" data-a="quit">Put the guitar back</button></div></div>
    <p class="gtrui__sr" aria-live="polite" data-live></p>
  </div>`);
  document.body.appendChild(r);
  const $ = s => r.querySelector(s);
  ui = { root: r, cv: $('canvas'), g: $('canvas').getContext('2d'), songs: $('[data-songs]'), vol: $('[data-vol]'), live: $('[data-live]'), pads: $('[data-pads]'), touch, from: {}, capture: null };
  ui.vol.value = settings.vol; ui.vol.addEventListener('input', () => { settings.vol = +ui.vol.value; if (+ui.vol.value > 0 && ctx.sound && !ctx.sound()) ctx.sound(true); sound(); });
  r.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { e.stopPropagation(); act(b.getAttribute('data-a')); } });
  r.querySelectorAll('[data-lv]').forEach(b => b.addEventListener('click', () => { settings.level = b.getAttribute('data-lv'); paintSelect(); }));
  // settings
  $('[data-pals]').insertAdjacentHTML('beforeend', Object.entries(PALETTES).map(([k, p]) => `<label><input type="radio" name="gpal" value="${k}"> ${p.name}<span class="gtrui__sw" aria-hidden="true">${p.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span></label>`).join(''));
  r.querySelectorAll('input[name="gpal"]').forEach(i => i.addEventListener('change', () => { settings.palette = i.value; paintSettings(); }));
  r.querySelectorAll('input[name="gspeed"]').forEach(i => i.addEventListener('change', () => { settings.speed = i.value; applyLive(); paintSettings(); }));
  r.querySelectorAll('[data-set]').forEach(i => i.addEventListener('change', () => { settings[i.getAttribute('data-set')] = i.checked; paintSettings(); }));
  for (let i = 0; i < 5; i++) {   // touch: one pad per on-screen lane position, placed over the frets every frame
    const b = el(`<button type="button" tabindex="-1" aria-hidden="true"></button>`); b.dataset.pos = i;
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} press(posLane(i), e.timeStamp); });
    const up = e => { e.preventDefault(); release(posLane(i), e.timeStamp); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    ui.pads.appendChild(b);
  }
  ui.pads.classList.toggle('on', touch);
  window.addEventListener('keydown', keyDown, true); window.addEventListener('keyup', keyUp, true); window.addEventListener('blur', blurAll);
  document.addEventListener('visibilitychange', onHidden); window.addEventListener('resize', resize); document.addEventListener('room:sound', sound);
  resize(); paintSettings();
}
const order = lanes => laneOrder(lanes, settings.lefty);
function posLane(pos) { const n = game ? game.lanes : 5; return pos < n ? order(n)[pos] : -1; }
function lanePos(lane, n) { return order(n).indexOf(lane); }
function screen(s, from) {
  if (from !== undefined) ui.from[s] = from;
  ui.root.setAttribute('data-s', s);
  if (s === 'how') { ui.root.querySelector('[data-a="howback"]').hidden = ui.from.how !== 'menu'; ui.root.querySelector('[data-a="play"]').hidden = ui.from.how === 'menu'; paintDemo(); }
  if (s === 'settings') paintSettings();
  const f = { how: ui.from.how === 'menu' ? '[data-a="howback"]' : '[data-a="play"]', menu: null, settings: '[data-vol]', pause: '[data-a="resume"]', results: '[data-a="restart"]', cal: '[data-a="calgo"]' }[s];
  setTimeout(() => {
    if (!ui) return;
    if (s === 'menu') { const sel = ui.root.querySelector('[data-song="' + settings.sel + '"]') || ui.root.querySelector('[data-songs] button'); if (sel) sel.focus({ preventScroll: true }); return; }
    const b = f && ui.root.querySelector('[data-p="' + s + '"] ' + f); if (b) b.focus({ preventScroll: true });
  }, 20);
}
function goBack() {   // Esc: one level up; from the top it puts the guitar back
  const s = ui.root.getAttribute('data-s'), to = backOf(s, ui.from[s]);
  if (s === 'cal') calStop();
  if (to === null) return close();
  if (to === 'menu' && game) endSong();
  if (to === 'menu') paintSelect();
  screen(to);
}
function sound() {   // the game's own volume, under the site's master switch (the room's speaker button)
  const on = !ctx || !ctx.sound ? true : ctx.sound();
  if (A) A.volume(settings.vol, false);
  if (ui) { const m = ui.root.querySelector('[data-a="mute"]'); m.setAttribute('aria-pressed', String(!on)); m.textContent = on ? 'Sound: on' : 'Sound: off'; }
}
function paintDemo() {   // the five lanes on the How to play screen: colour, shape and key
  const n = 5, o = order(n), col = laneColors(settings.palette);
  ui.root.querySelector('[data-demo]').innerHTML = o.map((lane, pos) => `<span style="--c:${col[lane]}"><i>${svg(LANE_SHAPES[lane])}</i>${ui.touch && (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches) ? '' : keyName(settings.keys[pos])}</span>`).join('');
}
function paintSettings() {
  if (!ui) return; const r = ui.root;
  r.querySelectorAll('input[name="gpal"]').forEach(i => { i.checked = i.value === settings.palette; });
  r.querySelectorAll('input[name="gspeed"]').forEach(i => { i.checked = i.value === settings.speed; });
  r.querySelectorAll('[data-set]').forEach(i => { i.checked = !!settings[i.getAttribute('data-set')]; });
  r.querySelector('[data-off]').textContent = Math.round(settings.offset * 1000);
  const col = laneColors(settings.palette), o = order(5);
  r.querySelector('[data-keys]').innerHTML = o.map((lane, pos) => `<button type="button" data-a="key" data-pos="${pos}" aria-pressed="${ui.capture === pos}" aria-label="Lane ${pos + 1} (${LANE_SHAPES[lane]}): key ${keyName(settings.keys[pos])}${ui.capture === pos ? ', press a key' : ''}" style="--c:${col[lane]}">${svg(LANE_SHAPES[lane])}<span>${ui.capture === pos ? '…' : keyName(settings.keys[pos])}</span></button>`).join('');
  if (r.getAttribute('data-s') === 'how') paintDemo();
  sound(); applyLive();
}
function applyLive() { if (game) game.sc.canFail = game.lv === 'normal' && settings.speed !== 'practice'; }   // settings reach a song in progress straight away
function paintSelect() {
  ui.root.querySelectorAll('[data-lv]').forEach(b => b.setAttribute('aria-checked', String(b.getAttribute('data-lv') === settings.level)));
  const unlocked = !!(ctx.unlocked && ctx.unlocked()), shown = visibleSongs(CHARTS, unlocked), locked = CHARTS.filter(c => c.bonus && !unlocked);
  ui.root.querySelector('[data-count]').textContent = countWord(shown.length) + ' old tunes, free for anyone to play.';
  ui.songs.innerHTML = shown.map(i => { const c = CHARTS[i];
    const b = best[c.id + '|' + settings.level];
    return `<li><button type="button" class="gtrui__song" data-song="${i}"><b>${c.title}</b><span class="r gtrui__dots" role="img" aria-label="Difficulty ${c.stars} of 5">${'<i class="on"></i>'.repeat(c.stars)}${'<i></i>'.repeat(5 - c.stars)}</span>
      <small>${c.composer}, ${c.year < 1600 ? 'c. ' : ''}${c.year} &middot; ${fmtLen(c.seconds)}</small><small class="r">${c.level}${b ? ' &middot; best ' + b.score.toLocaleString() + ' ' + '&#9733;'.repeat(b.stars) : ''}</small></button></li>`;
  }).join('') + locked.map(() => `<li class="gtrui__locked" data-locked>${LOCK}<b>Bonus song (locked)</b><span>Find everything in the room to unlock</span></li>`).join('');
  ui.songs.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); settings.sel = +b.getAttribute('data-song'); startSong(settings.sel); }));
  sound();
}
function act(a) {
  if (a === 'quit') return close();
  if (a === 'pause') return pause();
  if (a === 'resume') return resume();
  if (a === 'play') { introSeen = true; paintSelect(); return screen('menu'); }
  if (a === 'how') return screen('how', 'menu');
  if (a === 'howback') { paintSelect(); return screen('menu'); }
  if (a === 'settings') return screen('settings', ui.root.getAttribute('data-s') === 'pause' ? 'pause' : 'menu');
  if (a === 'setback') { endCapture(); return goBack(); }
  if (a === 'menu') { endSong(); paintSelect(); return screen('menu'); }
  if (a === 'restart') { const i = game ? game.idx : settings.sel; endSong(); return startSong(i); }
  if (a === 'mute') { if (ctx.sound) ctx.sound(!ctx.sound()); return sound(); }
  if (a === 'cal') { screen('cal'); return calReset(); }
  if (a === 'calback') { calStop(); return screen('settings'); }
  if (a === 'calgo') return calStart();
  if (a === 'calreset') { settings.offset = 0; settings.calibrated = false; return calMsg('Timing reset to 0 ms.'); }
  if (a === 'tap') return calTap(performance.now());
  if (a === 'keysreset') { settings.keys = DEFAULT_KEYS.slice(); endCapture(); return keyMsg('Keys reset to A S D F G.'); }
  if (a === 'key') { const b = document.activeElement && document.activeElement.closest('[data-pos]'); return startCapture(b ? +b.getAttribute('data-pos') : 0); }
}
/* remapping a key: choose the lane, press the key (Esc cancels). A key already used by another lane swaps with it. */
function startCapture(pos) { ui.capture = pos; paintSettings(); keyMsg('Press the key for lane ' + (pos + 1) + ' (Esc cancels).'); const b = ui.root.querySelector('[data-keys] [data-pos="' + pos + '"]'); if (b) b.focus({ preventScroll: true }); }
function endCapture() { if (ui && ui.capture !== null) { const pos = ui.capture; ui.capture = null; paintSettings(); const b = ui.root.querySelector('[data-keys] [data-pos="' + pos + '"]'); if (b) b.focus({ preventScroll: true }); } }
function setKey(pos, code) { const other = settings.keys.indexOf(code); if (other >= 0 && other !== pos) settings.keys[other] = settings.keys[pos]; settings.keys[pos] = code; keyMsg('Lane ' + (pos + 1) + ' is now ' + keyName(code) + '.'); }
function keyMsg(s) { const m = ui.root.querySelector('[data-keymsg]'); m.textContent = s; ui.live.textContent = s; paintSettings(); }

/* ---------------------------------------------------------------- playing a song */
function startSong(i) {
  const chart = CHARTS[i], lv = settings.level, notes = notesOf(chart, lv), tm = tempoMap(chart.tempo), spb = 60 / chart.tempo[0][1];
  if (ctx.sound) ctx.sound(true);   // starting a song switches the site's sound on (the speaker button shows it)
  if (ctx.music) ctx.music.claim({ pause: () => pause() });   // one music source at a time: a record that is playing waits until you put the guitar back
  sound();
  A.prepare([...new Set(notes.map(n => n.pitch))]);
  const back = [];
  for (const [b, k] of chart.drums) back.push({ t: tm.time(b), f: at => A.drum(k, at, b % 1 ? .75 : 1) });
  for (const [b, p, d] of chart.bass) back.push({ t: tm.time(b), f: at => A.bass(p, at, tm.time(b + d) - tm.time(b)) });
  for (const [b, root, minor, d] of chart.pad) back.push({ t: tm.time(b), f: at => A.pad(root, minor, at, tm.time(b + d) - tm.time(b)) });
  const count = Math.round(4 * spb * 1000) / 1000;   // a count-in of four clicks
  for (let k = 1; k <= 4; k++) back.push({ t: -k * spb, f: at => A.click(at, k === 4) });
  back.sort((a, b) => a.t - b.t);
  game = { idx: i, chart, lv, notes, tm, lanes: chart[lv].lanes, sc: new Scorer(notes.length, lv === 'normal'), m: new Matcher(notes), clock: new Clock(), back, bi: 0,
    held: new Map(), down: [0, 0, 0, 0, 0], fx: [], last: -1e9, end: Math.max(chart.seconds, notes.length ? (notes[notes.length - 1].end || notes[notes.length - 1].t) : 0) + 1.2, over: false, hits: [], late: 0, lead: 1 };
  applyLive();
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
  if (!game || game.clock.paused || game.over || lane < 0 || lane >= game.lanes) return;
  if (game.down[lane]) return; game.down[lane] = 1;
  const t = songNow(p) - settings.offset, r = game.m.press(lane, t);
  if (r) {
    const m0 = game.sc.mult; game.sc.hit(r.kind); game.hits.push(r.diff);
    if (game.sc.mult > m0 && ctx.sfx) ctx.sfx.chime(game.sc.mult);   // the multiplier went up: a soft two-note chime, well under the song
    const n = r.note, held = n.end > 0, h = A.pluck(n.pitch, ac.currentTime, held ? n.end - t : 0);
    if (held) game.held.set(lane, { n, h, last: Math.max(t, n.t) });
    game.fx.push({ lane, t: performance.now(), k: r.kind });
  } else { A.thunk(ac.currentTime); game.sc.stray(); if (game.sc.canFail) game.fx.push({ lane, t: performance.now(), k: 'X' }); }
}
function release(lane, p) {
  if (!game || lane < 0) return; game.down[lane] = 0;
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
  $('[data-rs]').textContent = g.chart.title + ' · ' + (g.lv === 'easy' ? 'Easy' : 'Normal') + (failed ? ' · the crowd lost you, that one is hard on Normal (Practice in Settings can’t be failed)' : '');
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
  game.down = [0, 0, 0, 0, 0]; screen('play'); schedule(); timer = setInterval(schedule, 25);
}
function onHidden() { if (document.hidden) { pause(); if (cal) calStop(); } }

/* ---------------------------------------------------------------- keys */
function laneOfKey(code) { return laneForKey(code, settings.keys, game ? game.lanes : 5, settings.lefty); }
function keyDown(e) {
  if (!active) return;
  if (ui.capture !== null) {   // remapping: the next key is the new one (Esc cancels)
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key !== 'Escape' && !/^(Tab|Shift|Control|Alt|Meta|Escape|Enter)/.test(e.code || e.key)) setKey(ui.capture, e.code);
    endCapture(); return;
  }
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); const s = ui.root.getAttribute('data-s'); if (s === 'play' || s === 'pause') return close(); return goBack(); }
  const s = ui.root.getAttribute('data-s'), lane = laneOfKey(e.code);
  if (s === 'play') {
    if (e.code === 'KeyP' && !settings.keys.includes('KeyP') || (e.key === ' ' && !settings.keys.includes('Space'))) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) pause(); return; }
    if (lane !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) press(lane, e.timeStamp); return; }
  } else if (s === 'cal' && lane !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) calTap(e.timeStamp); return; }
  else if (s === 'pause' && e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); resume(); return; }
  else if (s === 'menu' && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && document.activeElement && document.activeElement.closest('[data-songs]')) {
    const bs = [...ui.songs.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    e.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, (i < 0 ? 0 : i) + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  }
  if (/^(Key[A-Z]|Digit\d|Space)$/.test(e.code) || /^Arrow/.test(e.key)) { if (!/INPUT/.test(e.target.tagName || '')) e.stopImmediatePropagation(); }   // nothing reaches the walking controls
}
function keyUp(e) { if (!active) return; const lane = laneOfKey(e.code); if (lane !== undefined) { e.stopImmediatePropagation(); release(lane, e.timeStamp); } }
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
  const g = ui.g, G = geo(), t = songNow(), tr = travelTime(game.lv, settings.speed), calm = calmFx(), now = performance.now();
  const COL = laneColors(settings.palette), hc = settings.palette === 'contrast', big = settings.big ? 1.3 : 1, P = lane => lanePos(lane, G.lanes);
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  // the highway
  const a = proj(G, 0, 1), b = proj(G, G.lanes, 1), c = proj(G, G.lanes, -.08), d = proj(G, 0, -.08);
  const grad = g.createLinearGradient(0, a.y, 0, c.y); grad.addColorStop(0, hc ? 'rgba(0,0,0,0)' : 'rgba(20,16,13,0)'); grad.addColorStop(.25, hc ? 'rgba(0,0,0,.9)' : 'rgba(20,16,13,.78)'); grad.addColorStop(1, hc ? 'rgba(0,0,0,.96)' : 'rgba(20,16,13,.9)');
  g.fillStyle = grad; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
  g.lineWidth = hc ? 1.5 : 1; g.strokeStyle = hc ? 'rgba(255,255,255,.4)' : 'rgba(255,238,214,.14)';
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
    const p0 = proj(G, P(n.lane) + .5, u0), p1 = proj(G, P(n.lane) + .5, u1), w0 = G.laneW * .13 * big * p0.s, w1 = G.laneW * .13 * big * p1.s;
    g.fillStyle = s === 2 ? 'rgba(140,130,120,.35)' : COL[n.lane]; g.globalAlpha = holding ? 1 : .75;
    g.beginPath(); g.moveTo(p0.x - w0, p0.y); g.lineTo(p1.x - w1, p1.y); g.lineTo(p1.x + w1, p1.y); g.lineTo(p0.x + w0, p0.y); g.fill(); g.globalAlpha = 1;
  }
  for (let k = vis.length - 1; k >= 0; k--) {
    const [n, u, s] = vis[k]; if (s === 1 || u > 1.02 || u < -.2) continue;
    const p = proj(G, P(n.lane) + .5, u), rx = Math.min(G.laneW * .48, G.laneW * .38 * big) * p.s, ry = rx * .5, col = s === 2 ? '#6f675f' : COL[n.lane];
    g.globalAlpha = s === 2 ? .35 : Math.min(1, (1.02 - u) * 6);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(p.x, p.y + ry * .35, rx, ry, 0, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.ellipse(p.x, p.y, rx, ry, 0, 0, 7); g.fill();
    if (hc) { g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke(); }
    g.fillStyle = ink(col); drawShape(g, LANE_SHAPES[n.lane], p.x, p.y, rx * .46, .55);   // the lane's shape on every note
    g.globalAlpha = 1;
  }
  // the frets on the hit line, with their shape and (on a keyboard) their key below
  for (let pos = 0; pos < G.lanes; pos++) {
    const lane = posLane(pos), p = proj(G, pos + .5, 0), r = G.laneW * .36, on = game.down[lane], col = COL[lane];
    g.lineWidth = hc ? 5 : 4; g.strokeStyle = col; g.fillStyle = on ? col : (hc ? '#000' : 'rgba(20,16,13,.85)');
    g.beginPath(); g.ellipse(p.x, p.y, r, r * .5, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = on ? ink(col) : col; drawShape(g, LANE_SHAPES[lane], p.x, p.y, r * .42, .55);
    if (!ui.touch && W > 520) { g.fillStyle = 'rgba(244,239,230,.9)'; g.font = '700 13px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText(keyName(settings.keys[pos]), p.x, p.y + r * .5 + 8); }
  }
  // hits: a ring and a word (just the word, still, with reduced flashes or reduced motion)
  game.fx = game.fx.filter(f => now - f.t < 450);
  for (const f of game.fx) {
    const age = (now - f.t) / 450, p = proj(G, P(f.lane) + .5, 0), col = f.k === 'P' ? '#fff4d6' : f.k === 'G' ? '#cfe8ff' : '#ff6b62';
    if (!calm && (f.k === 'P' || f.k === 'G')) { g.strokeStyle = COL[f.lane]; g.globalAlpha = 1 - age; g.lineWidth = 3; g.beginPath(); g.ellipse(p.x, p.y, G.laneW * (.4 + age * .5), G.laneW * (.2 + age * .25), 0, 0, 7); g.stroke(); }
    g.globalAlpha = calm ? Math.min(1, 1.6 - age * 1.6) : 1 - age; g.fillStyle = col; g.font = '800 ' + Math.round(Math.max(13, G.laneW * .2)) + 'px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(f.k === 'P' ? 'Perfect' : f.k === 'G' ? 'Good' : 'Miss', p.x, p.y - G.laneW * (.55 + (calm ? 0 : age * .3))); g.globalAlpha = 1;
  }
  // score, multiplier, streak, rock meter, progress
  const sc = game.sc, left = proj(G, 0, 0).x, right = proj(G, G.lanes, 0).x, roomy = left > 150;   // a narrow (portrait) screen puts the score top left
  const sx = roomy ? left - 18 : 14, sy = roomy ? G.yH - 40 : 92; g.textAlign = roomy ? 'right' : 'left';
  g.textBaseline = 'alphabetic'; g.fillStyle = '#f4efe6'; g.font = '800 26px Inter, system-ui, sans-serif'; g.fillText(sc.score.toLocaleString(), sx, sy);
  g.font = '600 14px Inter, system-ui, sans-serif'; g.fillStyle = '#ddd5c8'; g.fillText(sc.streak ? sc.streak + ' in a row' : '', sx, sy + 22);
  if (settings.speed === 'practice') { g.fillStyle = '#e9c79a'; g.fillText('Practice', sx, sy + 42); }
  const m = sc.mult; g.fillStyle = m > 1 ? ['#f4efe6', '#f4efe6', '#f2c230', '#f08a2c', '#e0443c'][m] : 'rgba(244,239,230,.6)'; g.font = '800 ' + (m > 1 ? 30 : 22) + 'px Inter, system-ui, sans-serif'; g.fillText('×' + m, sx, sy - 34);
  const mh = Math.min(220, H * .32), mx = Math.min(right + 22, W - 20), my = roomy ? G.yH - mh : 120;   // the rock meter: low is red, high is green
  g.fillStyle = 'rgba(20,16,13,.8)'; g.fillRect(mx, my, 12, mh);
  const v = sc.meter; g.fillStyle = v < .25 ? '#e0443c' : v < .55 ? '#f2c230' : '#3fbf4f'; g.fillRect(mx, my + mh * (1 - v), 12, mh * v);
  g.strokeStyle = 'rgba(255,238,214,.3)'; g.lineWidth = 1; g.strokeRect(mx + .5, my + .5, 11, mh - 1);
  const pr = Math.max(0, Math.min(1, t / game.chart.seconds)); g.fillStyle = 'rgba(255,238,214,.18)'; g.fillRect(a.x, a.y - 10, b.x - a.x, 3); g.fillStyle = '#eeb26a'; g.fillRect(a.x, a.y - 10, (b.x - a.x) * pr, 3);
  if (t < 0) { const beatsLeft = Math.ceil(-t / (60 / game.chart.tempo[0][1])); if (beatsLeft <= 4) { g.textAlign = 'center'; g.fillStyle = '#eeb26a'; g.font = '800 54px Inter, system-ui, sans-serif'; g.fillText(beatsLeft, G.cx, H * .45); } }
  // the touch pads sit over the frets (one per on-screen position)
  if (ui.touch) { const bs = ui.pads.children; for (let i = 0; i < 5; i++) { const s = bs[i]; if (i >= G.lanes) { s.style.display = 'none'; continue; } s.style.display = 'block'; const l = proj(G, i, -.05).x, r = proj(G, i + 1, -.05).x; s.style.left = l + 'px'; s.style.width = (r - l) + 'px'; } }
}

/* ---------------------------------------------------------------- open and close */
async function open(c) {
  ctx = c; T = c.T; active = true; base = null;
  ac = ctx.audio(); if (!ac) { ctx.exit(); return; }
  if (!A || A.ctx !== ac) A = makeAudio(ac, ctx.out ? ctx.out() : null);
  makeUI(); sound();
  base = poses(); setOrder(30); liftTo = 1; ctx.hook(hook); ctx.view(view()); ctx.dim(.6);
  paintSelect();
  if (ctx.song !== undefined && CHARTS[ctx.song]) { introSeen = true; settings.sel = ctx.song; startSong(ctx.song); return; }   // came from the reward card's bonus song button
  if (introSeen) screen('menu'); else screen('how', 'first');
}
function close() {
  if (!active) return; active = false;
  endSong(); calStop(); cancelAnimationFrame(raf);
  if (ctx.music) ctx.music.release();   // the record that was playing (if any) carries on
  window.removeEventListener('keydown', keyDown, true); window.removeEventListener('keyup', keyUp, true); window.removeEventListener('blur', blurAll);
  document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('resize', resize); document.removeEventListener('room:sound', sound);
  if (ui) { ui.root.remove(); ui = null; }
  ctx.view(null); ctx.dim(0); liftTo = 0; ctx.kick();
}
function done() { setOrder(0); ctx.hook(null); ctx.exit(); }

if (typeof window !== 'undefined') window.__mrPlay = window.__mrPlay || {};
if (typeof window !== 'undefined') window.__mrPlay.guitar = {
  open,
  debug: {   // for the automated checks
    state: () => game && { id: game.chart.id, lv: game.lv, t: songNow(), over: game.over, paused: game.clock.paused, score: game.sc.score, P: game.sc.P, G: game.sc.G, M: game.sc.M, total: game.notes.length, best: game.sc.best, mult: game.sc.mult, meter: game.sc.meter, failed: game.sc.failed, canFail: game.sc.canFail, hits: game.hits.slice(), screen: ui && ui.root.getAttribute('data-s'), live: A.live.size, late: game.late, lead: game.lead, pos: game.clock.pos, travel: travelTime(game.lv, settings.speed) },
    screen: () => ui && ui.root.getAttribute('data-s'),
    colors: () => laneColors(settings.palette).slice(), order: n => order(n || 5),
    bot: on => { botOn = on; }, start: (i, lv) => { settings.level = lv; startSong(i); }, pause, resume, live: () => A ? A.live.size : 0, active: () => active, charts: CHARTS.map(c => ({ id: c.id, seconds: c.seconds })),
    settings
  }
};
