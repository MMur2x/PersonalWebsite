// Load and run-time measurements for the room (Step 2a of the skills pass), on desktop and on a phone profile:
//   node measure/measure.mjs <url> <out.json> [--dev=desktop,phone] [--runs=2] [--skip=load,frames,draws]
// desktop: 1440x900, no throttling. phone: 390x844 @3x, touch, DevTools "Fast 4G" + 4x slower CPU (mid-range phone).
// Each load is a fresh browser context (cold cache). Records, per profile:
//   - every request in order with its start, end and bytes on the wire, and which of them finished before the first room frame;
//   - bytes before the first room frame and in total once every lighting layer is in;
//   - time to the first real 3D frame (the frame after performance.mark('room-first-frame'), not the still picture);
//   - frame times while scrolling the tour and while walking (Room.bench draws every frame meanwhile): average, 99th percentile,
//     mean of the slowest 1%, worst, and frames over 33 ms;
//   - draw calls and triangles of the room's own render at the five tour stops and inside the open closet.
// Headed Edge on the real GPU (WebGL in headless Edge is software-rendered).
import fs from "node:fs";
import { chromium, EDGE, FAST_4G, PHONE, DESKTOP, wait, throttle } from "../lib/pw.mjs";

const [url, out] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const devs = (opt("dev") || "desktop,phone").split(","), runs = +(opt("runs") || 2), skip = opt("skip").split(",");
const PROFILES = { desktop: { ctx: DESKTOP, net: null, cpu: 1 }, phone: { ctx: PHONE, net: FAST_4G, cpu: 4 } };

const browser = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist", "--disable-features=CalculateNativeWinOcclusion", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"] });
const result = { url, when: new Date().toISOString(), browser: browser.version(), profiles: {} };

const FIRST_FRAME = () => {   // init script: the time of the first frame drawn after the room says it is ready
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === "room-first-frame" && !window.__ff) requestAnimationFrame(() => requestAnimationFrame(() => { window.__ff = performance.now(); })); }).observe({ type: "mark", buffered: true });
  window.__errs = []; addEventListener("error", e => window.__errs.push(String(e.message)));
};
async function open(prof, query = "?debug" + (opt("q") || "")) {
  const P = PROFILES[prof], ctx = await browser.newContext({ ...P.ctx }), page = await ctx.newPage();
  const errs = []; page.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text().slice(0, 200)); }); page.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  await page.addInitScript(FIRST_FRAME);
  await throttle(page, { net: P.net, cpu: P.cpu });
  const t0 = Date.now();
  await page.goto(url + query, { waitUntil: "commit", timeout: 180000 });
  await page.waitForFunction(() => window.__ff, null, { timeout: 240000, polling: 50 });
  return { ctx, page, errs, t0 };
}
async function settleAll(page) {   // every lighting layer in, then the network quiet for 3 s
  await page.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 300000, polling: 200 });
  let n = -1; for (let i = 0; i < 60; i++) { const m = await page.evaluate(() => performance.getEntriesByType("resource").length); if (m === n) break; n = m; await wait(3000); }
}
const short = u => u.replace(/^https?:\/\/[^/]+\/PersonalWebsite\//, "").replace(/\?.*$/, "");

async function load(prof) {
  const { ctx, page, errs } = await open(prof);
  const ff = await page.evaluate(() => ({ ff: window.__ff, mark: performance.getEntriesByName("room-first-frame")[0].startTime, fcp: (performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime }));
  await settleAll(page);
  const r = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const list = [{ name: location.href, startTime: 0, responseEnd: nav.responseEnd, transferSize: nav.transferSize, decoded: nav.decodedBodySize }]
      .concat(performance.getEntriesByType("resource").map(e => ({ name: e.name, startTime: e.startTime, responseEnd: e.responseEnd, transferSize: e.transferSize, decoded: e.decodedBodySize, init: e.initiatorType })));
    return { list, profile: Room.profile, lowgpu: document.documentElement.classList.contains("low-gpu"), pr: window.__room.pixelRatio(), aa: window.__room.renderer.getContext().getContextAttributes().antialias };
  });
  const req = r.list.sort((a, b) => a.startTime - b.startTime).map(e => ({ file: short(e.name), start: +e.startTime.toFixed(0), end: +e.responseEnd.toFixed(0), bytes: e.transferSize, before: e.responseEnd <= ff.ff }));
  const sum = a => a.reduce((s, e) => s + e.bytes, 0);
  await ctx.close();
  return { firstFrameMs: +ff.ff.toFixed(0), markMs: +ff.mark.toFixed(0), fcpMs: ff.fcp && +ff.fcp.toFixed(0), bytesBeforeFirstFrame: sum(req.filter(e => e.before)), requestsBeforeFirstFrame: req.filter(e => e.before).length,
    bytesTotal: sum(req), requestsTotal: req.length, modelProfile: r.profile, lowGpu: r.lowgpu, pixelRatio: r.pr, antialias: r.aa, requests: req, consoleErrors: errs };
}

function stats(ft) {
  const a = ft.slice(3), s = [...a].sort((x, y) => x - y), n = s.length || 1, avg = a.reduce((x, y) => x + y, 0) / n, k = Math.max(1, Math.round(n * .01));
  return { frames: a.length, avgMs: +avg.toFixed(1), fps: +(1000 / avg).toFixed(1), p99Ms: +(s[Math.min(n - 1, Math.floor(n * .99))] || 0).toFixed(1), slowest1pctMs: +(s.slice(-k).reduce((x, y) => x + y, 0) / k).toFixed(1), worstMs: +(s[n - 1] || 0).toFixed(1), over33: a.filter(x => x > 33.4).length, over50: a.filter(x => x > 50).length };
}
const REC = () => { window.__ft = []; let last = performance.now(); (function f(t) { window.__ft.push(t - last); last = t; window.__ftRaf = requestAnimationFrame(f); })(performance.now()); };
const STOP = () => { cancelAnimationFrame(window.__ftRaf); return window.__ft; };

async function frames(prof) {
  const { ctx, page } = await open(prof); await settleAll(page);
  await page.evaluate(() => __room.setClock(23)); await wait(2500);   // night: the time of day never changes the numbers
  const out = {};
  // the tour: wheel from the doorway to the bed (about 11 s) while every frame is drawn
  await page.evaluate(REC); const b1 = page.evaluate(() => Room.bench(11));
  if (prof === "phone") { for (let i = 0; i < 44; i++) { await page.evaluate(() => window.scrollBy(0, 90)); await wait(220); } }
  else { await page.mouse.move(720, 450); for (let i = 0; i < 44; i++) { await page.mouse.wheel(0, 120); await wait(220); } }
  await b1; out.tour = stats(await page.evaluate(STOP));
  // walking: forward, turning, back (about 9 s)
  await page.evaluate(() => window.scrollTo(0, 0)); await wait(1500);
  await page.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1500);
  await page.evaluate(REC); const b2 = page.evaluate(() => Room.bench(9));
  await page.keyboard.down("KeyW"); await wait(2000); await page.keyboard.down("ArrowLeft"); await wait(2500); await page.keyboard.up("ArrowLeft"); await page.keyboard.up("KeyW");
  await page.keyboard.down("ArrowRight"); await wait(1500); await page.keyboard.up("ArrowRight"); await page.keyboard.down("KeyS"); await wait(2000); await page.keyboard.up("KeyS");
  await b2; out.walk = stats(await page.evaluate(STOP)); out.walk.walked = await page.evaluate(() => __room.walker().free);
  await ctx.close();
  return out;
}

async function draws(prof) {
  const { ctx, page } = await open(prof); await settleAll(page);
  await page.evaluate(() => {
    __room.setClock(23);
    const R = __room.renderer, orig = R.render;
    R.render = function (s, c) { orig.call(this, s, c); if (s === __room.scene) window.__dc = { calls: this.info.render.calls, tris: this.info.render.triangles }; };
  });
  const read = async () => { await page.evaluate(() => { window.__dc = null; __room.kick(); }); await page.waitForFunction(() => window.__dc, null, { timeout: 10000 }); return page.evaluate(() => window.__dc); };
  const out = {};
  for (const [i, name] of ["doorway", "desk", "shelf", "wall", "bed"].entries()) {
    await page.evaluate(i => { const max = document.querySelector("#film").offsetHeight - innerHeight; window.scrollTo(0, Room.stops[i] * max); }, i);
    await wait(3500); out[name] = await read();
  }
  // inside the closet: walk mode, doors open, standing in front of it looking in
  await page.evaluate(() => { window.scrollTo(0, 0); }); await wait(800); await page.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1500);
  await page.evaluate(() => { __room.place(4.75, 4.35, Math.PI / 2, -.05); __room.use("doorL"); __room.use("doorR"); }); await wait(3500);
  await page.waitForFunction(() => __room.lazy().done, null, { timeout: 30000 }).catch(() => {});
  await wait(1000); out.closet = await read();
  await ctx.close();
  return out;
}

for (const prof of devs) {
  const R = result.profiles[prof] = { loads: [] };
  if (!skip.includes("load")) for (let i = 0; i < runs; i++) { const L = await load(prof); R.loads.push(L); console.log(prof, "load", i, JSON.stringify({ ff: L.firstFrameMs, before: L.bytesBeforeFirstFrame, total: L.bytesTotal, reqBefore: L.requestsBeforeFirstFrame, errs: L.consoleErrors.length })); }
  if (!skip.includes("frames")) for (let i = 0; i < runs; i++) { const F = await frames(prof); (R.frames = R.frames || []).push(F); console.log(prof, "frames", i, JSON.stringify(F)); }
  if (!skip.includes("draws")) { R.draws = await draws(prof); console.log(prof, "draws", JSON.stringify(R.draws)); }
  fs.writeFileSync(out, JSON.stringify(result, null, 1));
}
await browser.close();
