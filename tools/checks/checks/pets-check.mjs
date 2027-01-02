// The pet on the bed in a real browser, the way a visitor meets it: mouse, touch or keys only.
//   node checks/pets-check.mjs <url> [shotsDir] [--phone] [--calm] [--frames]
// The tag, hovering and clicking are for walk mode: in the tour he is only there to look at.
// --phone 390x844 (touch); --calm: reduced motion; --frames: also measures the frame time with the pet against the record player
// spinning (Room.bench, 4 s each).
// Checks: Osiris loads after the room's first view and from his own GLB (under 400 KB); asleep, breathing; the tag ("My cat:
// Osiris", the pencil 44x44 "Rename your pet", "Click / Tap to change pets!") over him, not on another chip, hidden while a
// drawer is open; hover wakes him (desktop); renaming (Enter saves, Esc cancels, empty puts the name back, only allowed
// characters); a drag on him turns the view and opens nothing; the picker (the pet or the hint opens it; tabs and swatches with
// arrows and Enter; live changes; a new animal loads with the spinner; Back to Osiris; Done; Esc); the name kept across
// animals; 'room:pet' with the species only; not a hotspot (the found total stays 19); nothing new blocks walking; on a phone
// the sheet sits at the bottom and the pet above it; reduced motion: only the breathing; no console errors.
import fs from "node:fs";
import { launch, device, catchErrors, openRoom, checks, driver, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args[0], shots = args[1] && !args[1].startsWith("--") ? args[1] : null;
const phone = args.includes("--phone"), calmM = args.includes("--calm"), frames = args.includes("--frames"), touch = phone;
const tag = (phone ? "phone" : "desk") + (calmM ? "-calm" : "");
if (!url) { console.error("usage: node checks/pets-check.mjs <url> [shotsDir] [--phone] [--calm] [--frames]"); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });
const b = await launch({ window: phone ? "390,844" : "1536,920", at00: true, gpu: true, awake: true, autoplay: true, defaultViewport: null, protocolTimeout: 600000 });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : "desk", { ua: "android", reduce: calmM });
const errs = catchErrors(p, { failed: true });
await p.evaluateOnNewDocument(() => {
  window.__petLog = { settled: 0, events: [] };
  document.addEventListener("room:settled", () => { if (!__petLog.settled) __petLog.settled = performance.now(); });
  document.addEventListener("room:pet", e => __petLog.events.push(e.detail));
});
await openRoom(p, url, { revealed: true });
const { ok, summary } = checks();
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + n + "-" + tag + ".png" }); };
const { ev, tap, click, press, until, visible } = driver(p, { touch });
// a person taps the tag once it has settled: it fades in, and moves off a dot that fades in under it a moment later
const tagStill = async () => { let last = "", since = Date.now(); const t0 = Date.now();
  while (Date.now() - t0 < 8000) { const k = await ev(() => { const t = document.querySelector(".pettag"); return t.classList.contains("is-on") && getComputedStyle(t).opacity === "1" ? t.style.transform : ""; });
    if (k !== last) { last = k; since = Date.now(); } else if (k && Date.now() - since >= 900) return; await wait(100); } };
const S = () => ev(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state());

/* ---- load */
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000);
let st = await S();
ok("Osiris is on the bed: an adult grey cat named Osiris (cat_adult)", st && st.model === "cat_adult" && st.pet.species === "cat" && st.pet.age === "adult" && st.pet.color === "grey" && st.pet.name === "Osiris", st);
const res = await ev(() => { const r = performance.getEntriesByType("resource").filter(e => /models\/pets\//.test(e.name)); return { files: r.map(e => e.name.replace(/^.*\/pets\//, "")), start: r.length ? Math.min(...r.map(e => e.startTime)) : -1, settled: __petLog.settled, pets: performance.getEntriesByType("resource").filter(e => /play-pets/.test(e.name)).map(e => e.startTime)[0] }; });
ok("only his model is downloaded, after the room's first view (room:settled)", res.files.length === 1 && /^cat_adult\.glb/.test(res.files[0]) && res.start > res.settled && res.pets > res.settled, res);
const sizes = Object.fromEntries(fs.readdirSync(new URL("../../../assets/models/pets/", import.meta.url)).filter(f => f.endsWith(".glb")).map(f => [f, fs.statSync(new URL("../../../assets/models/pets/" + f, import.meta.url)).size]));
ok("every pet GLB is under 400 KB", Object.values(sizes).every(n => n < 400 * 1024), sizes);
const faceErr = () => ev(() => { let g = null, h = null; __room.scene.traverse(o => { if (o.userData && o.userData.petGroup && o.parent) g = o; }); g.traverse(o => { if (o.isBone && o.name === "head") h = o; });
  const p = h.getWorldPosition(h.position.clone()), d = h.position.clone().set(0, 1, 0).applyQuaternion(h.getWorldQuaternion(h.quaternion.clone()));
  const err = to => { let a = Math.atan2(to[0] - p.x, to[1] - p.z) - Math.atan2(d.x, d.z); while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return Math.round(Math.abs(a) * 180 / Math.PI); };
  return { doorway: err([5.0, 5.3]), bedStop: err([3.05, 3.72]) }; });
let fe = await faceErr();
ok("he faces you: the face points within 35° of the doorway (where a visit starts) and of the bed stop, never at the window", fe.doorway <= 35 && fe.bedStop <= 35, fe);
ok("asleep: eyes shut, head down, breathing", st.wake < .05 && st.open < .05 && st.anims.includes("breathe"), { wake: st.wake, open: st.open, anims: st.anims });
ok("not a hotspot: no dot for it, the found total is still 19", await ev(() => !document.querySelector('.spot[data-spot*="pet"]') && /of 19/.test((document.querySelector(".found, [data-found], .hud") || document.body).textContent)));

/* ---- the tour: no tag, and clicking him does nothing. Walking, beside the bed: the tag */
await ev(() => Room.goTo(4)); await wait(calmM ? 1500 : 4000);
const inTour = await ev(() => { const v = __room.uses.pet.center.clone().project(__room.camera), x = (v.x * .5 + .5) * innerWidth, y = (1 - (v.y * .5 + .5)) * innerHeight, t = document.querySelector(".pettag"); document.querySelector("canvas").dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y })); return { on: t.classList.contains("is-on"), shown: getComputedStyle(t).visibility !== "hidden" && getComputedStyle(t).display !== "none", seen: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }; }); await wait(900);
ok("in the tour he is there but there is no tag, and a click on him does nothing", inTour.seen && !inTour.on && !inTour.shown && !(await ev(() => Room.playing())), inTour);
// walk to the foot of the bed and look at him from there
const atBed = async ms => { await ev(() => { if (!Room.exploring()) Room.explore(true); }); await wait(1300); await ev(() => { const c = __room.uses.pet.center; let best = null; for (const r of [1.9, 2.1, 2.3, 2.6, 1.7]) { for (const a of [0, .15, -.15, .3, -.3, .5, -.5]) { const t = Math.atan2(4.0 - c.x, 4.5 - c.z) + a, x = c.x + Math.sin(t) * r, z = c.z + Math.cos(t) * r, q = __room.collide(x, z); if (Math.hypot(q[0] - x, q[2] - z) < 1e-6) { best = [x, z]; break; } } if (best) break; }
  const dx = c.x - best[0], dz = c.z - best[1]; __room.place(best[0], best[1], Math.atan2(dx, -dz), -Math.atan2(1.6 - c.y, Math.hypot(dx, dz)) * .8); }); await wait(ms); };
await atBed(calmM ? 1200 : 2500);
await until(() => __mrPlay.pets.state().tag, 6000);
const T = await ev(() => { const t = document.querySelector(".pettag"), r = t.firstChild.getBoundingClientRect(), pen = t.querySelector(".pettag__pen").getBoundingClientRect();
  const others = [...document.querySelectorAll(".playchip.is-on > span, .spot.is-on, .boardcard.is-on")].map(e => e.getBoundingClientRect()).filter(o => o.width && o.right > r.left && o.left < r.right && o.bottom > r.top && o.top < r.bottom);
  return { on: t.classList.contains("is-on"), chip: t.querySelector(".pettag__txt").textContent, hint: t.querySelector("[data-hint]").textContent, h: Math.round(t.querySelector('.pettag__chip').getBoundingClientRect().height), pen: [Math.round(pen.width), Math.round(pen.height)], label: t.querySelector(".pettag__pen").getAttribute("aria-label"), overlaps: others.length,
    bg: getComputedStyle(t.querySelector(".pettag__chip")).backgroundColor }; });
ok("the tag reads 'My cat: Osiris' with '" + (touch ? "Tap" : "Click") + " to change pets!' under it", T.on && T.chip === "My cat: Osiris" && T.hint === (touch ? "Tap" : "Click") + " to change pets!", T);
ok("the tag is small: a chip under 32 px high", T.h < 32, T.h);
ok("the pencil is 44x44 and labelled 'Rename your pet'", T.pen[0] >= 44 && T.pen[1] >= 44 && T.label === "Rename your pet", T.pen);
ok("the tag sits on no other chip or dot", T.overlaps === 0, T.overlaps);
await shot("bed");

/* ---- hover wakes him (a mouse) */
const petXY = () => ev(() => { const v = __room.uses.pet.center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
if (!touch) {
  const hb = await ev(() => { const r = document.querySelector(".pettag [data-hint]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(hb[0], hb[1]); await wait(calmM ? 300 : 1500);
  st = await S();
  ok("hovering the hint (or the pet) wakes him: head up, eyes open", st.wake > .6 && st.open > .3, { wake: st.wake, open: st.open });
  await p.mouse.move(640, 300); await wait(calmM ? 300 : 2000);
  st = await S(); ok("and he settles back to sleep", st.wake < .3, st.wake);
}

/* ---- rename */
await click(".pettag__pen"); await wait(150);
ok("the pencil opens the name for editing, focused", await ev(() => document.activeElement && document.activeElement.classList.contains("pettag__in")));
await p.keyboard.down("Control"); await p.keyboard.press("a"); await p.keyboard.up("Control");
await p.keyboard.type("Sir <b>Pounce!</b>"); await wait(100);
ok("only letters, numbers, spaces, hyphens and apostrophes go in", await ev(() => document.querySelector(".pettag__in").value) === "Sir bPounceb", await ev(() => document.querySelector(".pettag__in").value));
await press("Enter");
ok("Enter saves: 'My cat: Sir bPounceb'", await ev(() => document.querySelector(".pettag__txt").textContent) === "My cat: Sir bPounceb" && (await S()).pet.name === "Sir bPounceb");
await click(".pettag__pen"); await p.keyboard.type("XYZ"); await press("Escape");
ok("Esc cancels the edit (and closes nothing else)", (await S()).pet.name === "Sir bPounceb" && !(await ev(() => !!Room.playing())));
await click(".pettag__pen"); await p.keyboard.down("Control"); await p.keyboard.press("a"); await p.keyboard.up("Control"); await press("Backspace");
await ev(() => document.querySelector(".pettag__in").blur()); await wait(100);
ok("an empty name puts the last one back (blur saves)", (await S()).pet.name === "Sir bPounceb");
await click(".pettag__pen"); await p.keyboard.down("Control"); await p.keyboard.press("a"); await p.keyboard.up("Control"); await p.keyboard.type("Biscuit"); await press("Enter");
ok("the name is only ever text", await ev(() => !document.querySelector(".pettag b, .pettag img, .pettag [onerror]") || document.querySelectorAll(".pettag b").length === 1 && !document.querySelector(".pettag b *")));

/* ---- a drag starting on him turns the view and opens nothing */
if (!touch) {
  const [x, y] = await petXY(); await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x + i * 14, y); await wait(16); } await p.mouse.up(); await wait(600);
  ok("a drag that starts on the pet opens nothing", !(await ev(() => !!Room.playing())));
  await atBed(1500);
}

/* ---- the picker: the hint opens it */
await until(() => __mrPlay.pets.state().tag, 6000);
await tagStill(); await click(".pettag [data-hint]");
await until(() => Room.playing() === "pets" && document.querySelector(".petui"), 15000); await wait(calmM ? 500 : 1800);
st = await S();
const U = await ev(() => { const d = document.querySelector(".petui"), r = d.querySelector(".petui__panel").getBoundingClientRect(); return { role: d.getAttribute("role"), modal: d.getAttribute("aria-modal"), tabs: [...d.querySelectorAll('[role="tab"]')].map(t => t.textContent), sel: (d.querySelector('[role="tab"][aria-selected="true"]') || {}).textContent, focus: document.activeElement && document.activeElement.getAttribute("data-tab"), desc: d.querySelector("[data-desc]").textContent, tagHidden: !document.querySelector(".pettag").classList.contains("is-on"), panel: { top: r.top, bottom: r.bottom, h: innerHeight, w: r.width, vw: innerWidth }, small: [...d.querySelectorAll("button")].filter(x => { const q = x.getBoundingClientRect(); return q.width && (q.height < 44 || q.width < 44); }).length }; });
ok("the hint opens the picker: a dialog, the tabs Cat · Dog · Chameleon · Snake · Hamster, Cat chosen and focused", U.role === "dialog" && U.modal === "true" && U.tabs.join() === "Cat,Dog,Chameleon,Snake,Hamster" && U.sel === "Cat" && U.focus === "cat", U);
ok("it says what is shown, with the name", U.desc === "Grey adult cat, no pattern, named Biscuit", U.desc);
ok("awake while the picker is open: looking at you", st.wake > .6 && st.open > .3, { wake: st.wake, open: st.open });
ok("the tag hides while the picker is open", U.tagHidden);
ok("every button is at least 44x44", U.small === 0, U.small);
if (phone) {
  const pt = await petXY();
  ok("a phone gets a bottom sheet, and the pet stays in sight above it", Math.abs(U.panel.bottom - U.panel.h) < 2 && U.panel.w >= U.panel.vw - 2 && pt[1] < U.panel.top - 10 && pt[1] > 60, { panel: U.panel, pet: pt });
}
await shot("picker");
// a colour, live
await click('.petui [data-k="color"][data-v="orange"]'); await wait(400);
st = await S(); ok("a swatch changes him live (orange)", st.pet.color === "orange" && st.model === "cat_adult");
await click('.petui [data-k="pattern"][data-v="stripes"]'); await wait(600); await shot("orange-stripes");
// keys: the tabs with arrows (a new animal loads with the spinner), the name kept
await ev(() => document.querySelector('.petui [role="tab"][aria-selected="true"]').focus());
await press("ArrowRight", 60);
const spin = await ev(() => document.querySelector(".petui [data-load]").classList.contains("on") && document.querySelector(".petui [data-load] span").textContent);
ok("arrows move along the tabs and choose: a dog, with the spinner while it loads", (await S()).pet.species === "dog" && (spin === "Bringing the dog…" || (await S()).model === "dog_adult"), spin);
await until(() => __mrPlay.pets.state().model === "dog_adult" && !__mrPlay.pets.state().loading, 20000); await wait(800);
st = await S(); ok("the dog arrives (adult, short hair, black), still named Biscuit", st.model === "dog_adult" && st.pet.color === "black" && st.pet.name === "Biscuit", st.pet);
ok("the spinner goes", await ev(() => !document.querySelector(".petui [data-load]").classList.contains("on")));
await shot("dog");
await ev(() => document.querySelector('.petui [data-k="coat"][aria-checked="true"]').focus()); await press("ArrowRight", 60);
await until(() => __mrPlay.pets.state().model === "dog_adult_long", 20000); await wait(800);
ok("Coat: arrows in a radio group (long hair loads its own model)", (await S()).model === "dog_adult_long");
for (const [sp, model] of [["chameleon", "chameleon"], ["snake", "snake"], ["hamster", "hamster"]]) {
  await click('.petui [data-tab="' + sp + '"]');
  await until(m => __mrPlay.pets.state().model === m && !__mrPlay.pets.state().loading, 20000, 100, model); await wait(1000);
  st = await S(); ok("the " + sp + " tab: its own model and options, the name kept", st.model === model && st.pet.name === "Biscuit", st.pet);
  if (sp !== "hamster") { await press("Escape"); await until(() => !Room.playing(), 6000); await wait(800); fe = await faceErr(); const most = sp === "chameleon" ? 65 : 35; ok("the " + sp + (most > 35 ? " stands side-on, its head your way (within 65°; an eye looks at you)" : " faces you too"), fe.doorway <= most && fe.bedStop <= most, fe); await tagStill(); await click(".pettag [data-hint]"); await until(() => !!document.querySelector(".petui"), 10000); await wait(600); }
  await shot(sp);
}
ok("the hamster has the four patterns", await ev(() => [...document.querySelectorAll('.petui [data-k="pattern"]')].map(b => b.textContent).join()) === "None,Banded,Dominant spot,Roan");
// Back to Osiris, then Done
await press("Escape"); await until(() => !Room.playing(), 6000); await wait(600); await ev(() => { __petLog.events.length = 0; });
await tagStill(); await click(".pettag [data-hint]"); await until(() => !!document.querySelector(".petui"), 10000); await wait(600);
await click('.petui [data-a="osiris"]');
await until(() => __mrPlay.pets.state().model === "cat_adult", 10000); await wait(400);
st = await S(); ok("Back to Osiris: the grey cat again, named Osiris", st.pet.species === "cat" && st.pet.color === "grey" && st.pet.pattern === "none" && st.pet.name === "Osiris", st.pet);
await click('.petui [data-tab="snake"]'); await until(() => __mrPlay.pets.state().model === "snake", 10000);
await click('.petui [data-a="done"]'); await until(() => !Room.playing(), 6000); await wait(800);
let log = await ev(() => __petLog.events);
ok("Done closes it; 'room:pet' says the species only (snake)", !(await ev(() => !!document.querySelector(".petui"))) && log.length === 1 && JSON.stringify(log[0]) === '{"species":"snake"}', log);
ok("the choice stays for the visit: the snake is on the bed, the tag says 'My snake: Osiris'", (await S()).model === "snake" && await ev(() => document.querySelector(".pettag__txt").textContent) === "My snake: Osiris");
// Esc closes, no event when the species did not change
await until(() => __mrPlay.pets.state().tag, 6000);
await tagStill(); await click(".pettag [data-hint]"); await until(() => !!document.querySelector(".petui"), 10000); await wait(500);
await click('.petui [data-k="color"][data-v="corn"]'); await wait(300);
await press("Escape"); await until(() => !Room.playing(), 6000);
log = await ev(() => __petLog.events);
ok("Esc closes the picker; a new colour alone sends no event", !(await ev(() => !!document.querySelector(".petui"))) && log.length === 1 && (await S()).pet.color === "corn");
// opening by the pet itself
const [px, py] = await petXY(); await tap(px, py);
const opened = await until(() => Room.playing() === "pets", 6000) >= 0;
ok("clicking / tapping the pet opens the picker too", opened);
if (opened) { await press("Escape"); await until(() => !Room.playing(), 6000); }
await ev(() => __mrPlay.pets.set({ species: "cat", age: "adult", color: "grey", pattern: "none", coat: "short", name: "Osiris" }));
await until(() => __mrPlay.pets.state().model === "cat_adult", 10000); await wait(600);

/* ---- hidden while a drawer is open */
await ev(() => { const a = document.querySelector('.nav a[href="#experience"], .nav [data-drawer], .nav a'); if (a) a.click(); }); await wait(1200);
const drawer = await ev(() => document.documentElement.classList.contains("drawer-open"));
if (drawer) {
  ok("the tag hides while a drawer is open", !(await ev(() => document.querySelector(".pettag").classList.contains("is-on"))));
  await press("Escape", 900);
}

/* ---- walking: nothing new blocks the way; reduced motion */
const occ = await ev(() => { const c = __room.uses.pet.center; return __room.OCC.filter(o => c.x > o[0] - .05 && c.x < o[3] + .05 && c.z > o[2] - .05 && c.z < o[5] + .05 && (o[3] - o[0] < .8 || o[5] - o[2] < .8)).length; });
ok("the pet adds no wall: only the bed's own box is under it (no pet-sized box)", occ === 0, occ);
if (calmM) {
  await atBed(8000);
  st = await S(); ok("reduced motion: only the breathing (no ear, tail or other idle clips)", st.anims.every(a => a === "breathe" || a === "lift" || a === "eyes"), st.anims);
}

/* ---- frame time: the pet against the record player spinning */
if (frames) {
  await atBed(3000);
  const pet = await ev(() => Room.bench(4));
  await ev(() => { __room.scene.traverse(o => { if (o.userData && o.userData.petGroup) o.visible = false; }); });
  await ev(() => Room.explore(true)); await wait(1300);
  await ev(P => __room.place(...P), [5.6, 1.25, .67, -.72]); await wait(1800);
  await ev(() => __room.use("records"));
  await until(() => window.__mrPlay && __mrPlay.records && __mrPlay.records.debug && __mrPlay.records.debug.state(), 20000); await wait(1500);
  await ev(() => { const s = __mrPlay.records.debug.state(); if (s.screen === "how") document.querySelector('.recui [data-a="go"]').click(); });
  await wait(500); await ev(() => __mrPlay.records.debug.choose(1));
  await until(() => { const s = __mrPlay.records.debug.state(); return s.w > 0 && s.state === "play"; }, 10000); await wait(2500);
  const rec = await ev(() => Room.bench(4));
  console.log("frames  pet: " + JSON.stringify(pet) + "\nframes  records spinning: " + JSON.stringify(rec));
  ok("frame time with the pet is no worse than with the record player spinning (avg, 10% slack)", pet.avgMs <= rec.avgMs * 1.1, { pet: pet.avgMs, records: rec.avgMs });
}

ok("no console errors", errs.length === 0, errs.slice(0, 5));
const f = summary(tag); await b.close(); process.exit(f ? 1 : 0);
