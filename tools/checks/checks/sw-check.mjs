// Service worker check (sw.js): first visit, repeat visit (measured), and visits after an update, on desktop and phone.
//   node checks/sw-check.mjs <url served from this working copy> <out.json> [--dev=desktop,phone]
// The update cases edit the served files for a moment (sw.js VERSION; the model version in room.js and index.html) and
// always put them back.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";   // see the worker's own requests to the network
const { chromium, EDGE, PHONE, DESKTOP, FAST_4G, wait, throttle } = await import("../lib/pw.mjs");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const [url, out] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const devs = (opt("dev") || "desktop,phone").split(",");
const b = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000", "--disable-features=CalculateNativeWinOcclusion"] });
const R = {}, checks = [];
const ok = (name, pass, info) => { checks.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 300) : "")); };
const FF = () => { new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === "room-first-frame" && !window.__ff) requestAnimationFrame(() => requestAnimationFrame(() => { window.__ff = performance.now(); })); }).observe({ type: "mark", buffered: true }); };

async function visit(ctx, prof, q = "") {   // one page load; returns the first-frame time and what came from the network vs the worker
  const p = await ctx.newPage(), net = [], sw = [], errs = [];
  p.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text().slice(0, 160)); });
  p.on("response", async r => { const u = r.url(); if (!u.startsWith(url.replace(/\/PersonalWebsite\/$/, ""))) return; (r.fromServiceWorker() ? sw : net).push(u.replace(/^.*\/PersonalWebsite\//, "")); });
  await p.addInitScript(FF);
  if (prof === "phone") await throttle(p, { net: FAST_4G, cpu: 4 });
  await p.goto(url + q, { waitUntil: "commit" });
  await p.waitForFunction(() => window.__ff, null, { timeout: 240000, polling: 50 });
  const ff = Math.round(await p.evaluate(() => window.__ff));
  await p.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 240000 }); await wait(2500);
  const bytes = await p.evaluate(() => performance.getEntriesByType("resource").reduce((s, e) => s + e.transferSize, 0) + performance.getEntriesByType("navigation")[0].transferSize);
  const ctl = await p.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
  return { p, ff, bytes, net, sw, errs, controlled: ctl };
}
const cacheState = p => p.evaluate(async () => { const out = {}; for (const k of await caches.keys()) { const c = await caches.open(k), ks = await c.keys(), st = [];
  for (const r of ks) { const m = await c.match(r); st.push(m.status); } out[k] = { n: ks.length, urls: ks.map(r => r.url.replace(/^.*\/PersonalWebsite\//, "")), statuses: [...new Set(st)] }; } return out; });
const edit = (f, a, z) => { const p = path.join(ROOT, f), s = fs.readFileSync(p, "utf8"); if (!s.includes(a)) throw new Error("edit " + f); fs.writeFileSync(p, s.split(a).join(z)); return () => fs.writeFileSync(p, s); };

for (const prof of devs) {
  const ctx = await b.newContext(prof === "phone" ? PHONE : DESKTOP), r = R[prof] = {};
  let swNet = []; ctx.on("request", q => { if (q.serviceWorker()) swNet.push(q.url().replace(/^.*\/PersonalWebsite\//, "")); });   // what the worker fetched from the network
  // 1. first visit: nothing stored yet; the worker registers once the page has loaded
  const v1 = await visit(ctx, prof); r.first = { ff: v1.ff, bytes: v1.bytes, fromWorker: v1.sw.length };
  await v1.p.evaluate(() => navigator.serviceWorker.ready); await wait(1500);
  // the big files the first visit loaded before the worker was there are stored on the next request for them, so load once more
  await v1.p.close();
  const v2 = await visit(ctx, prof); await wait(3000); await v2.p.close();
  // 2. repeat visit (measured): the models, lightmaps, decoder and font come from the worker
  swNet = []; const v3 = await visit(ctx, prof); const v3net = swNet.slice(); r.repeat = { ff: v3.ff, bytes: v3.bytes, fromWorker: v3.sw.length, fromNetwork: v3.net.length, controlled: v3.controlled };
  const cs = await cacheState(v3.p); r.cache = Object.fromEntries(Object.entries(cs).map(([k, v]) => [k, { n: v.n, statuses: v.statuses }]));
  ok(`[${prof}] repeat visit is controlled by the worker`, v3.controlled);
  ok(`[${prof}] repeat visit: the model and every first-view lightmap come from the worker`, v3.sw.some(u => /room(-mobile)?\.glb\?v=/.test(u)) && v3.sw.filter(u => /_lm_night\.ktx2/.test(u)).length >= 13, { sw: v3.sw.length });
  ok(`[${prof}] pages, CSS and JS still come from the network`, ["assets/css/site.css", "assets/js/site.js", "assets/js/room.js"].every(f => v3net.some(u => u.startsWith(f))) && !v3net.some(u => /\.(glb|ktx2)/.test(u)), v3net.slice(0, 8));
  ok(`[${prof}] only whole (200) responses are stored`, Object.values(cs).every(v => v.statuses.every(s => s === 200)), r.cache);
  ok(`[${prof}] no console errors or warnings`, !v1.errs.length && !v3.errs.length, v1.errs.concat(v3.errs));
  // 3. ?debug: served from the network, nothing new stored
  const before = Object.values(await cacheState(v3.p)).reduce((s, v) => s + v.n, 0); await v3.p.close();
  const vd = await visit(ctx, prof, "?debug&x=1"); const after = Object.values(await cacheState(vd.p)).reduce((s, v) => s + v.n, 0);
  ok(`[${prof}] a ?debug page bypasses the worker`, vd.sw.length === 0 && after === before, { fromWorker: vd.sw.length, before, after }); await vd.p.close();
  // 4. after an update: a new sw.js VERSION clears the old cache; a new model version replaces the stored model
  if (prof === devs[0]) {
    const undo = [edit("sw.js", "var VERSION = 'room-1';", "var VERSION = 'room-test';")];
    try {
      const u1 = await visit(ctx, prof); await u1.p.evaluate(() => navigator.serviceWorker.ready); await wait(2500); await u1.p.close();
      const u2 = await visit(ctx, prof); const k = Object.keys(await cacheState(u2.p));
      ok(`[${prof}] a new sw.js version deletes the old cache`, k.length === 1 && k[0] === "room-test", k); await u2.p.close();
      // as a real deploy does: the model version and room.js's own ?v= both change (pages and JS are HTTP-cached for 10 minutes)
      const rv = /room\.js\?v=\d+/.exec(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"))[0];
      // the current model version (it was written in here as ?v=7, which broke the check once the model moved on)
      const mv = "?v=" + /var MV = '\?v=(\d+)'/.exec((await import("../../room-site/build-room.mjs")).joinRoom())[1];   // room.src.js with its parts (room/*.js)
      undo.push(edit("assets/js/room.js", mv, "?v=99"), edit("index.html", mv, "?v=99"), edit("index.html", rv, rv + "99"));
      swNet = []; const u3 = await visit(ctx, prof, "?u=99"); await wait(3000);
      ok(`[${prof}] a new model version is fetched from the network, not the stored old one`, swNet.concat(u3.net).some(u => /\.glb\?v=99/.test(u)), swNet.concat(u3.net).filter(u => /\.glb/.test(u)));
      const st = await cacheState(u3.p), all = Object.values(st).flatMap(v => v.urls);
      ok(`[${prof}] storing the new model version drops the old one`, all.some(u => /\.glb\?v=99/.test(u)) && !all.some(u => u.includes(".glb" + mv)), all.filter(u => /\.glb/.test(u)));
      await u3.p.close();
    } finally { undo.reverse().forEach(f => f()); }
  }
  // 5. ?sw=0 removes the worker
  const k0 = await ctx.newPage(); await k0.goto(url + "?sw=0"); await wait(2500);
  ok(`[${prof}] ?sw=0 unregisters it`, (await k0.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 0);
  await ctx.close();
}
fs.writeFileSync(out, JSON.stringify({ results: R, checks }, null, 1));
console.log(JSON.stringify(R, null, 1).slice(0, 1500));
console.log(`${checks.filter(c => c.pass).length} of ${checks.length} checks passed`);
await b.close();
