// The day/night switch on the window.
//   node checks/daynight-check.mjs <url> [shotsDir] [--phone]
// Checks: none on the landing page; at the bed stop it sits on the window's glass, small and quiet (the track at 68%, a
// little see-through, no label; 76 x 44 px to press), a real switch (role, name, aria-checked = daytime), clear of chips,
// dots, the pet tag, Try me and the panels; with the window's dot open it is full size (104 x 44, its label showing), clear
// of the drawer, and still flips; closed, small again; a click or a tap flips it at once and
// moves the time outside forward smoothly (through the sunset to night, through the sunrise to day) in about 2.5-3 s, then
// holds it; Space and Enter work; it is remembered after a reload; with reduced motion the time changes at once; it hides
// while a game is open; facing the window while walking it shows. No console errors.
import fs from "node:fs";
import { launch, device, openRoom, wait, catchErrors, checks, driver } from "../lib/lib.mjs";

const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), shots = args.filter(a => !a.startsWith("--"))[1];
const phone = args.includes("--phone"), tag = phone ? "phone" : "desk";
if (!url) { console.error("usage: node checks/daynight-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });

const b = await launch({ awake: true, gpu: true });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { failed: false });
await openRoom(p, url, { revealed: true });
const { ok, summary } = checks();
const { ev, until } = driver(p, { touch: phone });
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/daynight-" + n + "-" + tag + ".png" }); };
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000); await wait(800);

const state = () => ev(() => {
  const el = document.querySelector(".daynight"); if (!el) return null;
  const r = el.getBoundingClientRect(), tr = el.querySelector(".daynight__track").getBoundingClientRect(), box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  const R = e => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; };
  const hit = (a, c) => a.r > c.l && a.l < c.r && a.b > c.t && a.t < c.b;
  const vis = e => { const cs = getComputedStyle(e); return cs.visibility !== "hidden" && +cs.opacity > .05; };
  const others = [
    ...[...document.querySelectorAll(".playchip.is-on > span")].map(e => ["chip", R(e)]),
    ...[...document.querySelectorAll(".spot.is-on")].map(e => { const q = R(e), c = [(q.l + q.r) / 2, (q.t + q.b) / 2]; return ["dot " + e.dataset.spot, { l: c[0] - 12, r: c[0] + 12, t: c[1] - 12, b: c[1] + 12 }]; }),
    ...[...document.querySelectorAll(".pettag.is-on .pettag__chip, .pettag.is-on .pettag__hint")].map(e => ["pet tag", R(e)]),
    ...[...document.querySelectorAll(".tryme.is-on .tryme__label")].map(e => ["Try me", R(e)]),
    ...[...document.querySelectorAll(".fx.is-live .note__card, .fx.is-live.note, .fx.is-live.layer__copy, #steps, #chev, #dock > *, .rail a, .hud:not([hidden]), .stick:not([hidden])")].filter(e => vis(e) && !(Room.exploring() && e.closest(".layers, #steps, #chev"))).map(e => ["panel " + (e.id || e.className.split(" ")[0]), R(e)]).filter(x => x[1].r > x[1].l)
  ];
  // the window's glass on screen (both panes, x 3.84-5.26, y 1.35-2.50, z -0.08)
  const P = [[3.84, 1.35], [5.26, 1.35], [3.84, 2.5], [5.26, 2.5]].map(([x, y]) => { const v = new __room.camera.position.constructor(x, y, -.08).project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
  const glass = { l: Math.min(...P.map(q => q[0])), r: Math.max(...P.map(q => q[0])), t: Math.min(...P.map(q => q[1])), b: Math.max(...P.map(q => q[1])) };
  const cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
  const d = document.getElementById("drawer"), dr = d && !d.hidden && d.classList.contains("is-open") ? R(d) : null;
  const txt = el.querySelector(el.getAttribute("aria-checked") === "true" ? ".daynight__txt--day" : ".daynight__txt--night");
  return { on: el.classList.contains("is-on"), big: el.classList.contains("is-big"), trackW: Math.round(tr.width), inOp: +getComputedStyle(el.querySelector(".daynight__in")).opacity, label: +getComputedStyle(txt).opacity > .5, underDrawer: !!(dr && hit(box, dr)), w: Math.round(r.width), h: Math.round(r.height), trackH: Math.round(tr.height), role: el.getAttribute("role"), name: el.getAttribute("aria-label"), checked: el.getAttribute("aria-checked"), tab: el.tabIndex,
    cx: Math.round(cx), cy: Math.round(cy), onGlass: cx > glass.l && cx < glass.r && cy > glass.t && cy < glass.b, glass, overlaps: others.filter(o => hit(box, o[1])).map(o => o[0]),
    hour: __room.hour(), day: Room.daylight(), uDay: __room.sky.material.uniforms.uDay.value };
});

let s = await state();
ok("on the landing page the switch is hidden and out of the tab order", s && !s.on && s.tab === -1 && await ev(() => Room.landing()), s && { on: s.on, tab: s.tab });

await ev(() => Room.goTo(4)); await wait(phone ? 4500 : 3500);
s = await state();
ok("at the bed stop it shows on the window's glass", s.on && s.onGlass, { on: s.on, at: [s.cx, s.cy], glass: s.glass });
ok("a real switch: role switch, named, aria-checked says daytime, at least 44 px to press, in the tab order", s.role === "switch" && s.name === "Daytime outside" && s.checked === String(s.day) && s.w >= 76 && s.h >= 44 && s.tab === 0, { role: s.role, name: s.name, checked: s.checked, day: s.day, w: s.w, h: s.h, tab: s.tab });
ok("small and quiet in the room: the track about 71 x 24 px, a little see-through, no label", !s.big && s.trackW < 80 && s.trackH < 28 && s.inOp < .9 && !s.label, { big: s.big, track: [s.trackW, s.trackH], opacity: s.inOp, label: s.label });
ok("clear of chips, dots, the pet tag, Try me and the panels", !s.overlaps.length, s.overlaps);
await shot(s.day ? "day" : "night");

// flip it with a click (a tap on the phone) and watch the clock
const press = async () => { const c = await state(); if (phone) await p.touchscreen.tap(c.cx, c.cy); else await p.mouse.click(c.cx, c.cy); };
async function flip(how) {
  const a = await state(), from = a.hour;
  if (how === "click") await press(); else { await ev(() => document.querySelector(".daynight").focus()); await p.keyboard.press(how); }
  const t0 = Date.now(), samples = []; let first = null;   // first: how soon (ms) the switch shows its new state
  while (Date.now() - t0 < 4500) { const x = await ev(() => ({ h: __room.hour(), c: document.querySelector(".daynight").getAttribute("aria-checked") })); if (first === null && x.c !== String(a.day)) first = Date.now() - t0; samples.push([Date.now() - t0, x.h]); if (samples.length > 3 && Math.abs(x.h - samples[samples.length - 2][1]) < 1e-6 && Math.abs(x.h - samples[samples.length - 3][1]) < 1e-6 && Date.now() - t0 > 600) break; await wait(60); }
  const b2 = await state(), end = samples.find(q => Math.abs(q[1] - b2.hour) < 1e-6);
  let fwd = true, prev = from; for (const [, h] of samples) { const d = ((h - prev) % 24 + 24) % 24; if (d > 12.5) fwd = false; prev = h; }
  const mids = new Set(samples.filter(q => Math.abs(q[1] - from) > .01 && Math.abs(q[1] - b2.hour) > .01).map(q => q[1].toFixed(2))).size;
  return { from: +from.toFixed(2), to: +b2.hour.toFixed(2), ms: end ? end[0] : null, mids, fwd, before: a.day, after: b2.day, first, checked: b2.checked, uDay: +b2.uDay.toFixed(3) };
}
const f1 = await flip("click"), wantTo1 = f1.before ? 22 : 12.5;
ok("a " + (phone ? "tap" : "click") + " flips it at once and moves the time forward smoothly to " + (f1.before ? "night (through the sunset)" : "day (through the sunrise)") + " in about 2.5-3.5 s",
  f1.after === !f1.before && f1.first !== null && f1.first < 300 && Math.abs(f1.to - wantTo1) < .01 && f1.fwd && f1.mids >= 8 && f1.ms >= 1500 && f1.ms <= 4000, f1);
await wait(600); await shot(f1.after ? "day" : "night");
const held = await state(); await wait(2500); const held2 = await state();
ok("then the time holds (the day no longer passes on its own)", Math.abs(held.hour - held2.hour) < 1e-6 && held2.day === f1.after, { a: held.hour, b: held2.hour });
const f2 = await flip("Space");
ok("Space flips it back, the other way round the clock", f2.after === !f2.before && Math.abs(f2.to - (f2.before ? 22 : 12.5)) < .01 && f2.fwd && f2.mids >= 8, f2);
const f3 = await flip("Enter");
ok("Enter flips it too", f3.after === !f3.before && Math.abs(f3.to - (f3.before ? 22 : 12.5)) < .01, f3);
const night = Math.abs(f3.to - 22) < .01;
ok("the room's daylight follows (none at night, full by day)", night ? f3.uDay < .01 : f3.uDay > .99, { uDay: f3.uDay, night });

// remembered for the visit
await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 }); await wait(2500);
const r1 = await ev(() => ({ hour: __room.hour(), day: Room.daylight() }));
ok("after a reload it is still " + (night ? "night" : "day"), Math.abs(r1.hour - (night ? 22 : 12.5)) < .01 && r1.day === !night, r1);

// the window's dot open: full size beside its drawer, and it still works; closed, small again
await ev(() => document.querySelector('.spot[data-spot="window"]').click()); await wait(3500);
s = await state();
ok("with the window's dot open it is full size (104 x 44, its label showing), on the glass, clear of the drawer", s.on && s.big && s.w >= 104 && s.h >= 44 && s.trackW >= 100 && s.inOp > .99 && s.label && s.onGlass && !s.underDrawer, { on: s.on, big: s.big, w: s.w, h: s.h, track: [s.trackW, s.trackH], label: s.label, onGlass: s.onGlass, underDrawer: s.underDrawer });
await shot("window-open");
const g1 = await flip("click");
ok("and a " + (phone ? "tap" : "click") + " there flips it", g1.after === !g1.before && Math.abs(g1.to - (g1.before ? 22 : 12.5)) < .01, g1);
await ev(() => document.getElementById("drawerClose").click()); await wait(2500);
s = await state();
ok("with the drawer closed it is small again", s.on && !s.big && s.trackW < 80, { on: s.on, big: s.big, trackW: s.trackW });

// walking, facing the window; and hidden while a game is open
await ev(() => Room.goTo(4)); await wait(phone ? 4500 : 3500);
await ev(() => Room.explore(true)); await wait(1500);
await ev(() => __room.place(4.5, 2.4, 0, .08)); await wait(1500);
s = await state();
ok("walking, facing the window: it shows on the glass, clear of everything", s.on && s.onGlass && !s.overlaps.length, { on: s.on, onGlass: s.onGlass, overlaps: s.overlaps, at: [s.cx, s.cy] });
await shot("walk");
await ev(() => __room.use("records")); await until(() => Room.playing(), 8000); await wait(1200);
ok("while a game is open it hides", !(await state()).on);
await p.keyboard.press("Escape"); await until(() => !Room.playing(), 8000); await wait(1500);

// reduced motion: at once
await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 }); await wait(2500);
await ev(() => Room.goTo(4)); await wait(2500);
const c0 = await ev(() => Room.daylight()); await press(); await wait(120);
const c1 = await ev(() => ({ hour: __room.hour(), day: Room.daylight() }));
ok("with reduced motion the time changes at once", c1.day === !c0 && Math.abs(c1.hour - (c0 ? 22 : 12.5)) < .01, c1);

ok("no console errors", !errs.length, errs);
const f = summary(tag);
await b.close();
process.exit(f ? 1 : 0);
