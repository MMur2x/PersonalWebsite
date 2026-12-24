// Frame times over a 20-second walk, the way a visitor walks: forward, turning both ways, backing up, looking up and down.
//   node measure/walk20.mjs <url> [--dev=desktop,mid] [--hour=23] [--json=out.json]
// desktop: 1440x900, the real GPU, no throttling. mid: a mid-range phone (390x844 @2x, touch, CPU slowed 4x).
// Reports average fps, p95, the worst frame, and how many frames went over 33 ms (a missed 30 fps frame) and over 50 ms.
// The first second after walk mode opens is not counted (the camera is still easing in).
import fs from "node:fs";
import { launch, UA, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--"));
const opt = k => (args.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
if (!url) { console.error("usage: node measure/walk20.mjs <url> [--dev=desktop,mid] [--hour=23] [--json=out.json]"); process.exit(1); }
const devs = (opt("dev") || "desktop,mid").split(","), hour = +(opt("hour") || 23), out = [];
const b = await launch({ gpu: true, awake: true, window: "1460,1000" });
try {
  for (const d of devs) {
    const p = await b.newPage();
    if (d === "mid") await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UA.iphone });
    else await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const cdp = await p.createCDPSession(); if (d === "mid") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.goto(url + (url.includes("?") ? "&" : "?") + "debug", { waitUntil: "load", timeout: 120000 });
    await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed"), { timeout: 240000 });
    await p.evaluate(h => window.__room && __room.setClock && __room.setClock(h), hour); await wait(3000);
    await p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1000);
    await p.evaluate(() => { window.__ft = []; let last = performance.now(); (function f(t) { window.__ft.push(t - last); last = t; requestAnimationFrame(f); })(performance.now()); });
    const k = p.keyboard, hold = async (key, ms) => { await k.down(key); await wait(ms); await k.up(key); };
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      await k.down("KeyW"); await hold("ArrowLeft", 1400); await hold("ArrowRight", 1400); await k.up("KeyW");
      await hold("ArrowUp", 500); await hold("ArrowDown", 500);
      await k.down("KeyS"); await hold("ArrowRight", 900); await k.up("KeyS"); await hold("KeyA", 600); await hold("KeyD", 600);
    }
    const ft = (await p.evaluate(() => window.__ft)).slice(1), n = ft.length || 1, s = [...ft].sort((a, c) => a - c);
    const r = { dev: d, seconds: 20, frames: n, fps: +(1000 / (ft.reduce((a, c) => a + c, 0) / n)).toFixed(1), p95: +s[Math.floor(n * .95)].toFixed(1),
      worst: +s[n - 1].toFixed(1), over33: ft.filter(x => x > 33).length, over50: ft.filter(x => x > 50).length,
      gpu: await p.evaluate(() => document.documentElement.classList.contains("low-gpu") ? "low" : "full"), errors: errs.length };
    console.log(JSON.stringify(r)); out.push(r); await p.close();
  }
} finally { await b.close(); }
if (opt("json")) fs.writeFileSync(opt("json"), JSON.stringify(out, null, 1));
