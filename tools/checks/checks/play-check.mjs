// Checks the things you can use in the room (play-v1) in a real browser, the way a visitor would: mouse clicks, keys.
//   node checks/play-check.mjs <url> [shotsDir] [--phone]
// Closet doors (click, Enter, E only turns, no popup, the inside shows, collision, never trapped, tour mode),
// the Rubik's cube (lift, How to play card, keys, Esc back to the desk with its state), the guitar (How to play, menu, a song played by the
// debug bot, pause/resume, Esc, audio silenced), walking controls restored, "0 of 19 found" unchanged, no console errors.
import { launch, device, catchErrors, openRoom, checks, driver, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args[0], shots = args[1] && !args[1].startsWith("--") ? args[1] : null, phone = args.includes("--phone");
if (!url) { console.error("usage: node checks/play-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
const b = await launch({ window: phone ? "430,900" : "1536,900", at00: true, gpu: true, autoplay: true, awake: true, defaultViewport: null, protocolTimeout: 600000 });
const p = (await b.pages())[0]; await p.bringToFront();
if (phone) await device(p, "phone", { dpr: 3 });
const errs = catchErrors(p, { failed: true });
await openRoom(p, url, { settle: 3000 });
const { ok, summary } = checks(), { click } = driver(p);
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + (phone ? "phone-" : "") + n + ".png" }); };
const ev = (f, ...a) => p.evaluate(f, ...a);
const found = () => ev(() => document.getElementById("foundN").textContent + " of " + document.getElementById("foundT").textContent);
const W = await ev(() => [innerWidth, innerHeight]), mid = [W[0] / 2, W[1] / 2];

ok("found counter starts at 0 of 19", (await found()) === "0 of 19", await found());
ok("all usable things found in room.glb (doors, pinboard, cube, guitar, record player; the pet comes from its own GLB)", (await ev(() => Object.keys(__room.uses).filter(k => k !== "pet").sort().join())) === "board,cube,doorL,doorR,guitar,records", await ev(() => Object.keys(__room.uses)));
ok("doors closed at load: inside hidden, front panel shown", await ev(() => { const s = __room.scene, i = s.getObjectByName("closet_interior"), f = s.getObjectByName("closet_front"); return i && !i.visible && f && f.visible && __room.uses.doorL.a === 0; }));

const lmCount = () => ev(() => performance.getEntriesByType("resource").filter(e => /closet_lm_/.test(e.name)).length);
ok("the closet's lightmaps are not part of the first download", (await lmCount()) === 0 && !(await ev(() => __room.lazy().asked)), await lmCount());

/* ---- walking to the closet */
await ev(() => { Room.explore(true); }); await wait(1500);
await ev(() => __room.place(5.05, 4.0, Math.PI / 2, -.05)); await wait(1400);
await p.mouse.move(mid[0] + 1, mid[1]); await p.mouse.move(mid[0], mid[1]); await wait(300);
const hov = await ev(() => __room.hover());
ok("pointing at the closet door highlights it, hand cursor", hov === "doorL" || hov === "doorR", { hov, cursor: await ev(() => document.documentElement.classList.contains("room-hover")) });
await shot("closet-hover");
// E only turns
const y0 = (await ev(() => __room.walker())).yaw;
await p.keyboard.down("e"); await wait(250); await p.keyboard.up("e"); await wait(400);
const y1 = (await ev(() => __room.walker())).yaw, openedByE = await ev(() => __room.uses.doorL.open || __room.uses.doorR.open);
ok("E turns, never opens anything", y1 > y0 + .05 && !openedByE, { turned: (y1 - y0).toFixed(2), openedByE });
await ev(() => __room.place(5.05, 4.0, Math.PI / 2, -.05)); await wait(1200);
// click opens
const which = await ev((x, y) => __room.pickAt(x, y), mid[0], mid[1]);
await p.mouse.click(mid[0], mid[1]); await wait(1200);
const st1 = await ev(k => ({ a: __room.uses[k].a * 180 / Math.PI, open: __room.uses[k].open, inside: __room.scene.getObjectByName("closet_interior").visible, front: __room.scene.getObjectByName("closet_front").visible, dialogs: document.querySelectorAll("dialog[open], .drawer:not([hidden]), .toast.is-on").length, url: location.hash }), which);
ok("click opens the door to 100-110 degrees", st1.open && st1.a > 99 && st1.a < 111, st1);
ok("no drawer, note, tooltip or popup when the closet opens", st1.dialogs === 0 && !st1.url, st1);
ok("the inside shows while a door is open", st1.inside && !st1.front, st1);
ok("its lightmaps loaded on the way (all four layers)", (await ev(() => __room.lazy().done)) && (await lmCount()) === 4, await lmCount());
await shot("closet-open");
// the other door with Enter
const other = which === "doorL" ? "doorR" : "doorL";
await ev(o => __room.place(5.05, o === "doorL" ? 4.06 : 4.64, Math.PI / 2, -.05), other); await wait(1300);
const picked2 = await ev((x, y) => __room.pickAt(x, y), mid[0], mid[1]);
await p.mouse.move(mid[0] + 2, mid[1] + 1); await wait(250);
await ev(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Enter"); await wait(1200);
ok("Enter opens what you point at (each door on its own)", picked2 === other && await ev(k => __room.uses[k].open, other), { picked2 });
await ev(() => __room.place(4.6, 4.35, Math.PI / 2, -.1)); await wait(1500); await shot("closet-both-open");
// collision: walking into an open door
const col = await ev(() => { const d = __room.uses.doorL, a = d.a, tipx = d.hinge[0] + Math.sin(d.a0 + d.sign * a) * d.len, tipz = d.hinge[1] + Math.cos(d.a0 + d.sign * a) * d.len, mx = (d.hinge[0] + tipx) / 2, mz = (d.hinge[1] + tipz) / 2, q = __room.collide(mx, mz); return { deg: a * 180 / Math.PI, degR: __room.uses.doorR.a * 180 / Math.PI, mid: [mx, mz], pushed: Math.hypot(q[0] - mx, q[2] - mz) }; });
ok("an open door blocks the visitor", col.pushed > .15, col);
// close both by clicking
for (const k of ["doorL", "doorR"]) await ev(k => __room.use(k), k);
await wait(1300);
ok("clicking again closes; inside hidden again when both are shut", await ev(() => !__room.uses.doorL.open && !__room.uses.doorR.open && __room.uses.doorL.a < .001 && !__room.scene.getObjectByName("closet_interior").visible && __room.scene.getObjectByName("closet_front").visible));
// never trapped: stand right in the swing of the left door, then open it
const trap = await ev(() => { const d = __room.uses.doorL, b = d.a0 + d.sign * 1.2, x = d.hinge[0] + Math.sin(b) * .35, z = d.hinge[1] + Math.cos(b) * .35; __room.place(x, z, Math.PI / 2, 0); return [x, z]; });
await wait(400);
await ev(() => __room.use("doorL")); await wait(1200);
const tr = await ev(() => { const d = __room.uses.doorL, w = __room.walker(), tip = [d.hinge[0] + Math.sin(d.a0 + d.sign * d.a) * d.len, d.hinge[1] + Math.cos(d.a0 + d.sign * d.a) * d.len]; const vx = tip[0] - d.hinge[0], vz = tip[1] - d.hinge[1], t = Math.max(0, Math.min(1, ((w.pos[0] - d.hinge[0]) * vx + (w.pos[2] - d.hinge[1]) * vz) / (vx * vx + vz * vz))); return { deg: d.a * 180 / Math.PI, dist: Math.hypot(w.pos[0] - d.hinge[0] - vx * t, w.pos[2] - d.hinge[1] - vz * t) }; });
ok("standing in the door's way: it stops short (or stays shut), never through you", tr.deg < 100 && tr.dist > .2, tr);
await ev(() => { if (__room.uses.doorL.open) __room.use("doorL"); }); await wait(900);
// tour mode: the doors still work (past the landing page: at the very top nothing in the room reacts)
await ev(() => { Room.explore(false); }); await wait(1500);
ok("on the landing page (top of the tour) the doors do not open", await ev(() => Room.landing() && !__room.use("doorR") && !__room.uses.doorR.open));
await ev(() => Room.goTo(1)); await wait(2500);
ok("doors work from the tour too", await ev(() => { const r = __room.use("doorR"); return r; }));
await wait(1000); await ev(() => __room.use("doorR")); await wait(900);
ok("the cube and the guitar do not start from the tour", !(await ev(() => __room.use("cube"))) && !(await ev(() => __room.use("guitar"))));

/* ---- the Rubik's cube */
const cubeIdle = (ms = 15000) => p.waitForFunction(() => window.__mrPlay && __mrPlay.cube && !__mrPlay.cube.debug().busy, { timeout: ms, polling: 100 }).then(() => wait(150));   // every queued turn done (~0.5 s a turn)
await ev(() => Room.explore(true)); await wait(1500);
await ev(() => __room.place(1.03, 1.45, 0, -.62)); await wait(1500);
const cubeAt = await ev(() => { const v = __room.uses.cube.center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
await p.mouse.move(cubeAt[0] + 1, cubeAt[1]); await p.mouse.move(cubeAt[0], cubeAt[1]); await wait(300);
ok("pointing at the cube highlights it", (await ev(() => __room.hover())) === "cube");
ok("'Click to play' chip shows near the cube", await ev(() => [...document.querySelectorAll(".playchip.is-on")].some(c => /play/i.test(c.textContent))));
await shot("cube-hover");
const before = await ev(() => __room.walker());
await p.keyboard.down("w");   // a key still held when the game opens must not walk you anywhere
await p.mouse.click(cubeAt[0], cubeAt[1]); await wait(2000);
await p.keyboard.up("w");
const cs = await ev(() => window.__mrPlay && __mrPlay.cube && __mrPlay.cube.debug());
ok("click lifts the cube into view, room dims, HUD shows", cs && cs.active && cs.pose > .99 && await ev(() => !!document.querySelector(".cubeui") && document.documentElement.classList.contains("playing")), cs && { pose: cs.pose });
ok("lazy: play-cube.js loaded only now", await ev(() => [...document.scripts].some(s => /play-cube\.js/.test(s.src)) && ![...document.scripts].some(s => /play-guitar\.js/.test(s.src))));
await shot("cube-play");
// the first time, a How to play card covers the cube: Play (Enter) puts it away
if (await ev(() => { const c = document.querySelector(".cubeui [data-intro]"); return !!c && !c.hidden; })) { await click('.cubeui [data-intro] [data-act="play"]', { dom: true }); await wait(500); }
for (const k of ["r", "u", "R", "U"]) { if (k === k.toUpperCase()) { await p.keyboard.down("Shift"); await p.keyboard.press(k.toLowerCase()); await p.keyboard.up("Shift"); } else await p.keyboard.press(k); }
await cubeIdle();
const c2 = await ev(() => __mrPlay.cube.debug());
ok("U/R keys turn the cube; R U R' U' counted", c2.moves === 4, { moves: c2.moves });
// mouse: drag across a face turns that slice (one move); dragging beside the cube turns the whole cube (not a move)
const lc = await ev(() => { const g = __room.scene.getObjectByName("live_rubik"), v = g.position.clone().project(__room.camera), r = g.position.clone().add(new g.position.constructor(0, .0285, 0)).project(__room.camera); return { x: (v.x * .5 + .5) * innerWidth, y: (1 - (v.y * .5 + .5)) * innerHeight, r: Math.abs((r.y - v.y) * .5 * innerHeight) }; });
await p.mouse.move(lc.x - lc.r * .3, lc.y + lc.r * .5); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(lc.x - lc.r * .3 + i * 14, lc.y + lc.r * .5); await p.mouse.up(); await cubeIdle();
const c2b = await ev(() => __mrPlay.cube.debug());
ok("dragging a face turns a slice and snaps (one move)", c2b.moves === 5 && !c2b.busy, { moves: c2b.moves, r: Math.round(lc.r) });
await p.mouse.move(lc.x + lc.r * 3.2, lc.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(lc.x + lc.r * 3.2 + i * 16, lc.y); await p.mouse.up(); await cubeIdle();
const c2c = await ev(() => __mrPlay.cube.debug());
ok("dragging beside the cube turns the whole cube (not counted)", c2c.moves === 5 && !c2c.busy, { moves: c2c.moves });
await shot("cube-drag");
// Turn speed: Slow (0.85 s a quarter turn) by default, Fast 0.4 s, remembered; one turn timed at each
const turnMs = async () => { const t0 = await ev(() => performance.now()); await p.keyboard.press("r"); await p.waitForFunction(() => __mrPlay.cube.debug().busy, { timeout: 2000, polling: 16 }).catch(() => {}); await p.waitForFunction(() => !__mrPlay.cube.debug().busy, { timeout: 5000, polling: 16 }); return Math.round((await ev(() => performance.now())) - t0); };
const sp0 = await ev(() => ({ d: __mrPlay.cube.debug(), pressed: [...document.querySelectorAll(".cubeui [data-speed]")].map(b => b.getAttribute("data-speed") + ":" + b.getAttribute("aria-pressed")), sizes: [...document.querySelectorAll(".cubeui [data-speed]")].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }), label: document.querySelector(".cubeui__speed").getAttribute("aria-labelledby") }));
ok("Turn speed: three buttons, Slow pressed by default, 44 px targets, labelled", sp0.d.speed === "slow" && sp0.d.single === .85 && sp0.pressed.join() === "slow:true,normal:false,fast:false" && sp0.sizes.every(s => s[0] >= 44 && s[1] >= 44) && !!sp0.label, { speed: sp0.d.speed, single: sp0.d.single, pressed: sp0.pressed, sizes: sp0.sizes, label: sp0.label });
const slowMs = await turnMs(); await wait(200);
await click('.cubeui [data-speed="fast"]', { dom: true }); await wait(150);
const fastMs = await turnMs(); await wait(200);
const sp1 = await ev(() => ({ d: __mrPlay.cube.debug(), stored: (() => { try { return localStorage.getItem("mr-cube-speed"); } catch (e) { return "?"; } })(), pressed: document.querySelector('.cubeui [data-speed="fast"]').getAttribute("aria-pressed") }));
ok("one quarter turn: ~850 ms at Slow, ~400 ms at Fast (the choice is remembered)", slowMs > 760 && slowMs < 1250 && fastMs > 330 && fastMs < 800 && sp1.d.speed === "fast" && sp1.stored === "fast" && sp1.pressed === "true", { slowMs, fastMs, ...sp1, d: undefined, single: sp1.d.single });
await click('.cubeui [data-speed="slow"]', { dom: true }); await wait(150);
ok("both test turns counted (moves 7), the cube still valid", await ev(() => { const d = __mrPlay.cube.debug(); return d.moves === 7 && new Set(d.state.map(c => c.p.join())).size === 26 && d.speed === "slow"; }));
await shot("cube-speed");
// rapid keys
for (let i = 0; i < 30; i++) await p.keyboard.press("rufldb"[i % 6]);
await cubeIdle(30000);
const c3 = await ev(() => { const d = __mrPlay.cube.debug(); const pos = new Set(d.state.map(c => c.p.join())); return { n: pos.size, busy: d.busy, moves: d.moves }; });
ok("rapid key presses: the cube stays a valid cube", c3.n === 26 && !c3.busy && c3.moves === 37, c3);
const walkDuring = await ev(() => __room.walker());
ok("walking is off while playing (W held, keys pressed)", Math.hypot(walkDuring.pos[0] - before.pos[0], walkDuring.pos[2] - before.pos[2]) < .02 && Math.abs(walkDuring.yaw - before.yaw) < .01, { moved: Math.hypot(walkDuring.pos[0] - before.pos[0], walkDuring.pos[2] - before.pos[2]) });
// scramble then reset/solved
await click('.cubeui [data-act="reset"]', { dom: true }); await wait(500);
ok("Reset gives a solved cube", (await ev(() => __mrPlay.cube.debug())).solved);
await click('.cubeui [data-act="scramble"]', { dom: true }); await wait(3000);
const sc = await ev(() => __mrPlay.cube.debug());
ok("Scramble mixes it up; timer waits for the first move", !sc.solved && !sc.running && sc.moves === 0, sc && { solved: sc.solved, running: sc.running });
await p.keyboard.press("Escape"); await wait(2200);
const ce = await ev(() => ({ d: __mrPlay.cube.debug(), playing: Room.playing(), keys: __room.walker().keys, ui: !!document.querySelector(".cubeui"), cls: document.documentElement.className }));
ok("Esc puts the cube back on the desk, walking returns, no stuck keys", !ce.d.active && ce.d.pose < .01 && !ce.playing && ce.keys.length === 0 && !ce.ui && !/playing/.test(ce.cls), ce);
await p.keyboard.down("w"); await wait(500); await p.keyboard.up("w"); await wait(300);
const wk = await ev(() => __room.walker());
ok("walking works again after the cube", Math.hypot(wk.pos[0] - before.pos[0], wk.pos[2] - before.pos[2]) > .1);
await shot("cube-back");

/* ---- the guitar */
await ev(() => { const c = __room.uses.guitar.center; let best = null;   // a free spot about 1.2 m from the guitar, looking at it
  for (const r of [1.3, 1.1, .9, .75]) { for (let a = 0; a < 6.28; a += .1) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, q = __room.collide(x, z); if (Math.hypot(q[0] - x, q[2] - z) < 1e-6 && (!best || x < best[0])) best = [x, z]; } if (best) break; }
  const dx = c.x - best[0], dz = c.z - best[1], d = Math.hypot(dx, dz); __room.place(best[0], best[1], Math.atan2(dx, -dz), -Math.atan2(1.6 - c.y, d)); });
await wait(1600);
const gAt = await ev(() => { const v = __room.uses.guitar.center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
await p.mouse.move(gAt[0] + 1, gAt[1]); await p.mouse.move(gAt[0], gAt[1]); await wait(300);
ok("pointing at the guitar highlights it", (await ev(() => __room.hover())) === "guitar", gAt);
await shot("guitar-hover");
const gb = await ev(() => __room.walker());
await p.mouse.click(gAt[0], gAt[1]); await wait(2500);
ok("click opens How to play over the dimmed room", (await ev(() => document.querySelector(".gtrui") && document.querySelector(".gtrui").getAttribute("data-s"))) === "how");
await click('.gtrui [data-a="play"]', { dom: true }); await wait(600);
ok("Play: the menu, six songs listed", (await ev(() => document.querySelector(".gtrui").getAttribute("data-s"))) === "menu" && (await ev(() => document.querySelectorAll(".gtrui [data-song]").length)) === 6);
await shot("guitar-select");
await ev(() => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(0, "normal"); }); await wait(9000);
await shot("guitar-play");
const g1 = await ev(() => __mrPlay.guitar.debug.state());
await p.keyboard.press("p"); await wait(2500);
const gp = await ev(() => __mrPlay.guitar.debug.state());
ok("P pauses: clock stands still, all sound stops", gp.paused && gp.live === 0 && Math.abs(gp.t - gp.pos) < 1e-9, { t: gp.t, live: gp.live });
await click('.gtrui [data-a="resume"]', { dom: true }); await wait(4000);
const g2 = await ev(() => __mrPlay.guitar.debug.state());
ok("Resume carries on from 1.5 s before the pause, no drift", !g2.paused && g2.t > gp.pos - 1.5 + 3.4 && g2.t < gp.pos - 1.5 + 4.6, { pausedAt: gp.pos.toFixed(2), now: g2.t.toFixed(2) });
ok("bot plays in sync: no misses, every hit within 20 ms", g2.M === 0 && g2.hits.length > 10 && g2.hits.every(h => Math.abs(h) <= .02) && g2.late === 0, { P: g2.P, G: g2.G, M: g2.M, late: g2.late, worst: Math.max(...g2.hits.map(Math.abs)).toFixed(3) });
// hidden tab pauses
await ev(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
await wait(300);
ok("hiding the tab pauses the song", (await ev(() => __mrPlay.guitar.debug.state())).paused);
await ev(() => { delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); });
console.log("   walker before/after the song:", JSON.stringify(gb.pos), JSON.stringify((await ev(() => __room.walker())).pos));
await p.keyboard.press("Escape"); await wait(2500);
const ge = await ev(() => ({ live: __mrPlay.guitar.debug.live(), active: __mrPlay.guitar.debug.active(), playing: Room.playing(), keys: __room.walker().keys, ui: !!document.querySelector(".gtrui"), w: __room.walker() }));
ok("Esc quits: guitar back on its stand, all audio stopped, walking back", !ge.active && ge.live === 0 && !ge.playing && !ge.ui && ge.keys.length === 0 && Math.hypot(ge.w.pos[0] - gb.pos[0], ge.w.pos[2] - gb.pos[2]) < .02, ge);
const gn = await ev(() => { const u = __room.uses.guitar; return u.node.position.distanceTo(u.rest.p); });
ok("the guitar is back exactly where it was", gn < 1e-6, gn);
await shot("guitar-back");

ok("found counter still 0 of 19", (await found()) === "0 of 19", await found());
await ev(() => Room.explore(false)); await wait(800);
const bad = errs.filter(e => !/favicon|DevTools/.test(e));
ok("no console errors or warnings", bad.length === 0, bad.slice(0, 6));
const fail = summary(phone ? "phone" : "desk");
await b.close();
process.exit(fail ? 1 : 0);
