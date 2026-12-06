// I4: every toy leaves the room as it found it. Opens and closes the cube, the guitar (a song started) and the record player
// (a record playing, Keep playing off) again and again, the way a visitor does (Esc), then compares with how it was:
//   event listeners, DOM nodes and JS heap (after a garbage collection), frame time standing still, the walker's place and
//   view, the dimming, the chips, the found counter, the speaker, the time of day still moving, the walking keys.
//   node bench/exit-check.mjs <url> [cycles=6] [--phone]
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), url = args[0], cycles = +(args.find(a => /^\d+$/.test(a)) || 6), phone = args.includes("--phone");
if (!url) { console.error("usage: node bench/exit-check.mjs <url> [cycles] [--phone]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 600000,
  args: ["--window-size=1536,920", "--window-position=0,0", "--ignore-gpu-blocklist", "--js-flags=--expose-gc", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const p = (await b.pages())[0]; await p.bringToFront();
if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
else await p.setViewport({ width: 1440, height: 900 });
const errs = []; p.on("pageerror", e => errs.push("pageerror: " + e.message)); p.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.type() + ": " + m.text()); });
p.on("requestfailed", r => { if (!/\.mp3/.test(r.url())) errs.push("requestfailed: " + r.url()); });
const cdp = await p.target().createCDPSession(); await cdp.send("Performance.enable");
await p.goto(url + (url.includes("?") ? "&" : "?") + "debug", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 });
await wait(2500);
const ev = (f, ...a) => p.evaluate(f, ...a);
const R = [], ok = (name, pass, info = "") => { R.push(!!pass); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + JSON.stringify(info) : "")); };
const POSE = [5.6, 1.25, .67, -.72];
const metrics = async () => {
  await cdp.send("HeapProfiler.collectGarbage"); await wait(300); await cdp.send("HeapProfiler.collectGarbage");
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(x => [x.name, x.value]));
  return { listeners: m.JSEventListeners, nodes: m.Nodes, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2) };
};
const look = () => ev(() => { const w = __room.walker(); return { pos: w.pos.map(v => +v.toFixed(4)), yaw: +w.yaw.toFixed(4), pitch: +(w.pitch || 0).toFixed(4), dim: document.documentElement.classList.contains("playing"), playing: Room.playing(), found: document.getElementById("foundN").textContent, sound: __room.sound().on, hour: __room.hour(), chips: document.querySelectorAll(".playchip.is-on").length, hud: !document.getElementById("hud").hidden }; });
const bench = async () => { await ev(p => __room.place(...p), POSE); await wait(1500); return ev(() => Room.bench(4)); };
const escOut = async () => { for (let i = 0; i < 8 && await ev(() => !!Room.playing()); i++) { await p.keyboard.press("Escape"); await wait(500); } await p.waitForFunction(() => !Room.playing(), { timeout: 8000 }); await wait(1500); };

async function cycle(k) {
  await ev(p => __room.place(...p), POSE); await wait(500);
  const before = await look();
  await ev(k => __room.use(k), k);
  await p.waitForFunction(k => Room.playing() === k && window.__mrPlay && __mrPlay[k], { timeout: 20000 }, k); await wait(1200);
  if (k === "guitar") { await ev(() => __mrPlay.guitar.debug.start(0, "easy")); await wait(1500); }
  if (k === "records") {
    await ev(() => { __mrPlay.records.debug.settings.keep = false; });
    if (await ev(() => __mrPlay.records.debug.state().screen === "how")) { await ev(() => document.querySelector('.recui [data-a="go"]').click()); await wait(300); }
    if (await ev(() => __mrPlay.records.debug.state().screen === "player")) { await p.keyboard.press("Escape"); await wait(300); }
    await ev(() => document.querySelector('.recui [data-rec="0"]').click());
    await p.waitForFunction(() => __mrPlay.records.debug.state().state === "play", { timeout: 8000 }); await wait(800);
  }
  if (k === "cube") { const go = await ev(() => { const b = document.querySelector('.cubeui [data-act="play"]'); if (b && b.offsetParent) { b.click(); return true; } return false; }); await wait(300); await p.keyboard.press("r"); await wait(700); }
  await escOut();
  const after = await look();
  return { before, after };
}

await ev(() => Room.explore(true)); await wait(1500);
const f0 = await bench();
// one warm-up round: each toy's code loads and builds its parts once (kept for the visit by design)
for (const k of ["cube", "guitar", "records"]) await cycle(k);
await ev(p => __room.place(...p), POSE); await wait(1500);
const m0 = await metrics();
const bad = [];
for (let i = 0; i < cycles; i++) for (const k of ["cube", "guitar", "records"]) {
  const { before: a, after: z } = await cycle(k);
  const same = JSON.stringify(a.pos) === JSON.stringify(z.pos) && Math.abs(a.yaw - z.yaw) < 1e-3 && Math.abs(a.pitch - z.pitch) < 1e-3 && !z.dim && !z.playing && a.found === z.found && a.sound === z.sound && z.chips > 0 && z.hud;
  if (!same) bad.push({ k, i, a, z });
}
ok(`${cycles} rounds of cube, guitar and records: the walker's place and view, the dimming, chips, found counter, speaker and walk bar all back each time`, bad.length === 0, bad.slice(0, 2));
await ev(p => __room.place(...p), POSE); await wait(1500);
const m1 = await metrics();
ok("event listeners: none left behind", m1.listeners - m0.listeners <= 0, { before: m0.listeners, after: m1.listeners });
ok("DOM nodes: none left behind (within 40)", m1.nodes - m0.nodes <= 40, { before: m0.nodes, after: m1.nodes });
ok("JS heap: grows less than 3 MB over " + cycles * 3 + " opens", m1.heapMB - m0.heapMB < 3, { before: m0.heapMB, after: m1.heapMB });
const h0 = await ev(() => __room.hour()); await wait(4000); const h1 = await ev(() => __room.hour());
ok("the time of day still moves", h1 !== h0, { h0, h1 });
const hooks = await ev(() => Room.bench ? true : false);
const f1 = await bench();
ok("frame time standing still: no worse than before (within 15%, or 1 ms)", f1.avgMs <= Math.max(f0.avgMs * 1.15, f0.avgMs + 1), { before: f0, after: f1 });
if (!phone) { const q0 = (await ev(() => __room.walker())).pos; await p.keyboard.down("w"); await wait(400); await p.keyboard.up("w"); await wait(300); ok("the walking keys work", JSON.stringify((await ev(() => __room.walker())).pos) !== JSON.stringify(q0)); }
ok("no console errors", errs.length === 0, errs.slice(0, 6));
console.log(`\n${R.filter(Boolean).length}/${R.length} passed (${phone ? "phone" : "desk"})`, JSON.stringify({ m0, m1, f0: { avgMs: f0.avgMs, p95Ms: f0.p95Ms }, f1: { avgMs: f1.avgMs, p95Ms: f1.p95Ms } }));
await b.close();
process.exit(R.every(Boolean) ? 0 : 1);
