/* The record player on the bedside table, playable. Loaded the first time you click it or the crate beside it
   (assets/js/play-records.js). Six public-domain records, and a seventh once everything in the room is found (see CREDITS.md).
   Screens: How to use (first time) -> the crate (choose a record) -> the player. Esc goes back one level, then puts it back.
   The model's moving parts (play/records-core.js has the measurements): the platter and the record stay where they were baked
   (so their light is exactly right) and the spin shows in the label's art, the strobe dots on the platter's rim and the arm;
   the tonearm swings on its real bearing and its needle follows the groove. A record keeps playing after you put the player
   back (unless you switch that off): the "Now playing" button by the speaker (site.js) pauses, stops or reopens it.
   Settings last for the visit only (nothing is stored). */
import { RECORDS, visibleRecords, yearText, fmtTime, spinPeriod, ARM, needleAt, angleForRadius, armAngleFor, timeForArmAngle, angleToward, Deck, keyAction } from './records-core.js';
import { makeRecordAudio } from './records-audio.js';

const settings = { vol: .8, crackle: true, playAll: true, keep: true };   // memory only: kept for the visit, never stored
let introSeen = false, pending = false, ctx = null, T = null, ui = null, A = null, ac = null, deck = null, active = false, G3 = null, seq = [], heldByLock = false, kept = {}, lastT = -1;
const calm = () => !!(ctx && ctx.calm);
const REST = angleForRadius(ARM.rRest), A_OUT = angleForRadius(ARM.rOut + .004), A_IN = angleForRadius(ARM.rIn), ARM_SPEED = 1.7;   // radians; rad/s when it swings by itself
// what the 3D parts are doing: arm angle and lift (0 down, 1 up), record height above the platter, platter speed (0..1) and angle
const V = { arm: 0, armTo: 0, lift: 0, liftTo: 0, disc: 0, swap: null, w: 0, spinTo: 0, ang: 0, drag: null };

/* ---------------------------------------------------------------- record art: sleeves and labels, drawn (no image files) */
function motif(g, rec, s, ink, accent) {   // s: the size of the square it is drawn in, centred on 0, 0
  const k = s / 100; g.save(); g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round';
  switch (rec.art) {
    case 'moon': g.beginPath(); g.arc(0, 0, 26 * k, 0, 7); g.fill(); g.fillStyle = rec.colors[0]; g.beginPath(); g.arc(11 * k, -7 * k, 23 * k, 0, 7); g.fill();
      g.fillStyle = accent; [[-30, -28, 2.2], [24, 24, 1.6], [34, -30, 1.4], [-20, 30, 1.2]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7); g.fill(); }); break;
    case 'columns': for (let i = -1; i <= 1; i++) { g.fillRect((i * 22 - 5) * k, -22 * k, 10 * k, 44 * k); g.fillRect((i * 22 - 8) * k, -26 * k, 16 * k, 4 * k); g.fillRect((i * 22 - 8) * k, 22 * k, 16 * k, 4 * k); }
      g.fillStyle = accent; g.fillRect(-34 * k, -32 * k, 68 * k, 5 * k); break;
    case 'stars': g.fillStyle = accent; for (let i = 0; i < 14; i++) { const a = i * 2.39996, r = (8 + i * 2.4) * k; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, (1 + (i % 3) * .7) * k, 0, 7); g.fill(); }
      g.lineWidth = 2.2 * k; g.beginPath(); for (let x = -36; x <= 36; x += 2) { const y = 22 + Math.sin(x / 9) * 4; x === -36 ? g.moveTo(x * k, y * k) : g.lineTo(x * k, y * k); } g.stroke(); break;
    case 'waves': g.lineWidth = 3 * k; for (let j = -2; j <= 2; j++) { g.strokeStyle = j % 2 ? accent : ink; g.beginPath(); for (let x = -36; x <= 36; x += 2) { const y = j * 10 + Math.sin(x / 7 + j) * 5; x === -36 ? g.moveTo(x * k, y * k) : g.lineTo(x * k, y * k); } g.stroke(); } break;
    case 'fullmoon': g.beginPath(); g.arc(0, -8 * k, 20 * k, 0, 7); g.fill(); g.lineWidth = 2.4 * k; g.strokeStyle = accent;
      for (let j = 0; j < 4; j++) { const w = 22 - j * 5; g.beginPath(); g.moveTo(-w * k, (22 + j * 5) * k); g.lineTo(w * k, (22 + j * 5) * k); g.stroke(); } break;
    case 'steps': for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? accent : ink; g.fillRect((-33 + i * 11) * k, (18 - i * 8) * k, 11 * k, (14 + i * 8) * k); } break;
    case 'rag': for (let i = 0; i < 7; i++) g.fillRect((-33 + i * 9.6) * k, 0, 8 * k, 30 * k); g.fillStyle = accent;
      for (const i of [0, 1, 3, 4, 5]) g.fillRect((-27.5 + i * 9.6) * k, 0, 5 * k, 18 * k); g.fillStyle = ink; g.font = `800 ${16 * k}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.fillText('RAG', 0, -14 * k); break;
  }
  g.restore();
}
function drawCover(cv, rec, px) {   // a sleeve: the record's colour, its picture, the title along the bottom
  const d = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = Math.round(px * d); const g = cv.getContext('2d'), s = cv.width;
  g.fillStyle = rec.colors[0]; g.fillRect(0, 0, s, s);
  g.fillStyle = 'rgba(255,255,255,.05)'; for (let y = 0; y < s; y += 4 * d) g.fillRect(0, y, s, d);   // a little texture, like card stock
  g.save(); g.translate(s / 2, s * .42); motif(g, rec, s * .72, rec.colors[1], rec.colors[2]); g.restore();
  g.fillStyle = rec.colors[1]; g.font = `800 ${Math.round(s * .085)}px Inter, system-ui, sans-serif`; g.textBaseline = 'alphabetic';
  g.fillText(rec.composer.split(' ').slice(-1)[0].toUpperCase(), s * .07, s * .9);
}
function drawLabel(cv, rec) {   // the paper label in the middle of the record (it turns with the record)
  const s = cv.width, g = cv.getContext('2d'), c = s / 2; g.clearRect(0, 0, s, s);
  g.fillStyle = rec.colors[2]; g.fillRect(0, 0, s, s);
  g.fillStyle = rec.colors[0]; g.beginPath(); g.arc(c, c, s * .49, 0, 7); g.fill();
  g.save(); g.translate(c, c - s * .16); motif(g, rec, s * .32, rec.colors[1], rec.colors[2]); g.restore();
  g.fillStyle = rec.colors[1]; g.textAlign = 'center'; g.font = `700 ${Math.round(s * .062)}px Inter, system-ui, sans-serif`;
  g.fillText(rec.title.length > 22 ? rec.title.split(':')[0] : rec.title, c, c + s * .19); g.font = `500 ${Math.round(s * .05)}px Inter, system-ui, sans-serif`; g.fillText(rec.composer, c, c + s * .27);
  g.fillStyle = '#1a1512'; g.beginPath(); g.arc(c, c, s * .035, 0, 7); g.fill();   // the spindle hole
}

/* ---------------------------------------------------------------- the 3D parts */
function setup3D() {
  if (G3) return G3;
  const P = ctx.parts || {}, n = k => P[k];
  if (!n('arm') || !n('label') || !n('disc') || !n('platter')) return null;
  const meshOf = o => { let m = null; o.traverse(x => { if (!m && x.isMesh) m = x; }); return m; };
  const rest = {}; ['arm', 'disc', 'label', 'platter'].forEach(k => { rest[k] = { p: n(k).position.clone(), q: n(k).quaternion.clone() }; });
  const ln = meshOf(n('label')), geo = ln.geometry, pos = geo.attributes.position;
  // the label's art: planar coordinates across the label (its own mesh, so nothing else changes), lit like the label was
  const bb = new T.Box3().setFromBufferAttribute(pos), uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x || 1); uv[i * 2 + 1] = 1 - (pos.getZ(i) - bb.min.z) / (bb.max.z - bb.min.z || 1); }
  const artUV = new T.BufferAttribute(uv, 2);   // set with the art material (the first time a record goes on): until then the label keeps its own look
  const lcv = document.createElement('canvas'); lcv.width = lcv.height = 256;
  const tex = new T.CanvasTexture(lcv); tex.colorSpace = T.SRGBColorSpace; tex.center.set(.5, .5); tex.anisotropy = 4;
  const baseMat = ln.material, artMat = ctx.lit(baseMat, { map: tex });
  // runtime detail, lit by the baked light at the nearest spot of the part it sits on (so it matches at every hour)
  ctx.scene.updateMatrixWorld(true);
  const uvAt = (mesh, w) => {   // the lightmap coordinate of the mesh's vertex nearest to world point w
    const p = mesh.geometry.attributes.position, u1 = mesh.geometry.attributes.uv1 || mesh.geometry.attributes.uv; if (!u1) return [.5, .5];
    const inv = mesh.matrixWorld.clone().invert(), l = w.clone().applyMatrix4(inv); let bi = 0, bd = 1e9;
    for (let i = 0; i < p.count; i++) { const d = (p.getX(i) - l.x) ** 2 + (p.getY(i) - l.y) ** 2 + (p.getZ(i) - l.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return [u1.getX(bi), u1.getY(bi)];
  };
  const withUV1 = (g, u) => { const c = g.attributes.position.count, a = new Float32Array(c * 2); for (let i = 0; i < c; i++) { a[i * 2] = u[0]; a[i * 2 + 1] = u[1]; } g.setAttribute('uv1', new T.BufferAttribute(a, 2)); return g; };
  const pm = meshOf(n('platter')), am = meshOf(n('arm')), spW = new T.Vector3(); n('platter').getWorldPosition(spW);
  // strobe dots round the platter's rim: they turn with the platter (the dots are what you watch on a real one)
  const N = 90, R = .1528, dots = [], y0 = .0045, y1 = .0085, hw = .0016;
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), tx = -s * hw, tz = c * hw, x = c * R, z = s * R;
    dots.push(x - tx, y0, z - tz, x + tx, y1, z + tz, x + tx, y0, z + tz, x - tx, y0, z - tz, x - tx, y1, z - tz, x + tx, y1, z + tz); }   // facing out
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(new Float32Array(dots), 3));
  withUV1(dg, uvAt(pm, spW.clone().add(new T.Vector3(R, .006, 0))));
  const strobe = new T.Mesh(dg, ctx.lit(pm.material, { color: 0xcfcac2 })); strobe.position.copy(spW); strobe.frustumCulled = false; ctx.scene.add(strobe);
  // the stylus under the head shell: a tiny diamond-tipped cone, on the arm (it swings with it)
  const tip = new T.Vector3(ARM.needle[0], .5636, ARM.needle[1]), top = .0055, rr = .0012, sv = [];
  for (let i = 0; i < 4; i++) { const a0 = i / 4 * Math.PI * 2, a1 = (i + 1) / 4 * Math.PI * 2; sv.push(0, 0, 0, Math.cos(a1) * rr, top, Math.sin(a1) * rr, Math.cos(a0) * rr, top, Math.sin(a0) * rr); }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(new Float32Array(sv), 3)); withUV1(sg, uvAt(am, tip));
  const stylus = new T.Mesh(sg, ctx.lit(am.material, { color: 0x9a948c, side: 2 })); n('arm').add(stylus); stylus.position.copy(n('arm').worldToLocal(tip.clone())); stylus.frustumCulled = false;
  // the speed light: a small amber dot on the 33 or the 45 button (it glows, so it is not lit by the room)
  const led = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: 0xffb347, side: 2 })), lv = [];
  for (let i = 0; i < 12; i++) { const a0 = i / 12 * Math.PI * 2, a1 = (i + 1) / 12 * Math.PI * 2; lv.push(0, 0, 0, Math.cos(a1) * .0022, 0, -Math.sin(a1) * .0022, Math.cos(a0) * .0022, 0, -Math.sin(a0) * .0022); }
  led.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(lv), 3)); led.visible = false; ctx.scene.add(led);
  G3 = { P, rest, lcv, tex, artMat, artUV, baseMat, ln, strobe, stylus, led, art: null, spW, order: [ctx.node, P.platter, P.disc, P.label, P.arm, strobe, led] };
  return G3;
}
function setOrder(o) { if (G3) G3.order.forEach(n => n && n.traverse(m => { if (m.isMesh) m.renderOrder = o; })); }   // drawn after the dimming, so the turntable stays bright while you use it
function setArt(rec) { if (!G3 || G3.art === rec) return; G3.art = rec; drawLabel(G3.lcv, rec); G3.tex.needsUpdate = true; if (G3.ln.material !== G3.artMat) { G3.ln.geometry.setAttribute('uv', G3.artUV); G3.ln.material = G3.artMat; } ctx.kick(); }

const ease = x => x * x * (3 - 2 * x);
let qTmp = null, yAxis = null, vTmp = null;   // made once: nothing is allocated per frame
function hook(dt) {
  const G = G3; if (!G) return false;
  let busy = false;
  // the platter: up to speed in about a second, slows to a stop over about two
  const wT = V.spinTo * Math.PI * 2 / spinPeriod(deck ? deck.speed : 33);
  if (V.w !== wT) { V.w += (wT - V.w) * (calm() ? 1 : 1 - Math.exp(-dt * (V.spinTo ? 3.2 : 1.7))); if (Math.abs(V.w - wT) < .02) V.w = wT; busy = true; }
  if (V.w) { V.ang = (V.ang + V.w * dt) % (Math.PI * 2); busy = true; }
  // the arm: in the groove it follows the music; otherwise it swings to where it is sent (never faster than a hand would move it)
  if (deck && deck.state === 'play' && !V.drag && A) V.armTo = armAngleFor(A.time(), deck.dur);
  if (!V.drag && V.arm !== V.armTo) {
    const d = V.armTo - V.arm, st = ARM_SPEED * dt; V.arm = calm() || Math.abs(d) < 1e-4 ? V.armTo : V.arm + Math.max(-st, Math.min(st, d * (1 - Math.exp(-dt * 12)) + Math.sign(d) * .02 * dt)); busy = busy || Math.abs(d) > 1e-4;
  }
  if (V.lift !== V.liftTo) { V.lift = calm() ? V.liftTo : V.liftTo > V.lift ? Math.min(V.liftTo, V.lift + dt / .12) : Math.max(V.liftTo, V.lift - dt / .16); busy = true; }
  // the record coming off and going back on (a new record): up, the label changes at the top, down with a small bounce
  if (V.swap) {
    const S = V.swap; S.t += dt; const u = S.t / S.dur; busy = true;
    if (u < 0) V.disc = 0; else if (u < .4) V.disc = .03 * ease(u / .4); else { if (!S.done) { S.done = true; setArt(S.rec); } const v = (u - .4) / .6; V.disc = v >= 1 ? 0 : .03 * (1 - ease(Math.min(1, v * 1.15))) + (v > .85 ? .0012 * Math.sin((v - .85) / .15 * Math.PI) : 0); }
    if (u >= 1) { V.disc = 0; V.swap = null; }
  }
  const P = G.P, R = G.rest;
  if (!qTmp) { qTmp = new T.Quaternion(); yAxis = new T.Vector3(0, 1, 0); vTmp = new T.Vector3(); }
  P.arm.quaternion.copy(R.arm.q).multiply(qTmp.setFromAxisAngle(yAxis, V.arm)); P.arm.position.y = R.arm.p.y + V.lift * .007;
  P.disc.position.y = R.disc.p.y + V.disc; P.label.position.y = R.label.p.y + V.disc;
  G.tex.rotation = V.ang; G.strobe.rotation.y = -V.ang;
  const on = !!(deck && deck.record && (V.spinTo || V.w > .05));
  G.led.visible = on; if (on) G.led.position.set(deck.speed === 45 ? 6.125 : 6.09, .5572, .585);
  if (!active) {   // put back but still playing: drawn only while you can see it from close by (every frame costs)
    if (!busy) { if (!(deck && deck.playing)) ctx.hook(null); return false; }
    const cam = ctx.camera, d = cam.position.distanceTo(G.spW), p = vTmp.copy(G.spW).project(cam);
    return d < 3.4 && p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
  }
  return busy;
}

/* ---------------------------------------------------------------- the camera: a close look down at the turntable, beside the panel */
function view() {
  const wide = innerWidth > innerHeight * 1.15, phone = innerWidth < 700 && !wide, short = innerHeight < 520;
  const S = [6.23, .563, .40], f = [0, -.73, -.68], up = [0, .68, -.73], d = phone ? .98 : short ? .86 : .78;
  let sx = 0, sy = 0;   // where the spindle sits on screen, in metres at its distance: sideways (panel on the left) or up (sheet below)
  if (wide) sx = (short ? .17 : .15) * d / .78; else if (phone) sy = .3;
  const t = [S[0] - sx, S[1] - up[1] * sy, S[2] - up[2] * sy];
  return { e: [t[0] - f[0] * d, t[1] - f[1] * d, t[2] - f[2] * d], t };
}

/* ---------------------------------------------------------------- what the deck asks of the player (sound and motion) */
function after(s, f, real) { const id = setTimeout(() => { seq = seq.filter(x => x !== id); f(); }, calm() && !real ? 0 : s * 1000); seq.push(id); }   // real: a pause in the music, not an animation (kept with reduced motion)
function clearSeq() { seq.forEach(clearTimeout); seq = []; pending = false; }
function claim() { if (ctx.music) ctx.music.claim({ pause: lockPause, resume: lockResume }); }
function release() { if (ctx.music) ctx.music.release(); }
function lockPause() { if (deck && deck.playing) { heldByLock = true; deck.pause(); paint(); } }   // a guitar song started: the record waits
function lockResume() { if (heldByLock) { heldByLock = false; if (deck && deck.state === 'pause') { deck.play(); paint(); } } }
const env = {
  sound: v => ctx && ctx.sound && ctx.sound(v),
  locked: () => !(ctx && ctx.unlocked && ctx.unlocked()),
  audio: {
    load(rec) {   // a new record goes on: the old one off (if any), this one on, its music starts streaming
      clearSeq(); A.load(rec); kept[rec.id] = kept[rec.id] || false; lastT = -1;
      if (calm() || !G3) { V.swap = null; V.disc = 0; setArt(rec); } else V.swap = { t: V.lift < .5 ? -.1 : 0, dur: .45, rec, done: false };   // starts once the arm is up (it swings clear meanwhile)
    },
    play(t) { cue(t); },
    pause() { lift(); },
    seek(t) { A.seek(t); },
    rate(r) { A.rate(r); },
    fadeOut() { A.fadeOut(); },
    fadeIn() { A.fadeIn(); }
  }
};
/* the needle goes down at t seconds into the record: the platter spins up, the arm lifts, swings over the groove and lowers, a soft
   thump and a little crackle, then the music fades in. With reduced motion it simply starts. */
function cue(t) {
  clearSeq(); claim(); heldByLock = false; ctx.hook(hook);
  const target = armAngleFor(t, deck.dur), swapping = !!V.swap;
  V.spinTo = 1;
  if (calm() || !G3) { V.liftTo = V.lift = 0; V.armTo = V.arm = target; A.drop(t, 0); deck.cued(); paint(); announce(); return; }
  let at = 0;
  if (V.lift < .5) { V.liftTo = 1; at = .1; }
  if (swapping && V.arm > REST + .05) { after(at, () => { V.armTo = REST; }); at += Math.abs(V.arm - REST) / ARM_SPEED + .05; }
  if (swapping) at = Math.max(at, (V.swap.t < 0 ? -V.swap.t : 0) + V.swap.dur * .85);
  const from = swapping ? REST : V.arm;
  after(at, () => { V.armTo = target; }); at += Math.abs(from - target) / ARM_SPEED + .06;
  after(at, () => { V.liftTo = 0; }); at += .15;
  after(at, () => { A.drop(t, .06); deck.cued(); paint(); announce(); });
  ctx.kick(); paint();
}
function lift() {   // pause: the needle comes up and the platter slows (the arm stays over the groove)
  if (A.needle && deck.record) deck.t = A.time();   // it carries on from exactly here
  clearSeq(); V.liftTo = 1; V.spinTo = 0; A.lift(); if (!heldByLock) release(); ctx.kick(); paint(); emit();
}
function armHome(stopSpin) { clearSeq(); V.liftTo = 1; after(.12, () => { V.armTo = REST; after(Math.abs(V.arm - REST) / ARM_SPEED + .1, () => { V.liftTo = 0; ctx.kick(); }); ctx.kick(); }); if (stopSpin) V.spinTo = 0; ctx.kick(); }
function stopMusic() {   // stop: the arm goes back to its rest and the platter slows to a stop
  if (!deck || !deck.record) return; deck.stop(); A.stop(); release(); armHome(true); paint(); emit();
}
function onEnded() {   // the record ran out: the arm goes back; with Play all on, the next one starts
  if (!deck || !deck.record || deck.state === 'end') return;
  const next = deck.ended(); A.stop(); armHome(true); paint();
  if (next !== null) { pending = true; after(1.4, () => { pending = false; if (deck.state === 'end') choose(next, true); }, true); }
  else { release(); say('That was the last record in the crate.'); }
  emit();
}

/* ---------------------------------------------------------------- the panels */
const CSS = `
.recui { position: fixed; inset: 0; z-index: 60; font-family: var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; -webkit-tap-highlight-color: transparent; touch-action: none; }
.recui.is-grab { cursor: grab; } .recui.is-dragging { cursor: grabbing; }
.recui__panel { position: absolute; left: max(16px, env(safe-area-inset-left, 0px)); top: 50%; transform: translateY(-50%); width: min(440px, calc(46vw - 16px)); max-height: calc(100dvh - 32px); overflow: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 20px; border-radius: 20px; background: rgba(24, 20, 17, .95); border: 1px solid rgba(255, 238, 214, .22); box-shadow: 0 30px 80px -30px rgba(0, 0, 0, .9); display: none; }
.recui[data-s="how"] [data-p="how"], .recui[data-s="crate"] [data-p="crate"], .recui[data-s="player"] [data-p="player"] { display: block; }
.recui h2 { margin: 0 0 4px; font-size: 1.3rem; font-weight: 800; letter-spacing: -.01em; }
.recui p { margin: 0; }
.recui__sub { color: #ddd5c8; font-size: .9rem; margin-bottom: 12px !important; }
.recui button { font: 600 .92rem/1.15 var(--sans, Inter, system-ui, sans-serif); color: #f4efe6; background: rgba(48, 42, 36, .95); border: 1px solid rgba(255, 238, 214, .26); border-radius: 12px; padding: 10px 14px; min-height: 44px; cursor: pointer; }
.recui button:hover { background: rgba(70, 60, 50, .98); }
.recui button:focus-visible, .recui input:focus-visible { outline: 2px solid #f6cf9a; outline-offset: 2px; }
.recui .is-main { background: #eeb26a; color: #1d1610; border-color: #f6cf9a; } .recui .is-main:hover { background: #f3c07f; }
.recui__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.recui__foot { margin-top: 16px; }
.recui__crate { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.recui__sleeve { width: 100%; display: grid !important; gap: 3px; text-align: left; padding: 8px !important; align-content: start; }
.recui__sleeve canvas { width: 100%; aspect-ratio: 1; border-radius: 6px; display: block; margin-bottom: 5px; box-shadow: 0 6px 14px -8px rgba(0, 0, 0, .8); transition: transform .24s cubic-bezier(.3, .7, .3, 1); }
.recui__sleeve.is-out canvas { transform: translateY(-22%) rotate(-3deg); }
.recui__sleeve b { font-size: .95rem; line-height: 1.25; } .recui__sleeve small { color: #ddd5c8; font-weight: 500; font-size: .8rem; line-height: 1.3; }
.recui__sleeve[aria-current="true"] { border-color: #eeb26a; box-shadow: inset 0 0 0 1px #eeb26a; }
.recui__locked { display: grid; place-content: center; gap: 6px; text-align: center; min-height: 160px; padding: 12px; border-radius: 12px; border: 1px dashed rgba(255, 238, 214, .3); color: #ddd5c8; font-size: .85rem; }
.recui__locked svg { width: 22px; height: 22px; margin: 0 auto; color: #e9c79a; } .recui__locked b { color: #f4efe6; }
.recui__now { display: grid; grid-template-columns: 76px 1fr; gap: 14px; align-items: center; }
.recui__now canvas { width: 76px; height: 76px; border-radius: 6px; }
.recui__eyebrow { font-size: .7rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #e9c79a; margin-bottom: 2px !important; }
.recui__now h2 { font-size: 1.1rem; line-height: 1.25; }
.recui__meta { color: #ddd5c8; font-size: .85rem; line-height: 1.35; }
.recui__prog { margin-top: 14px; }
.recui input[type=range] { width: 100%; accent-color: #eeb26a; height: 28px; margin: 0; }
.recui__times { display: flex; justify-content: space-between; font-size: .8rem; color: #ddd5c8; font-variant-numeric: tabular-nums; }
.recui__transport { display: grid; grid-template-columns: 1fr 1.6fr 1fr; gap: 8px; margin-top: 10px; }
.recui__transport svg { width: 18px; height: 18px; vertical-align: -4px; fill: currentColor; }
.recui__transport [data-a="toggle"] svg { margin-right: 6px; }
.recui__opts { display: grid; gap: 10px; margin-top: 14px; font-size: .92rem; color: #ece5d8; }
.recui__opts label { display: flex; gap: 10px; align-items: center; min-height: 36px; cursor: pointer; }
.recui__opts input[type=checkbox] { width: 20px; height: 20px; accent-color: #eeb26a; margin: 0; flex: none; }
.recui__vol { gap: 12px !important; } .recui__vol input { flex: 1; }
.recui__segs { display: flex; flex-wrap: wrap; gap: 10px; }
.recui__seg { display: inline-flex; border-radius: 12px; border: 1px solid rgba(255, 238, 214, .26); overflow: hidden; }
.recui__seg button { border: 0; border-radius: 0; min-width: 64px; }
.recui__seg button + button { border-left: 1px solid rgba(255, 238, 214, .26); }
.recui__seg button[aria-checked="true"] { background: #eeb26a; color: #1d1610; }
.recui__status { font-size: .82rem; color: #e9c79a; min-height: 1.2em; margin-top: 6px !important; }
.recui__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.recui kbd { min-width: 24px; height: 24px; display: inline-grid; place-items: center; padding: 0 6px; margin: 0 1px; border-radius: 7px; font: 700 .78rem/1 var(--sans, Inter, system-ui, sans-serif); color: #fff; background: rgba(238, 178, 106, .16); border: 1px solid rgba(255, 238, 214, .32); box-shadow: 0 2px 0 rgba(255, 238, 214, .22); vertical-align: 1px; }
@media (max-width: 699px) and (orientation: portrait) {   /* a phone: a sheet along the bottom, the turntable above it */
  .recui__panel { left: 0; right: 0; bottom: 0; top: auto; transform: none; width: auto; max-height: 56dvh; border-radius: 20px 20px 0 0; border-bottom: 0; padding: 16px max(16px, env(safe-area-inset-right, 0px)) max(16px, env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px)); }
  .recui[data-s="how"] .recui__panel { max-height: 70dvh; }
  .recui button, .recui__opts, .recui__sub, .recui__meta { font-size: 1rem; }
  .recui__sleeve b { font-size: 1rem; } .recui__sleeve small { font-size: .875rem; }
  .recui__now { grid-template-columns: 60px 1fr; } .recui__now canvas { width: 60px; height: 60px; }
}
@media (max-height: 519px) and (orientation: landscape) {   /* a phone on its side: the panel down the left, the turntable to the right */
  .recui__panel { top: max(8px, env(safe-area-inset-top, 0px)); bottom: max(8px, env(safe-area-inset-bottom, 0px)); transform: none; max-height: none; width: min(380px, 48vw); padding: 14px 16px; }
  .recui button, .recui__opts { font-size: 1rem; }
  .recui__crate { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) { .recui__sleeve canvas { transition: none; } }
`;
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h2.4v14H5zM19 5v14L8.5 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 5H19v14h-2.4zM5 5v14l10.5-7z"/></svg>'
};
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function el(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
function makeUI() {
  if (!document.getElementById('recui-css')) { const st = document.createElement('style'); st.id = 'recui-css'; st.textContent = CSS; document.head.appendChild(st); }
  const touchOnly = (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);
  const r = el(`<div class="recui playui" role="dialog" aria-label="Record player" data-s="crate">
    <div class="recui__panel howcard" data-p="how" role="group" aria-labelledby="rHowH">
      <h2 id="rHowH">How to use the record player</h2>
      <ul class="howcard__list">
        <li><b>Pick a record</b> from the crate. Every one is free to share, the music and the recording: public-domain and CC0 recordings.</li>
        <li><b>Play</b> drops the needle. <b>Pause</b> lifts it, and the platter slows to a stop.</li>
        <li><b>Drag the tonearm</b> across the record, or the progress bar, to move through the music: the outer edge is the start, the middle is the end.</li>
        <li><b>33 / 45</b> changes the speed: 45 plays faster and higher, like a real turntable.</li>
        <li>It <b>keeps playing</b> while you walk around: the Now playing button by the speaker pauses it, stops it or brings you back here.</li>
        <li>${touchOnly ? '<b>Put it back</b> is at the bottom of the panel.' : '<kbd>Space</kbd> pauses, <kbd>N</kbd> / <kbd>P</kbd> next and previous, <kbd>&larr;</kbd> <kbd>&rarr;</kbd> 10 seconds, <kbd>3</kbd> / <kbd>4</kbd> the speed. <kbd>Esc</kbd> goes back, then puts it back.'}</li>
      </ul>
      <div class="recui__row howcard__foot"><button type="button" class="is-main howcard__go" data-a="go">Play &rarr;</button><button type="button" data-a="howback" hidden>Back</button></div>
    </div>
    <div class="recui__panel" data-p="crate" role="group" aria-labelledby="rCrateH">
      <h2 id="rCrateH">The record crate</h2><p class="recui__sub" data-count></p>
      <ul class="recui__crate" data-crate aria-labelledby="rCrateH"></ul>
      <div class="recui__row recui__foot"><button type="button" data-a="toplayer" hidden>Back to the record</button><button type="button" data-a="how">How to use</button><button type="button" data-a="quit">Put it back</button></div>
    </div>
    <div class="recui__panel" data-p="player" role="group" aria-labelledby="rNowH">
      <div class="recui__now"><canvas data-cover aria-hidden="true"></canvas><div><p class="recui__eyebrow" data-eyebrow>Now playing</p><h2 id="rNowH" data-title></h2><p class="recui__meta" data-meta></p><p class="recui__meta" data-perf></p></div></div>
      <div class="recui__prog"><input type="range" min="0" max="1000" step="1" value="0" data-prog aria-label="Position in the record"><div class="recui__times" aria-hidden="true"><span data-el>0:00</span><span data-tot>0:00</span></div></div>
      <p class="recui__status" data-status></p>
      <div class="recui__transport"><button type="button" data-a="prev" aria-label="Previous record">${ICON.prev}</button><button type="button" class="is-main" data-a="toggle">${ICON.play}<span>Play</span></button><button type="button" data-a="next" aria-label="Next record">${ICON.next}</button></div>
      <div class="recui__opts">
        <label class="recui__vol">Volume <input type="range" min="0" max="1" step="0.05" data-vol aria-label="Volume"></label>
        <div class="recui__segs">
          <div class="recui__seg" role="radiogroup" aria-label="Speed"><button type="button" role="radio" data-speed="33" aria-label="33 and a third rpm">33&#8531;</button><button type="button" role="radio" data-speed="45" aria-label="45 rpm">45</button></div>
          <div class="recui__seg" role="radiogroup" aria-label="When a record ends"><button type="button" role="radio" data-all="1">Play all</button><button type="button" role="radio" data-all="0">One record</button></div>
        </div>
        <label><input type="checkbox" data-set="crackle"> Crackle (a warm, old sound)</label>
        <label><input type="checkbox" data-set="keep"> Keep playing when I leave</label>
      </div>
      <div class="recui__row recui__foot"><button type="button" data-a="crate">Records</button><button type="button" data-a="how">How to use</button><button type="button" data-a="quit">Put it back</button></div>
    </div>
    <p class="recui__sr" aria-live="polite" data-live></p>
  </div>`);
  document.body.appendChild(r);
  const $ = s => r.querySelector(s);
  ui = { root: r, crate: $('[data-crate]'), prog: $('[data-prog]'), vol: $('[data-vol]'), live: $('[data-live]'), from: {}, seeking: false };
  ui.vol.value = settings.vol;
  ui.vol.addEventListener('input', () => { settings.vol = +ui.vol.value; if (settings.vol > 0 && ctx.sound && !ctx.sound()) ctx.sound(true); A.volume(settings.vol); });
  r.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) { e.stopPropagation(); act(b.getAttribute('data-a')); } });
  r.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => setSpeed(+b.getAttribute('data-speed'))));
  r.querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => { settings.playAll = b.getAttribute('data-all') === '1'; deck.playAll = settings.playAll; paint(); }));
  r.querySelectorAll('[data-set]').forEach(i => i.addEventListener('change', () => { settings[i.getAttribute('data-set')] = i.checked; if (i.getAttribute('data-set') === 'crackle') A.crackle(i.checked); }));
  // the progress bar: the keyboard and screen-reader way to do what dragging the tonearm does
  ui.prog.addEventListener('input', () => { if (!deck.record) return; if (!ui.seeking) { ui.seeking = true; deck.hold(); V.liftTo = 1; } const t = +ui.prog.value / 1000 * deck.dur; V.armTo = armAngleFor(t, deck.dur); deck.seek(t, false); paintTime(t); ctx.kick(); });
  ui.prog.addEventListener('change', () => { if (!ui.seeking) return; ui.seeking = false; drop(+ui.prog.value / 1000 * deck.dur); });
  r.addEventListener('pointerdown', armDown); r.addEventListener('pointermove', armMove); r.addEventListener('pointerup', armUp); r.addEventListener('pointercancel', armUp);
  window.addEventListener('keydown', keyDown, true); window.addEventListener('resize', onResize);
  document.addEventListener('room:sound', paintSound);
}
function screen(s, from) {
  if (from !== undefined) ui.from[s] = from;
  ui.root.setAttribute('data-s', s);
  if (s === 'how') { ui.root.querySelector('[data-a="howback"]').hidden = !ui.from.how; ui.root.querySelector('[data-a="go"]').hidden = !!ui.from.how; }
  if (s === 'crate') { paintCrate(); ui.root.querySelector('[data-a="toplayer"]').hidden = !(deck && deck.record); }
  if (s === 'player') paint();
  setTimeout(() => {
    if (!ui) return;
    let b = null;
    if (s === 'how') b = ui.root.querySelector(ui.from.how ? '[data-a="howback"]' : '[data-a="go"]');
    else if (s === 'crate') b = ui.crate.querySelector('[aria-current="true"]') || ui.crate.querySelector('button');
    else if (s === 'player') b = ui.root.querySelector('[data-a="toggle"]');
    if (b) b.focus({ preventScroll: true });
  }, 20);
}
function goBack() {   // Esc: the player -> the crate -> put it back (a How to use opened from a screen goes back to it)
  const s = ui.root.getAttribute('data-s');
  if (s === 'how' && ui.from.how) return screen(ui.from.how);
  if (s === 'player') return screen('crate');
  close();
}
function act(a) {
  if (a === 'quit') return close();
  if (a === 'go') { introSeen = true; return screen(deck.record ? 'player' : 'crate'); }
  if (a === 'how') return screen('how', ui.root.getAttribute('data-s'));
  if (a === 'howback') return screen(ui.from.how || 'crate');
  if (a === 'crate') return screen('crate');
  if (a === 'toplayer') return screen('player');
  if (a === 'toggle') { const was = deck.idx; deck.toggle(); if (deck.idx !== was) started(); return paint(); }
  if (a === 'next' || a === 'prev') { const was = deck.idx; deck.step(a === 'next' ? 1 : -1); if (deck.idx !== was) started(); return paint(); }
}
function setSpeed(s) { deck.setSpeed(s); paint(); say(s === 45 ? '45 rpm: faster and higher.' : '33 and a third rpm.'); ctx.kick(); }
function choose(i, auto) {   // a sleeve was chosen (or the next record started by itself)
  if (!deck.choose(i)) return;
  started(); if (!auto && ui) screen('player'); else paint();
}
function started() { emit(true); }
function paintCrate() {
  const unlocked = !env.locked(), shown = visibleRecords(RECORDS, unlocked), locked = RECORDS.filter(r => r.bonus && !unlocked);
  ui.root.querySelector('[data-count]').textContent = shown.length + ' records, all public-domain or CC0 recordings. Choose one to play.';
  ui.crate.innerHTML = shown.map(i => { const r = RECORDS[i];
    return `<li><button type="button" class="recui__sleeve" data-rec="${i}" aria-current="${deck.idx === i}"><canvas aria-hidden="true"></canvas><b>${r.title}</b><small>${r.composer}, ${yearText(r)}</small><small>${r.performer}</small><small>${fmtTime(r.seconds)}${r.bonus ? ' &middot; bonus' : ''}</small></button></li>`; }).join('')
    + locked.map(() => `<li class="recui__locked" data-locked>${LOCK}<b>Bonus record (locked)</b><span>Find everything in the room to unlock</span></li>`).join('');
  ui.crate.querySelectorAll('[data-rec]').forEach(b => {
    drawCover(b.querySelector('canvas'), RECORDS[+b.getAttribute('data-rec')], 170);
    b.addEventListener('click', e => { e.stopPropagation(); const i = +b.getAttribute('data-rec');
      if (deck.idx === i && deck.record && deck.state !== 'end') return screen('player');   // it is already on: just show it
      if (calm()) return choose(i); b.classList.add('is-out'); setTimeout(() => choose(i), 220); });   // the sleeve slides out of the crate
  });
}
function paintTime(t) {
  if (!ui || !deck.record) return; const d = deck.dur;
  ui.root.querySelector('[data-el]').textContent = fmtTime(t); ui.root.querySelector('[data-tot]').textContent = fmtTime(d);
  if (!ui.seeking) ui.prog.value = d ? Math.round(t / d * 1000) : 0;
  ui.prog.setAttribute('aria-valuetext', fmtTime(t) + ' of ' + fmtTime(d));
}
function paint() {
  emit();
  if (!ui) return; const r = ui.root, rec = deck.record;
  r.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-checked', String(+b.getAttribute('data-speed') === deck.speed)));
  r.querySelectorAll('[data-all]').forEach(b => b.setAttribute('aria-checked', String((b.getAttribute('data-all') === '1') === settings.playAll)));
  r.querySelectorAll('[data-set]').forEach(i => { i.checked = !!settings[i.getAttribute('data-set')]; });
  if (!rec) return;
  if (ui.cover !== rec) { ui.cover = rec; drawCover(r.querySelector('[data-cover]'), rec, 76); r.querySelector('[data-title]').textContent = rec.title; r.querySelector('[data-meta]').textContent = rec.composer + ', ' + yearText(rec); r.querySelector('[data-perf]').textContent = rec.performer; }
  const on = deck.playing, tg = r.querySelector('[data-a="toggle"]');
  tg.innerHTML = (on ? ICON.pause : ICON.play) + '<span>' + (on ? 'Pause' : 'Play') + '</span>'; tg.setAttribute('aria-label', on ? 'Pause' : 'Play');
  r.querySelector('[data-eyebrow]').textContent = deck.state === 'cue' ? 'Starting…' : on ? 'Now playing' : deck.state === 'end' ? 'Finished' : 'Paused';
  paintTime(deck.t);
}
function paintSound() { if (A) A.volume(settings.vol); }
function say(s) { if (ui) { ui.live.textContent = ''; setTimeout(() => { if (ui) ui.live.textContent = s; }, 30); } }
function announce() { const r = deck.record; if (r) say('Now playing: ' + r.title + ', ' + r.composer + '.'); }
function status(s) { if (ui) ui.root.querySelector('[data-status]').textContent = s || ''; }
function emit(start) {   // tells the page (the Now playing button, the visit counter) what the record player is doing
  const r = deck && deck.record;
  document.dispatchEvent(new CustomEvent('room:record', { detail: { id: r ? r.id : null, title: r ? r.title : '', composer: r ? r.composer : '', state: deck ? deck.state : 'empty', live: !!(deck && deck.record && (deck.state !== 'end' || pending)), playing: !!(deck && deck.playing), open: active, started: !!start } }));
}

/* ---------------------------------------------------------------- the tonearm by hand: drag it over the record to move through the music */
function screenOf(x, y, z) { const v = new T.Vector3(x, y, z).project(ctx.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight, v.z]; }
function nearArm(px, py, touch) {
  if (!G3 || !deck || !deck.record) return false;
  const a = screenOf(ARM.pivot[0], .567, ARM.pivot[1]), nd = needleAt(V.arm), b = screenOf(nd[0], .566, nd[1]);
  const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(.25, Math.min(1.05, ((px - a[0]) * vx + (py - a[1]) * vy) / (vx * vx + vy * vy || 1)));   // the outer three quarters: the tube and the head shell
  return Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t)) < (touch ? 28 : 16);
}
function armAt(px, py) {   // where the pointer meets the record's plane, as an arm angle (clamped to the playing area)
  const ndc = new T.Vector2(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1), rc = new T.Raycaster(); rc.setFromCamera(ndc, ctx.camera);
  const o = rc.ray.origin, d = rc.ray.direction; if (Math.abs(d.y) < 1e-4) return V.arm;
  const k = (.566 - o.y) / d.y, a = angleToward(o.x + d.x * k, o.z + d.z * k);
  return Math.max(A_OUT, Math.min(A_IN, a));
}
function armDown(e) {
  if (e.target.closest('.recui__panel') || !nearArm(e.clientX, e.clientY, e.pointerType === 'touch')) return;
  e.preventDefault(); try { ui.root.setPointerCapture(e.pointerId); } catch (x) {}
  clearSeq(); V.drag = { id: e.pointerId }; deck.hold(); V.liftTo = 1; ui.root.classList.add('is-dragging'); armMove(e);
}
function armMove(e) {
  if (!V.drag) { if (e.pointerType !== 'touch') ui.root.classList.toggle('is-grab', !e.target.closest('.recui__panel') && nearArm(e.clientX, e.clientY, false)); return; }
  if (e.pointerId !== V.drag.id) return;
  V.arm = V.armTo = armAt(e.clientX, e.clientY); const t = timeForArmAngle(V.arm, deck.dur); deck.seek(t, false); paintTime(t); status('Let go to drop the needle at ' + fmtTime(t) + '.'); ctx.kick();
}
function armUp(e) {
  if (!V.drag || e.pointerId !== V.drag.id) return;
  V.drag = null; ui.root.classList.remove('is-dragging'); status('');
  drop(timeForArmAngle(V.arm, deck.dur));
}
function drop(t) {   // the arm (or the progress bar) let go: the needle goes down there, and the music fades back in if it was playing
  if (!deck.wasPlaying) { deck.seek(t); V.armTo = armAngleFor(t, deck.dur); paint(); return; }
  clearSeq(); V.armTo = armAngleFor(t, deck.dur); V.spinTo = 1; claim();
  deck.seek(t, false);
  after(.05, () => { V.liftTo = 0; ctx.kick(); });
  after(.2, () => { deck.seek(t); paint(); });   // seek(t) with the arm held: back to playing, the music fades in
  paint();
}

/* ---------------------------------------------------------------- keys: only while the record player is open */
function keyDown(e) {
  if (!active || !ui) return;
  const s = ui.root.getAttribute('data-s'), a = keyAction(e, true, s), tg = e.target, field = tg && tg.closest && tg.closest('button, input, select, textarea, label');
  if (a === 'back') { e.preventDefault(); e.stopImmediatePropagation(); return goBack(); }
  if (a === 'toggle' && field && !(tg.matches && tg.matches('[data-prog]'))) { e.stopImmediatePropagation(); return; }   // Space on a button or a box: that control
  if ((a === 'back10' || a === 'fwd10') && tg && tg.matches && tg.matches('[data-vol]')) { e.stopImmediatePropagation(); return; }   // arrows on the volume slider: the volume
  if (a) {
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat && a !== 'back10' && a !== 'fwd10') return;
    if (a === 'toggle') act('toggle');
    else if (a === 'next' || a === 'prev') act(a);
    else if (a === 'speed33' || a === 'speed45') setSpeed(a === 'speed45' ? 45 : 33);
    else if ((a === 'back10' || a === 'fwd10') && deck.record) { const t = Math.max(0, Math.min(deck.dur - .5, (deck.playing ? A.time() : deck.t) + (a === 'fwd10' ? 10 : -10))); jump(t); say(fmtTime(t)); }
    return;
  }
  if (/^(Key[A-Z]|Digit\d|Space)$/.test(e.code) || /^Arrow/.test(e.key)) { if (!/INPUT/.test(tg.tagName || '')) e.stopImmediatePropagation(); }   // nothing reaches the walking controls
}
function jump(t) {   // 10 seconds on or back: a short fade out and in around the jump, so it never clicks
  if (deck.state !== 'play') { deck.seek(t); V.armTo = armAngleFor(t, deck.dur); paintTime(t); ctx.kick(); return; }
  deck.t = t; paintTime(t); A.fadeOut(); clearTimeout(jump.k); jump.k = setTimeout(() => { A.seek(t); if (deck.state === 'play') A.fadeIn(); }, 130);
}
function onResize() { if (active) ctx.view(view()); }

/* ---------------------------------------------------------------- open and close */
function makeAudio() {
  if (A && A.ac === ac) return;
  A = makeRecordAudio(ac, ctx.out ? ctx.out() : null); A.volume(settings.vol); A.crackle(settings.crackle);
  const el = A.el;
  el.addEventListener('timeupdate', () => {
    if (!deck || !deck.record) return; const t = A.time();
    if (deck.state === 'play') { deck.tick(t); if (Math.abs(t - lastT) > .2) { lastT = t; paintTime(t); } }
    if (t > 15 && deck.record && !kept[deck.record.id]) keep(deck.record);
  });
  el.addEventListener('loadedmetadata', () => { const d = A.duration(); if (d > 0 && deck) { deck.realDur = d; paintTime(deck.t); } });
  el.addEventListener('waiting', () => status(deck && deck.playing ? 'Loading…' : ''));
  el.addEventListener('playing', () => status(''));
  el.addEventListener('ended', onEnded);
  el.addEventListener('error', () => { if (!deck || !deck.record) return; status('This record could not be loaded. Try another one.'); deck.stop(); release(); armHome(true); paint(); });
}
function keep(rec) {   // played once: the service worker may keep a copy, so it plays at once next time (never before it is played)
  kept[rec.id] = true;
  try { const sw = navigator.serviceWorker && navigator.serviceWorker.controller; if (sw) sw.postMessage({ type: 'keep-audio', url: new URL(A.el.src, location.href).href }); } catch (e) {}
}
function open(c) {
  ctx = c; T = c.T; active = true;
  ac = ctx.audio(); if (!ac) { ctx.exit(); return; }
  makeAudio();
  if (!deck) { deck = new Deck(env); deck.playAll = settings.playAll; }
  if (!setup3D()) { ctx.exit(); return; }
  if (!V.init) { V.init = true; V.arm = V.armTo = 0; }   // the arm starts where the model has it
  makeUI(); paint();
  setOrder(30); ctx.hook(hook); ctx.view(view()); ctx.dim(.5);
  if (!introSeen) screen('how'); else screen(deck.record && deck.state !== 'end' ? 'player' : 'crate');
  emit();
}
function close() {
  if (!active) return; active = false;
  if (V.drag) { V.drag = null; drop(timeForArmAngle(V.arm, deck.dur)); }
  if (deck && deck.playing && !settings.keep) stopMusic();   // Keep playing off: putting it back stops the record
  window.removeEventListener('keydown', keyDown, true); window.removeEventListener('resize', onResize);
  document.removeEventListener('room:sound', paintSound);
  if (ui) { ui.root.remove(); ui = null; }
  setOrder(0); ctx.view(null); ctx.dim(0); ctx.kick(); ctx.exit();
  emit();
}
/* the Now playing button (site.js, through Room.record): pause / play, or stop */
function remote(cmd) {
  if (!deck || !deck.record) return false;
  if (cmd === 'toggle') { if (deck.playing) deck.pause(); else { if (G3 && ctx) ctx.hook(hook); deck.play(); } paint(); return deck.playing; }
  if (cmd === 'stop') { if (G3 && ctx) ctx.hook(hook); stopMusic(); return true; }
  return false;
}

if (typeof window !== 'undefined') window.__mrPlay = window.__mrPlay || {};
if (typeof window !== 'undefined') window.__mrPlay.records = {
  open, remote,
  debug: {   // for the automated checks
    state: () => deck && { idx: deck.idx, id: deck.record && deck.record.id, state: deck.state, t: deck.t, audio: A ? A.time() : 0, paused: A ? A.el.paused : true, speed: deck.speed, rate: A ? A.el.playbackRate : 1, dur: deck.dur, playAll: deck.playAll, screen: ui && ui.root.getAttribute('data-s'), arm: V.arm, armTo: V.armTo, lift: V.lift, w: V.w, spin: V.spinTo, active, needle: A && A.needle, art: G3 && G3.art && G3.art.id },
    choose: i => choose(i), act, setSpeed, close, remote, settings,
    tap: () => ({ ac: A && A.ac, out: ctx && ctx.out && ctx.out() }),   // the master output, for measuring levels and clicks
    armScreen: () => { const nd = needleAt(V.arm), a = screenOf(ARM.pivot[0], .567, ARM.pivot[1]), b = screenOf(nd[0], .566, nd[1]); return { pivot: a.slice(0, 2), needle: b.slice(0, 2) }; },
    screenAtAngle: ang => { const nd = needleAt(ang); return screenOf(nd[0], .566, nd[1]).slice(0, 2); },
    angles: { rest: REST, out: A_OUT, in: A_IN },
    end: () => { if (A) { A.seek(Math.max(0, deck.dur - 1.5)); } }
  }
};
