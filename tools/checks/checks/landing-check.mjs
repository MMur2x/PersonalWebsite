// The landing page (tour stop 0, before the first scroll, not walking): nothing in the room is clickable.
//   node checks/landing-check.mjs <url> [shotsDir] [--phone]
// At the top: no dot, chip, pet tag, pinboard card or "Try me" shows; pointing at or clicking every object in view does nothing
// (no glow, no pointer cursor, no door, game or drawer); Enter does nothing; Tab never reaches the room (only the page's own
// controls). After one scroll step, everything comes back; scrolling back to the very top hides it again; "Walk around" brings
// it back too. No console errors.
import fs from "node:fs";
import { launch, device, openRoom, wait, catchErrors, checks, driver } from "../lib/lib.mjs";

const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), shots = args.filter(a => !a.startsWith("--"))[1];
const phone = args.includes("--phone"), tag = phone ? "phone" : "desk";
if (!url) { console.error("usage: node checks/landing-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });

const b = await launch({ awake: true, gpu: true });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { failed: false });
await openRoom(p, url, { revealed: true });
const { ok, summary } = checks();
const { ev, until, click } = driver(p, { touch: phone });
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + n + "-" + tag + ".png" }); };
// the pet loads 400 ms after the first view: wait for it, so its tag is tested too
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000); await wait(1200);

// what is on screen from the room's own interface
const ROOM = ".spot, .playchip, .pettag, .boardcard, .tryme";
const seen = () => ev(sel => {
  const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && +cs.opacity > .05; };
  const by = s => [...document.querySelectorAll(s)].filter(vis).length;
  return { spots: by(".spot"), chips: by(".playchip"), tag: by(".pettag"), cards: by(".boardcard"), tryme: by(".tryme"),
    focusable: [...document.querySelectorAll(sel)].flatMap(e => [e, ...e.querySelectorAll("button, input, a")]).filter(e => e.tabIndex >= 0 && vis(e)).length,
    hiddenSpots: [...document.querySelectorAll(".spot")].every(e => e.getAttribute("aria-hidden") === "true"),
    landing: Room.landing(), cls: document.documentElement.classList.contains("is-landing") };
}, ROOM);
// every use target's middle (and top) on screen, as page points
const targets = () => ev(() => Object.keys(__room.uses).flatMap(k => { const U = __room.uses[k]; return [U.center, U.top].filter(Boolean).map(P => { const v = P.clone().project(__room.camera); return { k, x: (v.x * .5 + .5) * innerWidth, y: (1 - (v.y * .5 + .5)) * innerHeight, z: v.z }; }); }).filter(t => t.z < 1 && t.z > -1 && t.x > 4 && t.x < innerWidth - 4 && t.y > 4 && t.y < innerHeight - 4));
const state = () => ev(() => ({ playing: Room.playing(), doors: [__room.uses.doorL.open, __room.uses.doorR.open], hover: __room.hover(), hoverCls: document.documentElement.classList.contains("room-hover"), drawer: !!document.querySelector(".drawer:not([hidden])"), open: document.documentElement.classList.contains("drawer-open"), cursor: getComputedStyle(document.body).cursor, scroll: scrollY }));

const s0 = await seen();
ok("the landing page is on at the top (html.is-landing, Room.landing())", s0.landing && s0.cls, s0);
ok("no dots, chips, pet tag, pinboard cards or Try me show", !s0.spots && !s0.chips && !s0.tag && !s0.cards && !s0.tryme, s0);
ok("the dots are aria-hidden and nothing in the room is focusable", s0.hiddenSpots && s0.focusable === 0, s0);
await shot("landing");

// point at and click every object in view
const T0 = await targets(); let reacted = [];
for (const t of T0) {
  if (!phone) { await p.mouse.move(t.x, t.y); await wait(160); const st = await state(); if (st.hover || st.hoverCls || st.cursor === "pointer") reacted.push({ k: t.k, how: "hover", st }); }
  const picked = await ev(t => __room.pickAt(t.x, t.y), t); if (picked) reacted.push({ k: t.k, how: "pick", picked });
}
ok("pointing at the objects in view lights nothing up (no glow, default cursor)", !reacted.length, { inView: [...new Set(T0.map(t => t.k))], reacted });
reacted = [];
for (const t of T0) {
  if (phone) await p.touchscreen.tap(t.x, t.y); else await p.mouse.click(t.x, t.y);
  await wait(450); const st = await state();
  if (st.playing || st.doors[0] || st.doors[1] || st.drawer || st.open || st.scroll > 2) { reacted.push({ k: t.k, st }); break; }
}
ok((phone ? "tapping" : "clicking") + " the objects does nothing (no door, game or drawer)", !reacted.length, reacted);
await p.keyboard.press("Enter"); await wait(400);
const se = await state();
ok("Enter does nothing to the room", !se.playing && !se.doors[0] && !se.doors[1] && !se.drawer, se);

// Tab: the page's own controls only, never the room
await ev(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.scrollTo(0, 0); });
const tabbed = [];
for (let i = 0; i < 40; i++) {
  await p.keyboard.press("Tab"); await wait(30);
  const f = await ev(sel => { const a = document.activeElement; if (!a || a === document.body) return null; return { room: !!a.closest(sel) || a.tagName === "CANVAS", name: (a.getAttribute("aria-label") || a.textContent || a.tagName).trim().slice(0, 32) }; }, ROOM);
  if (f) tabbed.push(f);
}
const scrolledByTab = await ev(() => scrollY);
ok("Tab never reaches the room (40 presses)", tabbed.every(f => !f.room), { roomStops: tabbed.filter(f => f.room), firstFew: tabbed.slice(0, 8).map(f => f.name) });
await ev(() => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); window.scrollTo(0, 0); }); await wait(1500);
if (scrolledByTab > 2) await until(() => Room.landing(), 4000);

// one scroll step: everything comes back
if (phone) await ev(() => Room.goTo(1)); else { await p.mouse.move(720, 450); for (let i = 0; i < 4; i++) { await p.mouse.wheel({ deltaY: 300 }); await wait(120); } await ev(() => Room.goTo(1)); }
await until(() => !Room.landing(), 4000); await wait(phone ? 4500 : 3500);
const s1 = await seen();
ok("one scroll step ends the landing page", !s1.landing && !s1.cls, s1);
ok("the dots come back (and are not aria-hidden)", s1.spots > 0 && !s1.hiddenSpots, s1);
ok("in the tour there is still no Try me (those are for walk mode)", s1.tryme === 0, s1);
const tries = await ev(() => { let n = 0; for (const k of ["doorL", "cube", "guitar", "records"]) { const U = __room.uses[k], v = U.center.clone().project(__room.camera); if (v.z > 1 || Math.abs(v.x) > .95 || Math.abs(v.y) > .95) continue; n++; document.querySelector("canvas").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: (v.x * .5 + .5) * innerWidth, clientY: (1 - (v.y * .5 + .5)) * innerHeight })); } return n; }); await wait(1500);
ok("clicking the toys in the tour does nothing: they are for walk mode", tries > 0 && await ev(() => !Room.playing() && !__room.uses.doorL.open && !__room.uses.doorR.open), { tries });
await shot("tour-stop1");

// back to the very top: hidden again
await ev(() => window.scrollTo(0, 0)); await until(() => Room.landing(), 6000); await wait(800);
const s2 = await seen();
ok("scrolling back to the very top brings the landing page back", s2.landing && !s2.spots && !s2.chips && !s2.tag && !s2.tryme && s2.focusable === 0, s2);

// Walk around: comes back too
await click("[data-explore]"); await until(() => Room.exploring() && !Room.landing(), 4000); await wait(2500);
const s3 = await seen();
ok("\"Walk around\" ends it: walking, the dots back", !s3.landing && !s3.cls && s3.spots > 0, s3);
await shot("walk-in");
await ev(() => Room.explore(false)); await ev(() => window.scrollTo(0, 0)); await wait(1500);
ok("leaving walk mode at the top: the landing page again", await ev(() => Room.landing()));
// a walking key from the landing page starts walking (and ends it)
if (!phone) { await p.keyboard.down("w"); await wait(500); await p.keyboard.up("w"); await wait(800); ok("W walks in from the landing page", await ev(() => Room.exploring() && !Room.landing())); }

ok("no console errors", !errs.length, errs);
const f = summary(tag);
await b.close();
process.exit(f ? 1 : 0);
