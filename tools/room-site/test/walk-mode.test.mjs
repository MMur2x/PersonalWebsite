// node --test test/   (from tools/room-site)
// Playing with things belongs to walk mode. These tests run the room's own source (room/pointing.js, chips.js, tryme.js, games.js,
// and setFree and the key handler from frame.js), not a copy of its rules, with a real three.js camera and ray casts and a small
// stand-in for the page, and act as a visitor does: a click, a tap, Enter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector2, Vector3, Raycaster, PerspectiveCamera, Mesh, BoxGeometry, MeshBasicMaterial } from 'three';
import { MusicLock } from '../lib/core.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(new URL('../../../assets/css/site.css', import.meta.url), 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, 'found in the source: ' + a); return s.slice(i, j + b.length); };
const frame = read('room/frame.js'), boot = read('room/boot.js');
const SET_FREE = between(frame, '  function setFree(', '\n  }\n'), KEYS = between(frame, "  window.addEventListener('keydown', function (ev) {", '\n  });\n');
const DEBUG_USE = between(boot, 'use: function (k) {', 'return use(U); }').slice(5);

function classes() { const s = new Set(); return { add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)), contains: c => s.has(c), toggle(c, v) { const on = v === undefined ? !s.has(c) : v; on ? s.add(c) : s.delete(c); return on; }, list: s }; }
function element(tag) {
  const on = {}; const e = { tag, style: { setProperty() {} }, classList: classes(), attrs: {}, children: [], firstChild: { textContent: '' }, offsetWidth: 120, tabIndex: 0,
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(t, f) { (on[t] = on[t] || []).push(f); }, fire(t, ev) { (on[t] || []).forEach(f => f({ stopPropagation() {}, preventDefault() {}, target: e, ...ev })); },
    appendChild(c) { this.children.push(c); return c; }, closest: () => null, focus() {}, blur() {}, querySelectorAll: () => [] };
  Object.defineProperty(e, 'className', { set(v) { v.split(' ').forEach(c => e.classList.add(c)); } }); return e;
}

/* a room with one of each toy in a row in front of the camera, standing 2 m away */
function room() {
  const opened = [], closed = [], log = [], win = {}, doc = {}, add = m => (t, f) => (m[t] = m[t] || []).push(f);
  const camera = new PerspectiveCamera(52, 1000 / 800, .01, 50); camera.position.set(0, 1.5, 2); camera.lookAt(0, 1.5, 0); camera.updateMatrixWorld(true);
  const uses = {}, useList = [], AT = { cube: -.6, guitar: -.3, records: 0, pet: .3, doorL: .6 };
  for (const [key, kind] of [['cube', 'cube'], ['guitar', 'guitar'], ['records', 'records'], ['pet', 'pets'], ['doorL', 'door'], ['board', 'board']]) {
    const m = new Mesh(new BoxGeometry(.15, .15, .15), new MeshBasicMaterial()); m.position.set(AT[key] ?? 0, key === 'board' ? 2 : 1.5, 0); m.updateMatrixWorld(true);
    const U = { key, kind, meshes: [m], mats: [], center: m.position.clone(), top: m.position.clone(), peak: m.position.clone().setY(m.position.y + .075), open: false }; uses[key] = U; useList.push(U);
  }
  const mods = {}; for (const k of ['cube', 'guitar', 'records', 'pets']) mods[k] = { open: c => { opened.push(k); mods[k].ctx = c; }, close: () => { closed.push(k); mods[k].ctx.exit(); } };
  const body = element('body'), root = element('html'), dock = element('button'); let board = 0; const boardSpot = { click: () => { board++; } };
  const document = { body, documentElement: root, head: body, activeElement: null, hidden: false, addEventListener: add(doc), contains: () => true, dispatchEvent: e => log.push([e.type, e.detail.on, e.detail.kind]),
    createElement: element, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], elementFromPoint: () => null };
  const window = { addEventListener: add(win), innerWidth: 1000, innerHeight: 800, __mrPlay: mods, __handheld: false };
  const env = { document, window, root, camera, uses, useList, Vector2, Vector3, Raycaster, MusicLock, console, performance, setTimeout, clearTimeout, Promise, CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o.detail; } },
    ray: new Raycaster(), ndc: new Vector2(), tmp: new Vector3(), eye: camera.position, ready: true, settled: true, landing: false, focus: null, boardOpen: false, playing: null, free: false, cur: [0, 1.5, 2], VW: 1000, VH: 800,
    USE_RANGE: 3, TOUR_RANGE: 6.5, HIT_PX: { touch: 34, mouse: 22 }, hoverU: null, ptr: null, ptrDown: null, lastPick: 0, hooks: {}, playView: null, playDim: 0, playDimTo: 0, vel: [0, 0], joy: [0, 0], keys: {}, spots: [], cover: [], dnBox: null, dnDrawer: null, calm: true, scene: {}, SFX: {}, SND: {}, audio() {}, lightAt() {}, lightLevel() {}, DAYL: [1, 1],
    $: s => (/data-explore/.test(s) ? dock : /projects/.test(s) ? boardSpot : null), clamp: (v, a, b) => Math.max(a, Math.min(b, v)), blocked: () => false, kick() {}, loadLazy() {}, aimFromCamera() {}, setLanding() { env.landing = false; }, sessionStorage: { getItem: () => null, setItem() {} },
    doorMid: U => U.center, toggleDoor: d => { d.open = !d.open; return true; }, shutDoors: () => ['doorL'].forEach(k => { if (uses[k].open) env.toggleDoor(uses[k]); }), typing: () => false, KEYMAP: {} };
  for (const k of ['Group', 'BufferGeometry', 'BufferAttribute', 'MeshMatcapMaterial', 'CanvasTexture', 'SRGBColorSpace', 'Quaternion', 'Matrix4', 'Color', 'Box3']) env[k] = null;
  env.Mesh = Mesh; env.MeshBasicMaterial = MeshBasicMaterial;
  const api = new Function('env', 'with (env) {' + ['pointing', 'chips', 'tryme', 'games'].map(f => read('room/' + f + '.js')).join('\n') + SET_FREE + KEYS +
    '\nreturn { use, pickAt, canUse, canInteract, setFree, buildChips, placeChips, buildTry, placeTry, labelScale, chips, tryEls, debugUse: ' + DEBUG_USE + ' }; }')(env);
  api.buildChips(); api.buildTry();
  const fire = (m, t, e) => (m[t] || []).forEach(f => f({ target: body, preventDefault() {}, ...e }));
  const at = k => { const v = uses[k].center.clone().project(camera); return { clientX: (v.x * .5 + .5) * 1000, clientY: (1 - (v.y * .5 + .5)) * 800 }; };
  const press = (pt, type = 'mouse') => { fire(win, 'pointerdown', { ...pt, pointerType: type }); fire(win, 'pointerup', { ...pt, pointerType: type }); fire(doc, 'click', pt); };
  const settle = () => new Promise(r => setImmediate(r)), draw = () => { api.placeChips(); api.placeTry(); };
  return { ...api, env, uses, opened, closed, log, root, at, press, settle, draw, fire, win, move: pt => fire(win, 'pointermove', { ...pt, pointerType: 'mouse', buttons: 0 }), enter: () => fire(win, 'keydown', { key: 'Enter' }), board: () => board };
}
const shownTry = r => r.tryEls.filter(T => T.shown).map(T => T.U.key), shownChips = r => r.chips.filter(c => c.shown).map(c => c.U.key);

test('the tour: no "Try me" labels and no chips; walk mode: they show', () => {
  const r = room(); r.setFree(true); r.setFree(false); r.draw();
  assert.deepEqual(shownTry(r), []); assert.deepEqual(shownChips(r), []); assert.ok(r.root.classList.contains('is-touring'));
  r.setFree(true); r.draw(); assert.ok(!r.root.classList.contains('is-touring'));
  assert.deepEqual(shownChips(r).sort(), ['cube', 'doorL', 'guitar', 'records'], 'within reach: the chips');
  r.env.camera.position.z = 4.5; r.env.camera.updateMatrixWorld(true); r.draw();
  assert.deepEqual(shownTry(r).sort(), ['cube', 'guitar', 'records'], 'out of reach: the labels');
  r.setFree(false); r.draw(); assert.deepEqual(shownTry(r), []); assert.deepEqual(shownChips(r), []);
  assert.match(css, /\.is-touring \.playchip, \.is-touring \.pettag, \.is-touring \.tryme \{ visibility: hidden !important; pointer-events: none !important; \}/, 'hidden by the page at once, the pet tag with them');
});
test('the tour: a click, a tap, Enter or pointing at a toy does nothing', async () => {
  const r = room();
  for (const k of ['cube', 'guitar', 'records', 'pet', 'doorL']) {
    r.move(r.at(k)); assert.equal(r.env.hoverU, null, k + ': no glow'); assert.ok(!r.root.classList.contains('room-hover'), k + ': no pointer cursor');
    r.press(r.at(k)); r.press(r.at(k), 'touch'); assert.equal(r.use(r.uses[k]), false, k);
  }
  r.enter(); await r.settle();
  assert.deepEqual(r.opened, []); assert.equal(r.env.playing, null); assert.equal(r.uses.doorL.open, false); assert.deepEqual(r.log, []);
  r.move(r.at('board')); r.press(r.at('board')); assert.equal(r.board(), 1, 'the pinboard still opens its drawer, like its dot');
});
test('walk mode: a click, a tap and Enter all work', async () => {
  for (const [k, mod] of [['cube', 'cube'], ['guitar', 'guitar'], ['records', 'records'], ['pet', 'pets']]) for (const how of ['mouse', 'touch']) {
    const r = room(); r.setFree(true); r.press(r.at(k), how); await r.settle(); assert.deepEqual(r.opened, [mod], k + ' by ' + how); assert.equal(r.env.playing, mod);
  }
  const r = room(); r.setFree(true); r.press(r.at('doorL')); assert.ok(r.uses.doorL.open);
  const e = room(); e.setFree(true); e.move(e.at('records')); assert.equal(e.env.hoverU, e.uses.records); assert.ok(e.root.classList.contains('room-hover')); e.enter(); await e.settle(); assert.deepEqual(e.opened, ['records']);
});
test('leaving walk mode closes what is open, once, and nothing is left behind', async () => {
  for (const [k, mod] of [['cube', 'cube'], ['guitar', 'guitar'], ['records', 'records'], ['pet', 'pets']]) {
    const r = room(); r.setFree(true); r.use(r.uses[k]); await r.settle(); assert.ok(r.root.classList.contains('playing-' + mod));
    r.setFree(false); assert.deepEqual(r.closed, [mod]); assert.equal(r.env.playing, null); assert.equal(r.env.playView, null, 'the camera goes back to the tour');
    assert.ok(!r.root.classList.contains('playing') && !r.root.classList.contains('playing-' + mod)); assert.deepEqual(r.log.filter(l => l[0] === 'room:play').map(l => l[1]), [true, false]);
  }
  const d = room(); d.setFree(true); d.use(d.uses.doorL); d.setFree(false); assert.equal(d.uses.doorL.open, false, 'the closet shuts');
});
test('leaving walk mode while a toy is still loading: it never opens', async () => {
  const r = room(); r.setFree(true); r.use(r.uses.guitar); r.setFree(false); await r.settle();
  assert.deepEqual(r.opened, []); assert.equal(r.env.playing, null); assert.ok(!r.root.classList.contains('playing'));
});
test('__room.use("pet") walks in first if it has to', async () => {
  const r = room(); r.env.landing = true; assert.equal(r.debugUse('pet'), true); await r.settle(); assert.equal(r.env.free, true); assert.deepEqual(r.opened, ['pets']);
});
test('the labels: .7 to .9 of their size, never larger close up, with a 44 px target', () => {
  const r = room(); assert.equal(r.labelScale(.3), .9); assert.equal(r.labelScale(1), .9); assert.equal(r.labelScale(5), .8); assert.equal(r.labelScale(20), .7);
  r.setFree(true); r.env.camera.position.z = 4.5; r.env.camera.updateMatrixWorld(true); r.draw();
  const T = r.tryEls[0], cx = T.x + T.dx, cy = T.y - T.h / 2; assert.ok(T.h < 44, 'drawn smaller than its target');
  for (const [dx, dy] of [[21, 0], [-21, 0], [0, 21], [0, -21], [21, 21]]) assert.equal(r.pickAt(cx + dx, cy + dy), T.U);
  r.setFree(false); assert.equal(r.pickAt(cx, cy), null, 'and none in the tour');
});
test('one rule: canInteract is asked in canUse, and nothing else decides it', () => {
  const src = ['pointing', 'chips', 'tryme', 'games', 'use', 'pet', 'boot'].map(f => read('room/' + f + '.js')).join('\n');
  assert.equal(src.match(/function canInteract\(/g).length, 1); assert.match(src, /function canUse\(U\) \{\n\s+if \(!canInteract\(U\)\) return false;/);
  assert.match(read('play/pets.js'), /ctx\.usable\(\)/); assert.match(read('room/pet.js'), /usable: function \(\) \{ return !!uses\.pet && canUse\(uses\.pet\); \}/);
});
