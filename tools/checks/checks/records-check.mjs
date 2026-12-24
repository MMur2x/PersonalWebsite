// The record player (records round) in a real browser, the way a visitor uses it: mouse, touch or keys only.
//   node checks/records-check.mjs <url> [shotsDir] [--phone|--small|--land] [--calm] [--keys] [--smoke | --only=a,b]
// --phone 390x844, --small 360x740, --land 844x390 (touch); --calm: reduced motion; --keys: keyboard only after walking up.
// --only=play,tonearm runs just those sections (each one first gets the record player into the state it starts from);
// --smoke runs load, walk, open, play, pause and putback (about a minute): quick feedback while working; run it all before a push.
// sections: load walk open play pause speed progress tonearm nextprev end putback hidden guitar reopen bonus controls sizes
// Checks: nothing loads or plays before you interact; the chip (and the object) opens it; How to use -> crate -> a record; the
// needle-drop sequence and how soon the music starts; pause / play, next / previous, 33 / 45, the progress bar, dragging the
// tonearm, the end of a record (Play all / One record); keys only while open (the walking keys never move you); Esc one level
// back; keep playing + the Now playing pill (pause, play, reopen, stop); Keep playing off; a guitar song pauses the record and it
// carries on after; the bonus record; a hidden tab keeps playing; the "?" card and the first-walk tip; no console errors.
import fs from "node:fs";
import { launch, device, catchErrors, openRoom, checks, driver, wait, sections } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args[0], shots = args[1] && !args[1].startsWith("--") ? args[1] : null;
const phone = args.includes("--phone"), small = args.includes("--small"), land = args.includes("--land"), calmM = args.includes("--calm"), keysOnly = args.includes("--keys");
const touch = phone || small || land, tag = (phone ? "phone" : small ? "small" : land ? "land" : "desk") + (calmM ? "-calm" : "") + (keysOnly ? "-keys" : "");
if (!url) { console.error("usage: node checks/records-check.mjs <url> [shotsDir] [--phone|--small|--land] [--calm] [--keys] [--smoke | --only=a,b]"); process.exit(1); }
const want = sections(args, ["load", "walk", "open", "play", "pause", "speed", "progress", "tonearm", "nextprev", "end", "putback", "hidden", "guitar", "reopen", "bonus", "controls", "sizes"],
  ["load", "walk", "open", "play", "pause", "putback"]);
if (!want.all) console.log("sections: " + want.list.join(", "));
if (shots) fs.mkdirSync(shots, { recursive: true });
const b = await launch({ window: "1536,920", at00: true, gpu: true, awake: true, defaultViewport: null, protocolTimeout: 600000 });
const p = (await b.pages())[0]; await p.bringToFront();
const vp = await device(p, phone ? "phone" : small ? "small" : land ? "land" : "desk", { ua: "android", reduce: calmM });
const errs = catchErrors(p, { failed: /\.mp3/ });   // a record that is switched mid-download cancels its request: expected
await openRoom(p, url);
const { ok, summary } = checks();
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + n + "-" + tag + ".png" }); };
const { ev, tap, click, press, until } = driver(p, { touch });
const D = () => ev(() => window.__mrPlay && __mrPlay.records && __mrPlay.records.debug.state());
const POSE = [5.6, 1.25, .67, -.72], toPose = async ms => { await ev(P => __room.place(...P), POSE); await wait(ms); };
let st;
/* ---- the state a section starts from, when the sections before it did not run (in a full run each of these does nothing) */
const closeAll = async () => { for (let i = 0; i < 4 && await ev(() => !!Room.playing()); i++) { await press("Escape"); await wait(500); } await until(() => !Room.playing(), 4000); };
const openIt = async () => {
  if (await ev(() => Room.playing() === "records")) return;
  await closeAll(); await toPose(500); await ev(() => __room.use("records"));
  await p.waitForFunction(() => Room.playing() === "records" && document.querySelector(".recui"), { timeout: 20000 }); await wait(calmM ? 600 : 1800);
};
const toCrate = async () => { await openIt(); const s = await D(); if (s.screen === "how") { await click('.recui [data-a="go"]'); await wait(400); } else if (s.screen === "player") { await click('.recui [data-a="crate"]'); await wait(300); } };
const playing = async () => {   // the player open, a record playing
  const s = await D(); if (s && s.active && s.screen === "player" && s.state === "play" && !s.paused) return;
  await openIt(); const s2 = await D();
  if (s2.screen !== "player") { await toCrate(); await click('.recui [data-rec="1"]'); }
  else if (s2.state !== "play" && s2.state !== "cue") await click('.recui [data-a="toggle"]');   // just after Play it already says play while the music starts: wait
  await until(() => { const s = __mrPlay.records.debug.state(); return s.state === "play" && !s.paused; }, 8000); await wait(400);
};
const playingClosed = async () => {   // put back, the record still playing (the pill showing)
  const s = await D(); if (s && !s.active && s.state === "play" && !s.paused) return;
  await playing(); await ev(() => { __mrPlay.records.debug.settings.keep = true; });
  await press("Escape"); await press("Escape"); await wait(calmM ? 400 : 1600);
};
const found0 = await ev(() => document.getElementById("foundN").textContent);

/* ---- page load: nothing of the record player yet */
if (want("load")) {
ok("page load: no records code, no audio, no AudioContext", await ev(() => !performance.getEntriesByType("resource").some(e => /play-records|\.mp3/.test(e.name)) && !__room.sound().made));
ok("the record player and its crate are one usable thing", await ev(() => !!__room.uses.records && __room.uses.records.meshes.length >= 6), await ev(() => __room.uses.records && __room.uses.records.meshes.length));
}

/* ---- walk up to it */
await ev(() => Room.explore(true)); await wait(1300);
if (want("walk")) ok("I5: the first walk shows the things-to-play-with note", await ev(() => !document.getElementById("walkTip").hidden && getComputedStyle(document.getElementById("walkTip")).display !== "none"));
if (want("walk")) await shot("tip");
await toPose(1800);
const chip = await ev(() => { const c = [...document.querySelectorAll(".playchip")].find(c => /record player/.test(c.getAttribute("aria-label"))); if (!c) return null; const s = c.firstChild.getBoundingClientRect(); return { on: c.classList.contains("is-on"), w: s.width, h: s.height, x: s.left + s.width / 2, y: s.top + s.height / 2, text: c.textContent }; });
if (want("walk")) {
ok("chip: '" + (touch ? "Tap" : "Click") + " to play' over the record player, at least 44 px tall", chip && chip.on && chip.h >= 44 && new RegExp((touch ? "Tap" : "Click") + " to play").test(chip.text), chip);
const overlap = await ev(() => { const on = [...document.querySelectorAll(".playchip.is-on > span")].map(s => s.getBoundingClientRect()); for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = on[i], c = on[j]; if (a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom) return true; } return false; });
ok("no two chips overlap", !overlap);
await shot("chip");
if (!touch && !keysOnly) {
  const sp = await ev(() => { const v = __room.uses.records.center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
  await p.mouse.move(sp[0] + 2, sp[1] + 18); await p.mouse.move(sp[0], sp[1] + 20); await wait(400);
  ok("hover: the soft grey glow and the hand cursor", (await ev(() => __room.hover())) === "records" && await ev(() => document.documentElement.classList.contains("room-hover")), await ev(() => __room.hover()));
  // a drag still turns the view, and does not open it
  const yaw0 = (await ev(() => __room.walker())).yaw; await p.mouse.down(); await p.mouse.move(sp[0] + 90, sp[1] + 20, { steps: 6 }); await p.mouse.up(); await wait(500);
  ok("a drag over it turns the view and opens nothing", !(await ev(() => Room.playing())) && Math.abs((await ev(() => __room.walker())).yaw - yaw0) > .02);
  await toPose(1500);
}
}

/* ---- open: the chip (keyboard: Tab to it and Enter) */
if (want("open")) {
if (keysOnly) {
  let n = 0; while (n++ < 40 && !(await ev(() => document.activeElement && /record player/.test(document.activeElement.getAttribute("aria-label") || "")))) await press("Tab");
  ok("keyboard: Tab reaches the record player's chip", await ev(() => /record player/.test(document.activeElement.getAttribute("aria-label") || "")));
  await press("Enter");
} else if (touch) {
  // tapping the object itself (near its middle) opens it too
  const sp = await ev(() => { const v = __room.uses.records.center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; });
  await p.touchscreen.tap(sp[0], sp[1] + 12);
} else await p.mouse.click(chip.x, chip.y);
await p.waitForFunction(() => window.__mrPlay && __mrPlay.records && __mrPlay.records.debug.state() && document.querySelector(".recui"), { timeout: 20000 });
await wait(calmM ? 600 : 1800);
ok("opens: the room dims, the camera looks down at the turntable", await ev(() => Room.playing() === "records" && document.documentElement.classList.contains("playing")));
ok("I5: the note goes once something is opened", await ev(() => document.getElementById("walkTip").hidden));
ok("How to use the record player (first time), focus on Play", (await D()).screen === "how" && await ev(() => document.activeElement && document.activeElement.getAttribute("data-a") === "go"));
const howText = await ev(() => document.querySelector('.recui [data-p="how"]').innerText);
ok("How to use covers the crate, Play, the tonearm and progress bar, 33/45, keep playing, keys / Put it back", /crate/.test(howText) && /Play/.test(howText) && /tonearm/.test(howText) && /progress bar/.test(howText) && /33 \/ 45/.test(howText) && /keeps playing/.test(howText) && (touch ? /Put it back/ : /Space/).test(howText));
await shot("howto");
// the walking keys do nothing while it is open
const pos0 = (await ev(() => __room.walker())).pos;
if (!touch) { await p.keyboard.down("w"); await wait(400); await p.keyboard.up("w"); await wait(200); }
const pos1 = (await ev(() => __room.walker())).pos;
ok("walking keys do nothing while it is open", Math.hypot(pos1[0] - pos0[0], pos1[2] - pos0[2]) < 1e-4, { pos0, pos1 });
if (keysOnly) await press("Enter"); else await click('.recui [data-a="go"]');
await wait(500);
const crate = await ev(() => ({ s: __mrPlay.records.debug.state().screen, n: document.querySelectorAll(".recui [data-rec]").length, locked: document.querySelectorAll(".recui [data-locked]").length, lockedText: (document.querySelector(".recui [data-locked]") || {}).textContent, cols: getComputedStyle(document.querySelector(".recui__crate")).gridTemplateColumns.split(" ").length, focus: document.activeElement && document.activeElement.getAttribute("data-rec") }));
ok("the crate: six sleeves and the bonus one locked ('Find everything in the room to unlock')", crate.s === "crate" && crate.n === 6 && crate.locked === 1 && /Find everything in the room to unlock/.test(crate.lockedText), crate);
if (phone || small) ok("the crate is a 2-column grid on a phone", crate.cols === 2, crate.cols);
await shot("crate");
}

/* ---- choose a record: the sequence, and how soon the music starts */
if (want("play")) {
await toCrate();
const tStart = Date.now();
if (keysOnly) { await press("ArrowRight"); await press("Tab"); await press("Enter"); }   // the second sleeve (Tab moves along the crate)
else await click('.recui [data-rec="1"]');
const tAudio = await until(() => { const s = __mrPlay.records.debug.state(); return s.audio > .02 && !s.paused && s.needle; }, 8000);
const st1 = await D();
ok("choosing a record plays it (state play, the needle down, the platter turning)", tAudio >= 0 && st1.state === "play" && st1.needle && st1.w > 0, { id: st1.id, state: st1.state, w: st1.w });
ok("the music starts within about " + (calmM ? "half a second" : "1.5 s") + " of choosing (sleeve, drop, spin-up, arm, needle)", tAudio >= 0 && (Date.now() - tStart) - (Date.now() - tStart - tAudio) <= (calmM ? 700 : 1700), { ms: tAudio });
ok("Play switched the site sound on (the speaker shows it)", await ev(() => __room.sound().on && document.getElementById("soundBtn").getAttribute("aria-pressed") === "true"));
ok("the label shows the record's art", st1.art === st1.id, st1.art);
ok("aria-live: 'Now playing: …'", await until(() => /Now playing: /.test(document.querySelector(".recui [data-live]").textContent), 3000) >= 0, await ev(() => document.querySelector(".recui [data-live]").textContent));
ok("the arm sits on the groove at the start (lead-in)", Math.abs(st1.arm - (await ev(() => __mrPlay.records.debug.angles.out))) < .03, st1.arm);
await wait(1500); await shot("playing");
}

/* ---- pause and play */
if (want("pause")) {
await playing();
if (keysOnly) await press("Space"); else await click('.recui [data-a="toggle"]');
await wait(calmM ? 400 : 2600);
st = await D();
ok("Pause: the arm lifts, the platter slows to a stop, the music stops", st.state === "pause" && st.lift === 1 && st.w < .05 && st.paused, { state: st.state, lift: st.lift, w: st.w, paused: st.paused });
const tP = st.audio;
if (keysOnly) await press("Space"); else await click('.recui [data-a="toggle"]');
const tRes = await until(() => { const s = __mrPlay.records.debug.state(); return !s.paused && s.state === "play"; }, 4000);
st = await D();
ok("Play again: carries on where it paused, within about half a second", tRes >= 0 && tRes < 900 && Math.abs(st.audio - tP) < 1.2, { ms: tRes, from: tP, now: st.audio });
}

/* ---- 33 / 45 */
if (want("speed")) {
await playing();
if (keysOnly) await press("4"); else await click('.recui [data-speed="45"]');
await wait(300); st = await D();
ok("45: faster and higher (playbackRate 1.35, pitch not kept), the speed light moves", st.speed === 45 && Math.abs(st.rate - 1.35) < 1e-6 && await ev(() => __mrPlay.records && document.querySelector('.recui [data-speed="45"]').getAttribute("aria-checked") === "true"), { speed: st.speed, rate: st.rate });
if (keysOnly) await press("3"); else await click('.recui [data-speed="33"]');
await wait(200); st = await D(); ok("back to 33", st.speed === 33 && st.rate === 1);
}

/* ---- the progress bar (the keyboard way to seek) */
if (want("progress")) {
await playing();
await ev(() => document.querySelector(".recui [data-prog]").focus()); const tb = (await D()).audio;
await press("ArrowRight"); await wait(400); st = await D();
ok("→ on the progress bar: 10 s on", st.audio - tb > 8 && st.audio - tb < 12.5, { before: tb, after: st.audio });
await press("ArrowLeft"); await wait(400); st = await D(); ok("← 10 s back", Math.abs(st.audio - tb) < 2.5, st.audio);
}

/* ---- the tonearm by hand */
if (want("tonearm") && !keysOnly) {
  await playing();
  const a = await ev(() => __mrPlay.records.debug.armScreen()), ang = await ev(() => __mrPlay.records.debug.angles), dur = (await D()).dur;
  const mid = await ev(x => __mrPlay.records.debug.screenAtAngle(x), (ang.out + ang.in) / 2);
  const from = [a.pivot[0] + (a.needle[0] - a.pivot[0]) * .85, a.pivot[1] + (a.needle[1] - a.pivot[1]) * .85];
  if (touch) {
    const cdp = await p.target().createCDPSession(), T = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await T("touchStart", from[0], from[1]); for (let i = 1; i <= 8; i++) { await T("touchMove", from[0] + (mid[0] - from[0]) * i / 8, from[1] + (mid[1] - from[1]) * i / 8); await wait(30); }
    st = await D(); ok("finger on the tonearm: the music fades while it is held (arm lifted)", st.state === "seek" && st.lift > .5, { state: st.state, lift: st.lift });
    await shot("tonearm-seek"); await T("touchEnd", 0, 0);
  } else {
    await p.mouse.move(from[0], from[1]); await wait(100);
    ok("the hand cursor over the tonearm", await ev(() => document.querySelector(".recui").classList.contains("is-grab")));
    await p.mouse.down(); await p.mouse.move(mid[0], mid[1], { steps: 10 }); await wait(250);
    st = await D(); ok("dragging the tonearm: the arm lifts and follows, the music fades", st.state === "seek" && st.lift > .5, { state: st.state, lift: st.lift });
    await shot("tonearm-seek"); await p.mouse.up();
  }
  await wait(900); st = await D();
  ok("let go over the middle of the record: about half way through, playing again", st.state === "play" && Math.abs(st.audio / dur - .5) < .08, { frac: +(st.audio / dur).toFixed(3) });
}

/* ---- next / previous */
if (want("nextprev")) {
await playing();
const id0 = (await D()).id;
if (keysOnly) await press("n"); else await click('.recui [data-a="next"]');
await until(() => __mrPlay.records.debug.state().state === "play", 5000); st = await D();
ok("Next: the next record in the crate (swap), playing", st.id !== id0 && st.state === "play", st.id);
await wait(600);
if (keysOnly) await press("p"); else await click('.recui [data-a="prev"]');
await until(() => __mrPlay.records.debug.state().state === "play", 5000); st = await D();
ok("Previous (within 3 s): back to the record before", st.id === id0, st.id);
}

/* ---- the end of a record: Play all, then One record */
if (want("end")) {
await playing();
await ev(() => __mrPlay.records.debug.end()); const t2 = await until(() => { const s = __mrPlay.records.debug.state(); return s.state === "end"; }, 6000);
await wait(calmM ? 100 : 450); st = await D(); ok("the end of a record: the arm goes back to its rest, the platter slows", t2 >= 0 && Math.abs(st.armTo - (await ev(() => __mrPlay.records.debug.angles.rest))) < .02 && st.spin === 0, { armTo: st.armTo, spin: st.spin });
const t3 = await until(() => { const s = __mrPlay.records.debug.state(); return s.state === "play" && s.id !== "gymnopedie"; }, 8000); st = await D();
ok("Play all: the next record starts by itself", t3 >= 0, st.id);
await click('.recui [data-all="0"]'); await wait(200);
await ev(() => __mrPlay.records.debug.end()); await until(() => __mrPlay.records.debug.state().state === "end", 6000); await wait(2500); st = await D();
ok("One record: stops at the end", st.state === "end", st.state);
await click('.recui [data-all="1"]'); await click('.recui [data-a="toggle"]'); await until(() => __mrPlay.records.debug.state().state === "play", 5000);
}

/* ---- Esc: player -> crate -> put back; keep playing on (the default) */
if (want("putback")) {
await playing();
await press("Escape"); ok("Esc: the player -> the crate", (await D()).screen === "crate");
await press("Escape"); await wait(calmM ? 400 : 1600);
st = await D();
ok("Esc again: put back; the record keeps playing (Keep playing is on by default)", !st.active && st.state === "play" && !st.paused && !(await ev(() => Room.playing())), { active: st.active, state: st.state });
ok("focus back on the record player's chip", await ev(() => /record player/.test((document.activeElement && document.activeElement.getAttribute("aria-label")) || "")));
const pill = await ev(() => { const e = document.getElementById("nowPill"), r = e.getBoundingClientRect(), bs = [...e.querySelectorAll("button")].map(b => { const q = b.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; }); return { shown: !e.hidden && r.width > 0, title: document.getElementById("nowTitle").textContent, bs }; });
ok("the Now playing pill beside the speaker: the record's name, pause, stop", pill.shown && pill.title.length > 3, pill);
if (touch) ok("pill buttons are at least 44 px on a phone", pill.bs.every(([w, h]) => w >= 44 && h >= 44), pill.bs);
await shot("pill");
ok("found counter, time of day and sound unchanged after the game", (await ev(() => document.getElementById("foundN").textContent)) === found0 && await ev(() => __room.sound().on));
// walking works again
if (!touch) { const q0 = (await ev(() => __room.walker())).pos; await p.keyboard.down("s"); await wait(350); await p.keyboard.up("s"); await wait(300); ok("walking keys work again after it is put back", JSON.stringify((await ev(() => __room.walker())).pos) !== JSON.stringify(q0)); }
await click("#nowToggle"); await wait(500); st = await D();
ok("pill: pause", st.state === "pause" && st.paused && await ev(() => document.getElementById("nowPill").classList.contains("is-paused")));
await click("#nowToggle"); await until(() => { const s = __mrPlay.records.debug.state(); return s.state === "play" && !s.paused; }, 4000); st = await D();
ok("pill: play", st.state === "play" && !st.paused, { state: st.state, paused: st.paused, pill: await ev(() => document.getElementById("nowPill").className + " hidden=" + document.getElementById("nowPill").hidden) });
}

/* ---- a hidden tab keeps the music playing */
if (want("hidden")) {
await playingClosed();
const tH = (await D()).audio, other = await b.newPage(); await other.goto("about:blank"); await other.bringToFront(); await wait(3000);
const hid = await ev(() => document.hidden), tH2 = (await D()).audio; await p.bringToFront(); await other.close(); await wait(300);
ok("a hidden tab keeps the music playing", tH2 - tH > 2, { hidden: hid, advanced: +(tH2 - tH).toFixed(2) });
}

/* ---- a guitar song pauses the record; it carries on after */
if (want("guitar")) {
await playingClosed();
await toPose(600);
await ev(() => __room.use("guitar")); await p.waitForFunction(() => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.active(), { timeout: 20000 }); await wait(800);
await ev(() => __mrPlay.guitar.debug.start(0, "easy")); await wait(700); st = await D();
ok("a guitar song pauses the record", st.state === "pause" && st.paused, st.state);
await press("Escape"); await wait(600); if (await ev(() => Room.playing())) { await press("Escape"); await wait(600); }
await until(() => !Room.playing(), 4000); await wait(900); st = await D();
ok("the guitar put back: the record carries on", st.state === "play" && !st.paused, st.state);
}

/* ---- the pill reopens the player, then stop */
if (want("reopen")) {
await playingClosed();
await click("#nowOpen"); await p.waitForFunction(() => Room.playing() === "records", { timeout: 8000 }); await wait(calmM ? 300 : 1200);
ok("pill: the name opens the record player again, on the player", (await D()).screen === "player");
// Keep playing off: putting it back stops the record
await click('.recui [data-set="keep"]'); await wait(100); await click('.recui [data-a="quit"]'); await wait(calmM ? 500 : 1800); st = await D();
ok("Keep playing off: putting it back stops the record (arm home, platter slowing) and hides the pill", st.state === "end" && st.paused && await ev(() => document.getElementById("nowPill").hidden), st.state);
await ev(() => { __mrPlay.records.debug.settings.keep = true; });
await toPose(500);
await ev(() => __room.use("records")); await p.waitForFunction(() => Room.playing() === "records", { timeout: 8000 }); await wait(800);
await click('.recui [data-rec="0"]'); await until(() => __mrPlay.records.debug.state().state === "play", 6000);
await click('.recui [data-a="quit"]'); await wait(1000);
await click("#nowStop"); await wait(1500); st = await D();
ok("pill: stop (the music stops, the pill hides)", st.state === "end" && st.paused && await ev(() => document.getElementById("nowPill").hidden), st.state);
}

/* ---- the bonus record */
if (want("bonus")) {
await closeAll();
await ev(() => Room.unlock()); await toPose(500);
await ev(() => __room.use("records")); await p.waitForFunction(() => Room.playing() === "records", { timeout: 8000 }); await wait(800);
if ((await D()).screen === "player") { await click('.recui [data-a="crate"]'); await wait(300); }
ok("everything found: the bonus record is in the crate", await ev(() => document.querySelectorAll(".recui [data-rec]").length === 7 && !document.querySelector(".recui [data-locked]")));
await click('.recui [data-rec="6"]'); await until(() => __mrPlay.records.debug.state().state === "play", 6000);
ok("the bonus record plays", (await D()).id === "entertainer");
await ev(() => { __mrPlay.records.debug.settings.keep = false; }); await press("Escape"); await press("Escape"); await wait(1200);
}

/* ---- I1: the "?" card */
if (want("controls")) {
await closeAll();
if (!touch) {
  await press("?"); ok("I1: ? opens the controls card", await ev(() => document.getElementById("controls").open));
  await shot("controls");
  await press("Escape"); ok("I1: Esc closes it, and you are still walking", await ev(() => !document.getElementById("controls").open && Room.exploring()));
}
await click("#controlsBtn"); await wait(300); ok("I1: the ? in the walk bar opens it", await ev(() => document.getElementById("controls").open));
if (touch) await shot("controls");
await tap(6, Math.round(vp.height / 2)); await wait(300); ok("I1: a tap outside closes it", await ev(() => !document.getElementById("controls").open));
}

/* ---- sizes: the sheet never covers the turntable */
if (want("sizes")) {
await closeAll();
await toPose(400);
await ev(() => __room.use("records")); await p.waitForFunction(() => Room.playing() === "records", { timeout: 8000 }); await wait(calmM ? 600 : 1800);
const cover = await ev(() => { const pan = [...document.querySelectorAll(".recui__panel")].find(e => getComputedStyle(e).display !== "none").getBoundingClientRect(), u = __room.uses.records, pts = [];
  ["platter", "arm"].forEach(k => { const n = u.parts[k], v = new n.position.constructor(); n.getWorldPosition(v); v.project(__room.camera); pts.push([(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]); });
  const inside = pts.some(([x, y]) => x > pan.left && x < pan.right && y > pan.top && y < pan.bottom);
  const small = [...document.querySelectorAll(".recui button, .recui label, .recui input")].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).filter(r => r.height < 40 && r.width > 0).length;
  const fonts = [...document.querySelectorAll(".recui__panel:not([style*='none']) *")].filter(e => e.offsetParent && e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => parseFloat(getComputedStyle(e).fontSize));
  return { inside, pts, pan: [pan.left, pan.top, pan.right, pan.bottom].map(Math.round), small, minFont: Math.min(...fonts) }; });
ok("the panel does not cover the turntable (spindle and tonearm on screen, outside the panel)", !cover.inside && cover.pts.every(([x, y]) => x > 0 && y > 0 && x < vp.width && y < vp.height), cover);
if (touch) ok("phone: every control at least 40-44 px tall", cover.small === 0, cover.small);
if (phone || small) ok("phone: no text smaller than 14 px in the panel", cover.minFont >= 14, cover.minFont);
await shot("player-size");
await press("Escape"); await press("Escape"); await wait(800);
}

ok("no console errors", errs.length === 0, errs.slice(0, 6));
const fails = summary(tag + (want.all ? "" : ", " + want.list.join(" ")));
await b.close();
process.exit(fails ? 1 : 0);
