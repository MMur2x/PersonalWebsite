// Render benchmark: GPU cost of the room standing still at a tour stop, with vsync off so the real headroom shows.
//   node bench/render.mjs <rounds> name=url [name=url ...]
//   e.g. node bench/render.mjs 2 v3=http://127.0.0.1:8781/index.html v4=https://mmur2x.github.io/PersonalWebsite/index.html
// Headless Edge, uncapped frame rate. Each case runs Room.bench(8) in three views (night at the doorway, night at the wall
// of frames, day at the doorway) for the desktop profile and for a phone viewport (the phone model, on this machine's GPU).
// Sites alternate order each round. Differences under ~5% are within run-to-run noise.
import puppeteer from "puppeteer-core";
const [rounds = "2", ...pairs] = process.argv.slice(2);
const SITES = Object.fromEntries(pairs.map(s => { const i = s.indexOf("="); return [s.slice(0, i), s.slice(i + 1)]; }));
if (!pairs.length) { console.error("usage: node bench/render.mjs <rounds> name=url [name=url ...]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const DEV = { desktop: { width: 1360, height: 742, deviceScaleFactor: 1.25 }, phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
// stop -1 = walking: walk mode with W held and E turning, so the camera keeps moving in a slow circle from the doorway
const VIEWS = [[21.5, 0, "night doorway"], [21.5, 3, "night wall"], [13, 0, "day doorway"], [21.5, -1, "night walking"]];
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: EDGE, headless: "new",
  args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const rows = [], names = Object.keys(SITES);
for (let round = 1; round <= +rounds; round++) for (const dev of Object.keys(DEV)) for (const name of round % 2 ? names : names.slice().reverse()) {
  const p = await b.newPage(); await p.setViewport(DEV[dev]);
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  const t0 = Date.now(); await p.goto(SITES[name] + (SITES[name].includes("?") ? "&" : "?") + "debug&cb=" + Date.now(), { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 180000 }); const readyMs = Date.now() - t0;
  for (const [hour, stop, view] of VIEWS) {
    if (stop < 0) {
      await p.evaluate(h => { Room.time(h); Room.goTo(0); }, hour); await wait(3000); await p.evaluate(() => Room.explore(true)); await wait(1500);
      await p.keyboard.down("w"); await p.keyboard.down("e"); await wait(1000);
    } else { await p.evaluate((h, s) => { Room.time(h); Room.goTo(s); }, hour, stop); await wait(6000); }
    const r = await p.evaluate(() => Room.bench(8));
    if (stop < 0) { await p.keyboard.up("e"); await p.keyboard.up("w"); await p.evaluate(() => Room.explore(false)); await wait(1500); }
    const row = { round, dev, site: name, view, fps: r.fps, avgMs: r.avgMs, p95Ms: r.p95Ms, worstMs: r.worstMs, drawCalls: r.drawCalls, triangles: r.triangles, profile: r.profile, readyMs, gpu: r.gpu, errors: errs.length };
    rows.push(row); console.log(JSON.stringify(row));
  }
  await p.close();
}
await b.close();
console.error("\nmeans: ms per frame (fps)" + (rows[0] ? "   gpu: " + rows[0].gpu : ""));
for (const dev of Object.keys(DEV)) for (const [, , view] of VIEWS) {
  const cells = names.map(name => { const xs = rows.filter(r => r.dev === dev && r.view === view && r.site === name); const ms = xs.reduce((a, r) => a + r.avgMs, 0) / xs.length; return `${name} ${ms.toFixed(2)} (${(1000 / ms).toFixed(0)})`; });
  console.error(`${dev.padEnd(7)} ${view.padEnd(13)} ${cells.join("   ")}`);
}
