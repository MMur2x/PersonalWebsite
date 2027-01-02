// "Try me" above the cube, the guitar and the record player.
//   node checks/tryme-check.mjs <url> [shotsDir] [--phone]
// Checks: no label in the tour (the toys are for walk mode; clicking one there does nothing); each label shows above its toy while walking (arrow just above the toy, centred on it), from anywhere
// in the room: far away and behind furniture too; it goes once that toy's "Click to play" chip shows; it never overlaps a chip,
// a dot, the pet tag or the page's panels; it is a hint only (aria-hidden, no pointer); it floats (not with reduced motion); playing a toy removes its
// label for the rest of the visit (also after a reload). No console errors.
import fs from "node:fs";
import { launch, device, openRoom, wait, catchErrors, checks, driver } from "../lib/lib.mjs";

const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), shots = args.filter(a => !a.startsWith("--"))[1];
const phone = args.includes("--phone"), tag = phone ? "phone" : "desk";
if (!url) { console.error("usage: node checks/tryme-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });

const b = await launch({ awake: true, gpu: true });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { failed: false });
await openRoom(p, url, { revealed: true });
const { ok, summary } = checks();
const { ev, until } = driver(p, { touch: phone });
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/tryme-" + n + "-" + tag + ".png" }); };
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000); await wait(800);
const TOYS = ["cube", "guitar", "records"];

// the labels on screen now, each with its label + arrow box, where its toy's top is on screen, and what it overlaps
const look = () => ev(TOYS => {
  const R = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const hit = (a, c, m = 0) => a.r > c.l - m && a.l < c.r + m && a.b > c.t - m && a.t < c.b + m;
  const vis = e => { const cs = getComputedStyle(e); return cs.visibility !== "hidden" && +cs.opacity > .05; };
  const others = [
    ...[...document.querySelectorAll(".playchip.is-on > span")].map(e => ["chip", R(e)]),
    ...[...document.querySelectorAll(".spot.is-on")].map(e => { const r = R(e), c = [(r.l + r.r) / 2, (r.t + r.b) / 2]; return ["dot " + e.dataset.spot, { l: c[0] - 12, r: c[0] + 12, t: c[1] - 12, b: c[1] + 12 }]; }),
    ...[...document.querySelectorAll(".pettag.is-on .pettag__chip, .pettag.is-on .pettag__hint")].map(e => ["pet tag", R(e)]),
    // the page's panels, by the room's own rule (room.src.js COVER; walking hides the tour's notes, page dots and arrow)
    ...[...document.querySelectorAll(".fx.is-live .note__card, .fx.is-live.note, .fx.is-live.layer__copy, #steps, #chev, #dock > *, .rail a, .hud:not([hidden]), .stick:not([hidden])")].filter(e => vis(e) && !(Room.exploring() && e.closest(".layers, #steps, #chev"))).map(e => ["panel " + (e.id || e.className.split(" ")[0]), R(e)]).filter(x => x[1].r > x[1].l)
  ];
  const out = {};
  for (const k of TOYS) {
    const el = document.querySelector(".tryme--" + k); if (!el) { out[k] = null; continue; }
    const on = el.classList.contains("is-on"), lab = R(el.querySelector(".tryme__label")), arr = R(el.querySelector(".tryme__arrow"));
    const U = __room.uses[k], v = (U.peak || U.top).clone().project(__room.camera), top = [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight];
    const chip = [...document.querySelectorAll(".playchip.is-on")].find(c => (k === "cube" ? /cube/i : k === "guitar" ? /guitar/i : /record/i).test(c.getAttribute("aria-label")));
    const box = { l: Math.min(lab.l, arr.l), t: Math.min(lab.t, arr.t), r: Math.max(lab.r, arr.r), b: Math.max(lab.b, arr.b) }, below = el.classList.contains("is-below");
    out[k] = { on, w: Math.round(lab.r - lab.l), h: Math.round(lab.b - lab.t), box, top, below, arrowTop: Math.round(arr.t - top[1]), arrowGap: Math.round(top[1] - arr.b), stem: Math.round(el.querySelector(".tryme__stem").getBoundingClientRect().height), dx: Math.round((arr.l + arr.r) / 2 - top[0]), chipTop: chip ? Math.round(chip.firstElementChild.getBoundingClientRect().top) : null,
      overlaps: on ? others.filter(o => hit(box, o[1])).map(o => o[0]) : [], aria: el.getAttribute("aria-hidden"), pe: getComputedStyle(el).pointerEvents };
  }
  for (const a of TOYS) for (const c of TOYS) if (a < c && out[a] && out[c] && out[a].on && out[c].on && hit(out[a].box, out[c].box)) out[a].overlaps.push("Try me " + c);
  return out;
}, TOYS);
const clean = L => TOYS.every(k => !L[k] || !L[k].on || !L[k].overlaps.length);
const placed = L => TOYS.every(k => !L[k] || !L[k].on || (L[k].below ? L[k].arrowTop > 0 && L[k].arrowTop < 160 && Math.abs(L[k].dx) <= 4 : L[k].arrowGap - L[k].stem >= 8 && L[k].arrowGap - L[k].stem <= 75 && Math.abs(L[k].dx) <= 4));

ok("three labels, hints only (aria-hidden, no pointer events), none on the landing page", await ev(() => Room.landing() && document.querySelectorAll(".tryme").length === 3 && [...document.querySelectorAll(".tryme")].every(e => e.getAttribute("aria-hidden") === "true" && getComputedStyle(e).pointerEvents === "none" && !e.classList.contains("is-on"))));

// the tour: no label at any stop or in between, and clicking a toy does nothing
const ever = {}; let clicked = 0, started = [];
for (const s of [1, 2, 3, 4]) {
  await ev(s => Room.goTo(s), s); await wait(phone ? 4500 : 3500);
  const L = await look(); TOYS.forEach(k => { if (L[k] && L[k].on) ever[k] = (ever[k] || 0) + 1; });
  const n = await ev(TOYS => { let n = 0; for (const k of TOYS) { const v = __room.uses[k].center.clone().project(__room.camera); if (v.z > 1 || Math.abs(v.x) > .95 || Math.abs(v.y) > .95) continue; n++; document.querySelector("canvas").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: (v.x * .5 + .5) * innerWidth, clientY: (1 - (v.y * .5 + .5)) * innerHeight })); } return n; }, TOYS);
  clicked += n; await wait(1000); const pl = await ev(() => Room.playing()); if (pl) started.push(pl);
}
for (let f = .02; f <= .96; f += .06) { await ev(f => { const max = document.getElementById("film").offsetHeight - innerHeight; window.scrollTo(0, f * max); }, f); await wait(500); (await ev(() => __room.tries())).forEach(x => { if (x.on) ever[x.key] = (ever[x.key] || 0) + 1; }); }
ok("in the tour no toy has a label, at any stop or in between", !Object.keys(ever).length, ever);
ok("in the tour clicking a toy does nothing (" + clicked + " tried)", clicked > 0 && !started.length, started);
const floatAnim = await ev(() => getComputedStyle(document.querySelector(".tryme__float")).animationName);
ok("the labels float (a slow up-and-down)", floatAnim === "tryFloat", floatAnim);

// walking: stand ~1.2 m from each toy, looking at it
await ev(() => Room.explore(true)); await wait(1500);
const near = (k, R = [1.3, 1.1, .9, .75]) => ev((k, R) => { const c = __room.uses[k].center; let best = null;
  for (const r of R) { for (let a = 0; a < 6.28; a += .1) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, q = __room.collide(x, z); if (Math.hypot(q[0] - x, q[2] - z) < 1e-6) { const e = { x, y: 1.6, z }, P = [c, __room.uses[k].top], vis = P.some(Q => { const d = [Q.x - x, Q.y - 1.6, Q.z - z], l = Math.hypot(...d); return !__room.blocked([x, 1.6, z], d.map(v => v / l), l - .3, [Q.x, Q.y, Q.z]); }); if (vis && (!best || r < best[2] || (r === best[2] && Math.abs(a - 1.57) < Math.abs(best[3] - 1.57)))) best = [x, z, r, a]; } } if (best) break; }
  if (!best) return null; const dx = c.x - best[0], dz = c.z - best[1], d = Math.hypot(dx, dz); __room.place(best[0], best[1], Math.atan2(dx, -dz), -Math.atan2(1.6 - c.y, d) * .7); return best; }, k, R);
for (const k of TOYS) {
  await near(k); await wait(1800);
  const L = await look(), m = L[k];
  ok("walking up to the " + k + ": its \"Click to play\" shows and its Try me goes", m && !m.on && m.chipTop !== null, m && { on: m.on, chipTop: m.chipTop });
  await shot("walk-" + k);
  const at = await near(k, [4.2, 3.8, 3.5]); await wait(1800);
  const F = await look(), f = F[k];
  ok("the " + k + "'s label is small (at most 64 x 30 px)", f && f.w <= 64 && f.h <= 30, f && [f.w, f.h]);
  ok("walking, " + (at ? at[2] : "?") + " m from the " + k + " (out of reach): its label shows, clear of everything, no chip", at && f && f.on && f.chipTop === null && !f.overlaps.length && placed(F), f && { on: f.on, below: f.below, chipTop: f.chipTop, gap: f.arrowGap, stem: f.stem, dx: f.dx, overlaps: f.overlaps });
  await shot("far-" + k);
}

// behind furniture: the camera (the room's debug view, window.__cam) low beside the bed, looking across it at the record player,
// where the furniture is between the eye and both the player's middle and its top. The label still shows.
const rp = await ev(() => { const c = __room.uses.records.center; return [c.x, c.y, c.z]; });
let hid = null;
for (const y of [.62, .55, .48, .7]) { for (const x of [3.25, 3.6, 2.9]) {
  const e = [x, y, rp[2] + .55];
  await ev((e, t) => { window.__cam = [e, t]; __room.kick(); }, e, rp); await wait(900);
  const r = await ev(e => { const U = __room.uses.records, v = U.center.clone().project(__room.camera), scr = v.z < 1 && Math.abs(v.x) < .92 && Math.abs(v.y) < .9;
    const blk = [U.center, U.top].every(Q => { const d = [Q.x - e[0], Q.y - e[1], Q.z - e[2]], l = Math.hypot(...d); return __room.blocked(e, d.map(v => v / l), l - .3, [Q.x, Q.y, Q.z]); });
    return { scr, blk, on: __room.tries().find(t => t.key === "records").on }; }, e);
  if (r.scr && r.blk) { hid = { e, ...r }; break; } }
  if (hid) break; }
await shot("behind-records");
ok("behind furniture (low beside the bed, the bed between you and the record player) its label still shows", hid && hid.on, hid);
await ev(() => { window.__cam = null; __room.kick(); }); await wait(800);
await ev(() => Room.explore(true)); await wait(1200);

// playing a toy removes its label for the visit
for (const k of TOYS) {
  await near(k); await wait(1200);
  await ev(k => __room.use(k), k); await until(() => Room.playing(), 8000); await wait(1500);
  ok("while playing the " + k + " no label shows", await ev(() => !document.querySelector(".tryme.is-on")));
  if (k === "cube" && await ev(() => { const c = document.querySelector(".cubeui [data-intro]"); return !!c && !c.hidden; })) { await ev(() => document.querySelector('.cubeui [data-intro] [data-act="play"]').click()); await wait(300); }
  await p.keyboard.press("Escape"); await until(() => !Room.playing(), 8000); await wait(2000);
  const L = await look(), stored = await ev(k => { try { return sessionStorage.getItem("mr-tried-" + k); } catch (e) { return "?"; } }, k);
  ok("after playing the " + k + " its label is gone (remembered for the visit)", !L[k].on && stored === "1", { on: L[k].on, stored });
}
await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 }); await wait(2500);
await ev(() => Room.explore(true)); await wait(2000); await near("cube", [3.5, 3, 2.5]); await wait(1500);
ok("after a reload (same visit) the played toys keep no label", await ev(() => __room.tries().every(t => !t.on && t.tried)));

// reduced motion: no float
await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]); await wait(300);
const calmAnim = await ev(() => getComputedStyle(document.querySelector(".tryme__float")).animationName);
ok("with reduced motion the labels do not float", calmAnim === "none", calmAnim);

ok("no console errors", !errs.length, errs);
const f = summary(tag);
await b.close();
process.exit(f ? 1 : 0);
