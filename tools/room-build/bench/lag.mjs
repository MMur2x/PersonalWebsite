// Lag benchmark: where the time goes while you use the site, on desktop and on a phone (4x slower CPU), for one or more versions.
//   node bench/lag.mjs name=url [name=url ...] [--dev=desktop,phone] [--only=tour,walk,...] [--rounds=1]
// Headed Edge on the real GPU with vsync. For each scenario it records a performance trace and the page's own frame times:
//   fps, frames over 25 ms and over 50 ms, and main-thread time per frame split into script, style, layout, paint and other.
// scenarios: idle (the landing page, nothing moving), dusk (standing still while the light changes), tour (wheel through the tour), walk (walk and turn), near (standing by the
//   cube with its chip showing), details (scrolling the detail sections over the room).
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), wait = ms => new Promise(r => setTimeout(r, ms));
const sites = args.filter(a => a.includes("=") && !a.startsWith("--")).map(a => { const i = a.indexOf("="); return [a.slice(0, i), a.slice(i + 1)]; });
const opt = k => (args.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const devs = (opt("dev") || "desktop,phone").split(","), only = opt("only").split(",").filter(Boolean), rounds = +(opt("rounds") || 1);
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const CATS = { script: /^(FunctionCall|EvaluateScript|FireAnimationFrame|TimerFire|EventDispatch|RunMicrotasks|v8\.execute|V8\.Execute|FireIdleCallback)$/, style: /^(UpdateLayoutTree|RecalculateStyles|ScheduleStyleRecalculation)$/, layout: /^(Layout|UpdateLayerTree|Layerize)$/, paint: /^(Paint|PaintImage|RasterTask|PrePaint|Commit)$/ };
const SC = {
  async idle(p) { await wait(3000); },
  async dusk(p) { await p.evaluate(() => __room.setClock(18.3)); await wait(4000); },   // the sky changing on its own (dawn and dusk)
  async tour(p) { for (let i = 0; i < 40; i++) { await p.mouse.wheel({ deltaY: 120 }); await wait(140); } await wait(800); },
  async walk(p) {
    await p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1200);
    await p.keyboard.down("KeyW"); await wait(1500); await p.keyboard.down("ArrowLeft"); await wait(1500); await p.keyboard.up("ArrowLeft"); await p.keyboard.up("KeyW");
    await p.keyboard.down("KeyS"); await wait(1000); await p.keyboard.up("KeyS"); await wait(500);
  },
  async near(p) {
    await p.evaluate(() => {
      if (!Room.exploring()) document.querySelector("[data-explore]").click();
      const U = __room.uses && __room.uses.cube; if (!U || !__room.place) return;
      const c = U.center, dx = 3 - c.x, dz = 3 - c.z, l = Math.hypot(dx, dz), x = c.x + dx / l * 1.2, z = c.z + dz / l * 1.2;
      __room.place(x, z, Math.atan2(c.x - x, -(c.z - z)), Math.atan2(c.y - 1.6, Math.hypot(c.x - x, c.z - z)));
    });
    await wait(3000);
  },
  async details(p) { await p.evaluate(() => { const e = document.getElementById("work"); if (e) window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 200); }); await wait(800); for (let i = 0; i < 30; i++) { await p.mouse.wheel({ deltaY: 160 }); await wait(120); } await wait(600); }
};
async function measure(p, name) {
  await p.evaluate(() => { window.__ft = []; let last = performance.now(); (function f(t) { window.__ft.push(t - last); last = t; window.__ftRaf = requestAnimationFrame(f); })(performance.now()); });
  await p.tracing.start({ categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8.execute"] });
  const t0 = Date.now(); await SC[name](p); const secs = (Date.now() - t0) / 1000;
  const buf = await p.tracing.stop();
  const ft = await p.evaluate(() => { cancelAnimationFrame(window.__ftRaf); return window.__ft.slice(2); });
  const ev = JSON.parse(Buffer.from(buf).toString("utf8")).traceEvents || [];
  const main = ev.find(e => e.name === "thread_name" && e.args && e.args.name === "CrRendererMain");
  const tid = main ? main.tid : null, sum = { script: 0, style: 0, layout: 0, paint: 0, task: 0 };
  // top-level tasks on the main thread (for "busy"), and the categories (only the outermost of nested events of one kind)
  const mine = ev.filter(e => e.tid === tid && e.ph === "X" && e.dur);
  for (const e of mine) {
    if (e.name === "RunTask" || e.name === "ThreadControllerImpl::RunTask") sum.task += e.dur / 1000;
    for (const k in CATS) if (CATS[k].test(e.name)) sum[k] += e.dur / 1000;
  }
  const n = ft.length || 1, avg = ft.reduce((a, b) => a + b, 0) / n, sorted = [...ft].sort((a, b) => a - b);
  return { fps: +(1000 / avg).toFixed(1), p95: +sorted[Math.floor(n * .95)]?.toFixed(1), over25: ft.filter(x => x > 25).length, over50: ft.filter(x => x > 50).length, frames: n,
    perFrame: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +(v / n).toFixed(2)])), busyPct: +(sum.task / (secs * 10)).toFixed(0) };
}
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
for (let r = 0; r < rounds; r++) for (const d of devs) for (const [name, url] of (r % 2 ? [...sites].reverse() : sites)) {
  for (const sc of Object.keys(SC)) {
    if (only.length && !only.includes(sc)) continue;
    const p = await b.newPage();
    if (d === "phone") { await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: UA }); }
    else await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    const cdp = await p.createCDPSession(); if (d === "phone") await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    try {
      await p.goto(url + "?debug", { waitUntil: "load", timeout: 120000 });
      await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 240000 });
      await p.evaluate(() => window.__room && __room.setClock && __room.setClock(23)); await wait(3500);   // night, so the time of day never changes the numbers
      const m = await measure(p, sc);
      console.log(JSON.stringify({ r, d, site: name, sc, ...m, gpu: await p.evaluate(() => document.documentElement.classList.contains("low-gpu") ? "low" : "full") }));
    } catch (e) { console.log(JSON.stringify({ r, d, site: name, sc, fail: e.message.slice(0, 150) })); }
    await p.close();
  }
}
await b.close();
