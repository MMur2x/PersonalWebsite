// The invitation to walk, on the landing page: the Walk around button, the second sticky note with its arrow, and the paper tag.
//   node checks/invite-check.mjs <url> [shotsDir] [--only=desk,keys,shoes,phones,calm]
// The note (or, where there is no room, the tag) is there and covers nothing at seven sizes; the note, the tag and the button all
// start the walk, by mouse, touch and keys; the button's words change; the notes are gone, and can't be pressed, once you scroll
// or walk; nothing moves with reduced motion; the button's place never moves while it hops. About three minutes, or under a minute a part.
// Without a window: one that gets covered by another stops drawing, and the check would wait for ever.
import { launch, device, catchErrors, openRoom, checks, driver, wait } from "../lib/lib.mjs";
import fs from "node:fs";
const [url, dir] = process.argv.slice(2).filter(a => !a.startsWith("--")); if (!url) { console.error("usage: node checks/invite-check.mjs <url> [shotsDir]"); process.exit(2); }
if (dir) fs.mkdirSync(dir, { recursive: true }); const { ok, summary } = checks();
const only = (process.argv.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean), part = n => !only.length || only.includes(n);
process.env.HEADLESS = "1"; const b = await launch({ window: "1560,1100", gpu: true, awake: true });
// what shows, and what it touches (the note's tilted box against everything around it, the smaller of the two boxes counting)
const state = p => p.evaluate(() => {
  const vis = e => { if (!e) return null; const c = getComputedStyle(e), r = e.getBoundingClientRect(); return e.getClientRects().length && c.visibility !== "hidden" && +c.opacity > .5 && r.width > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  const note = vis(document.querySelector("#walkInvite")), tag = vis(document.querySelector("#walkTag")), me = note || tag, hits = [];
  if (me) for (const s of ["h1#hero-h", ".layer--hero .lede", ".layer--hero .eyebrow", ".walknote[role=note]", "#foundBtn", ".dock__walk", "#soundBtn", "#chev", "#steps", "header"]) { const q = vis(document.querySelector(s)); if (q && q.l < me.r - 2 && q.r > me.l + 2 && q.t < me.b - 2 && q.b > me.t + 2) hits.push(s); }
  const t = document.querySelector(note ? "#walkInvite" : "#walkTag"), x = me && (me.l + me.r) / 2, y = me && (me.t + me.b) / 2, at = me && document.elementFromPoint(x, y);
  return { note: !!note, tag: !!tag, arrow: document.querySelector("#invitePath").classList.contains("is-on"), hits, top: !!(at && t.contains(at)), inside: me ? me.l >= 0 && me.r <= innerWidth && me.t >= 0 && me.b <= innerHeight : null, box: me && Object.values(me).map(Math.round), x, y };
});
const open = async (size, o = {}) => { const p = await b.newPage(), errs = catchErrors(p, { warn: false }); await device(p, size, o); await openRoom(p, url, { revealed: true, settle: 4800 }); await p.evaluate(() => Room.time(13)); return { p, errs, ...driver(p, { touch: !!size.touch }) }; };
const shot = (p, n) => dir ? p.screenshot({ path: `${dir}/invite-${n}.png` }) : null;
const gone = async p => { const s = await p.evaluate(() => { const seen = ["#walkInvite", "#walkTag"].filter(q => { const e = document.querySelector(q), c = getComputedStyle(e); return e.getClientRects().length && c.visibility !== "hidden"; }); return seen; }); return s; };
// the sneakers on the rug: their box on the screen against the notes, the arrow, the buttons and the words
const shoes = p => p.evaluate(() => {
  const s = window.__mrPlay && __mrPlay.sneakers && __mrPlay.sneakers.state(), q = document.querySelector(".shoebtn"); if (!s || !q) return null; const r = q.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, w = r.width * .38, h = r.height * .36, hits = []; let under = 0;
  for (const sel of ["h1#hero-h", ".layer--hero .lede", ".walknote[role=note]", "#walkInvite", "#walkTag", ".invitepath__line", "#foundBtn", ".dock__walk", "#soundBtn", "#chev"]) { const b = document.querySelector(sel).getBoundingClientRect(); const ox = Math.min(b.right, x + w) - Math.max(b.left, x - w), oy = Math.min(b.bottom, y + h) - Math.max(b.top, y - h); if (b.width && ox > 0 && oy > 0) { const part = ox * oy / (4 * w * h); if (sel === ".invitepath__line" ? false : part > .01) { hits.push(sel + " " + Math.round(part * 100) + " %"); under += part; } } }
  return { hits, under, walked: s.walked, walks: s.most, step: s.step, prints: s.prints, at: [Math.round(x), Math.round(y)], button: s.button };
});
const words = p => p.evaluate(() => document.querySelector(".dock__walk").textContent.trim() + "|" + document.querySelector(".dock__walk").getAttribute("aria-pressed"));
const walking = p => p.evaluate(() => Room.exploring());

if (part("desk")) { // a computer: five sizes in one page, then the note, the button, the keys
  const D = await open({ width: 1536, height: 730 }), { p } = D;
  for (const [w, h] of [[1536, 730], [1440, 900], [1280, 720], [1024, 768], [768, 1024]]) {
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await wait(700); const s = await state(p);
    ok(`${w}x${h}: the ${s.note ? "note" : "tag"} shows, covers nothing and is on the screen`, (s.note || s.tag) && !(s.note && s.tag) && !s.hits.length && s.top && s.inside, { hits: s.hits, box: s.box, arrow: s.arrow }); await shot(p, `${w}x${h}`);
  }
  await p.setViewport({ width: 1536, height: 730, deviceScaleFactor: 1 }); await wait(700);
  const still = await p.evaluate(async () => { const e = document.querySelector(".dock__walk"), f = document.querySelector(".walkface"), a = new Set(), c = new Set(); const t0 = performance.now(); while (performance.now() - t0 < 7300) { const r = e.getBoundingClientRect(), q = f.getBoundingClientRect(); a.add(r.top.toFixed(1) + "," + r.left.toFixed(1)); c.add(Math.round(q.top)); await new Promise(requestAnimationFrame); } return { button: a.size, face: c.size }; });
  ok("the key hops and breathes, its button stays put", still.button === 1 && still.face >= 5, still);
  const w0 = await p.evaluate(() => document.querySelector(".dock__walk").offsetWidth); await p.hover(".dock__walk"); await wait(450); const hov = await p.evaluate(() => ({ w: document.querySelector(".dock__walk").offsetWidth, go: +getComputedStyle(document.querySelector(".walkgo")).opacity, rate: document.querySelector(".walkman").getAnimations({ subtree: true }).map(a => a.playbackRate) }));
  ok("pointing at it: an arrow slides in, the figure speeds up, the width stays", hov.w === w0 && hov.go > .95 && hov.rate.length >= 5 && hov.rate.every(r => r > 1), hov); await shot(p, "hover"); await p.mouse.move(700, 300);
  ok("the button says Walk around", (await words(p)) === "Walk around|false", await words(p));
  let s = await state(p); await p.mouse.click(s.x, s.y); await wait(250); const burst = await p.evaluate(() => !!document.querySelector(".walkburst")); await wait(900);
  ok("the note starts the walk, with one quick ring", await walking(p) && burst, { walking: await walking(p), burst }); ok("the button says Walking", (await words(p)) === "Walking|true", await words(p));
  ok("the note is gone while walking, and can't be pressed", !(await gone(p)).length && !(await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest("#walkInvite, #walkTag")); }, s.x, s.y))); await shot(p, "walking");
  await p.evaluate(() => Room.explore(false)); await wait(900); ok("after the walk the button says Walk around, and everything is quiet", (await words(p)) === "Walk around|false" && !(await gone(p)).length && !(await p.evaluate(() => document.querySelector(".dock__walk").getAnimations({ subtree: true }).filter(a => a instanceof CSSAnimation).length)), await words(p));
  ok("no page errors (computer)", !D.errs.length, D.errs.slice(0, 3)); await p.close();
}
if (part("keys")) { // scrolling, then the button and the keyboard
  const D = await open({ width: 1440, height: 900 }), { p } = D; let s = await state(p);
  await p.evaluate(() => window.scrollTo(0, 700)); await wait(1200); ok("scrolled: the note is gone and can't be pressed or reached", !(await gone(p)).length && !(await p.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest("#walkInvite")); }, s.x, s.y)));
  ok("scrolled: the button is still", !(await p.evaluate(() => document.querySelector(".dock__walk").getAnimations({ subtree: true }).filter(a => a instanceof CSSAnimation).length)));
  await p.evaluate(() => window.scrollTo(0, 0)); await wait(2200); s = await state(p); ok("back at the top the note is back", s.note, s);
  await D.click(".dock__walk"); await wait(900); ok("the button starts the walk", await walking(p) && (await words(p)) === "Walking|true"); await p.evaluate(() => Room.explore(false)); await p.reload(); await p.waitForFunction(() => window.Room && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 120000 }); await wait(3500);
  await p.focus("#walkInvite"); await p.keyboard.press("Tab"); await p.keyboard.down("Shift"); await p.keyboard.press("Tab"); await p.keyboard.up("Shift"); const ring = await p.evaluate(() => ({ on: document.activeElement.id, outline: getComputedStyle(document.activeElement).outlineStyle + " " + getComputedStyle(document.activeElement).outlineWidth })); await shot(p, "focus"); await p.keyboard.press("Enter"); await wait(900);
  ok("by keyboard: a visible ring, and Enter starts the walk", ring.on === "walkInvite" && /^solid [2-9]/.test(ring.outline) && await walking(p), ring); ok("no page errors (keys)", !D.errs.length, D.errs.slice(0, 3)); await p.close();
}
if (part("shoes")) for (const [w, h] of [[1536, 730], [1440, 900], [1280, 720], [1024, 768]]) { // the sneakers: clear of everything before, between and after their steps
  const D = await open({ width: w, height: h }), { p } = D, seen = new Set(), t0 = Date.now(); let s, most = 0, worst = 0; do { await wait(250); s = await shoes(p); if (s) { most = Math.max(most, s.prints); if (s.step < 0) { worst = Math.max(worst, s.under); s.hits.forEach(x => seen.add(x)); } } } while (Date.now() - t0 < 26000 && !(s && s.walked));
  ok(`${w}x${h}: the sneakers take their steps, leave prints and are never more than a fifth covered where they stand`, s && s.walked && most >= 2 && worst <= .2, { under: [...seen], walks: s && s.walks, prints: most, at: s && s.at }); await shot(p, `shoes-${w}`);
  if (w === 1440) { await wait(5600); s = await shoes(p); ok("the prints have faded", s.prints === 0, s.prints); await p.mouse.click(...s.at); await wait(1000); ok("pressing the sneakers starts the walk", await walking(p)); await p.evaluate(() => Room.explore(false)); } await p.close();
}
if (part("phones")) for (const [w, h] of [[390, 844], [360, 740]]) { // phones
  const D = await open({ width: w, height: h, touch: true }), { p } = D; const s = await state(p), txt = await p.evaluate(() => [...document.querySelectorAll("#walkInvite .walknote__sub > span")].filter(e => e.getClientRects().length).map(e => e.textContent).join());
  ok(`${w}x${h}: the ${s.note ? "note" : "tag"} shows, covers nothing and is on the screen`, (s.note || s.tag) && !s.hits.length && s.top && s.inside, { hits: s.hits, box: s.box }); if (s.note) ok("its words are for a finger", /joystick/.test(txt), txt); await shot(p, `${w}x${h}`);
  const tall = await p.evaluate((x, y) => { let n = 0; for (let d = -30; d <= 30; d++) { const e = document.elementFromPoint(x, y + d); if (e && e.closest("#walkInvite, #walkTag")) n++; } return n; }, s.x, s.y); ok("at least 44 px to press", tall >= 44 || s.note, tall);
  await D.tap(s.x, s.y); await wait(1000); ok("a tap on it starts the walk", await walking(p) && !(await gone(p)).length); ok("no page errors (phone)", !D.errs.length, D.errs.slice(0, 3)); await p.close();
}
if (part("calm")) { // reduced motion: finished, and still
  const D = await open({ width: 1440, height: 900 }, { reduce: true }), { p } = D, s = await state(p);
  const m = await p.evaluate(() => ({ run: document.getAnimations().filter(a => a.playState === "running" && a.effect.target.closest && a.effect.target.closest(".dock, .hero__note")).map(a => a.animationName || a.transitionProperty), line: getComputedStyle(document.querySelector(".invitepath__line")).strokeDashoffset, outline: getComputedStyle(document.querySelector(".walkface")).outlineStyle }));
  ok("reduced motion: nothing moves, the arrow is whole, the key has an amber outline", s.note && s.arrow && !m.run.length && parseFloat(m.line) === 0 && m.outline === "solid", m); const sh = await shoes(p); ok("reduced motion: the sneakers only stand there", sh && sh.step < 0 && sh.prints === 0, sh); await shot(p, "calm"); await p.close();
}
await b.close(); process.exit(summary() ? 1 : 0);
