// Dawn / dusk benchmark: what a visitor sees while the light outside changes.
//   node bench/daynight.mjs <url> [label]      e.g. node bench/daynight.mjs http://127.0.0.1:8780/index.html after
// Headed Edge on the real GPU with vsync. For dawn (clock set to 5.2) and dusk (17.4) it plays the whole transition
// (36 s each) twice: standing still, then walking in a slow circle. Recorded over each window:
//   remixes   lightmap re-mixes (__room.stats) - should be ~0 during a transition
//   live      most areas drawing the per-pixel live mix at once
//   compiles  WebGL shader compiles (gl.compileShader calls) - should be 0
//   draws     room draws per second, and the longest gap between two draws (stepping shows as long gaps)
//   frames    page frames (rAF) over 20 ms, and the longest
//   pr        pixel ratios the room was drawn at
// Keep the window visible.
import puppeteer from "puppeteer-core";
const [url, label = ""] = process.argv.slice(2);
if (!url) { console.error("usage: node bench/daynight.mjs <url> [label]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const SECONDS = +(process.env.SECONDS || 36);
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 300000,
  args: ["--window-size=1536,900", "--window-position=0,0", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const p = (await b.pages())[0]; await p.bringToFront();
const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
await p.evaluateOnNewDocument(() => {   // count shader compiles from the very start
  window.__compiles = 0;
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) { const o = C.prototype.compileShader; C.prototype.compileShader = function (s) { window.__compiles++; return o.call(this, s); }; }
});
await p.goto(url + (url.includes("?") ? "&" : "?") + "debug", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 });
await p.evaluate(() => {
  const r = __room.renderer, cam = __room.camera, draw = r.render.bind(r); window.__d = null;
  r.render = (s, c) => { draw(s, c); if (__d && c === cam) __d.push([performance.now(), r.getPixelRatio()]); };
});
await wait(4000);
const results = [];
for (const [name, hour] of [["dawn", 5.2], ["dusk", 17.4]]) for (const mode of ["still", "walking"]) {
  await p.evaluate(() => { Room.explore(false); scrollTo({ top: 0, behavior: "instant" }); }); await wait(2500);
  if (mode === "walking") { await p.evaluate(() => Room.explore(true)); await wait(1500); }
  await p.evaluate(h => { Room.time(null); __room.setClock(h); }, hour); await wait(300);
  if (mode === "walking") { await p.keyboard.down("w"); await p.keyboard.down("e"); }
  const r = await p.evaluate(secs => new Promise(res => {
    const s0 = __room.stats(), c0 = __compiles, gaps = []; let live = 0, last = performance.now(); __d = [];
    const t0 = performance.now();
    (function f(t) {
      gaps.push(t - last); last = t; live = Math.max(live, __room.stats().live);
      if (t - t0 < secs * 1000) requestAnimationFrame(f);
      else {
        const d = __d; __d = null; const s1 = __room.stats(), dg = []; for (let i = 1; i < d.length; i++) dg.push(d[i][0] - d[i - 1][0]);
        const prs = {}; d.forEach(x => prs[x[1]] = (prs[x[1]] || 0) + 1);
        const g = gaps.slice(1);
        res({ remixes: s1.remixes - s0.remixes, live, compiles: __compiles - c0,
          drawsPerSec: +(d.length / secs).toFixed(1), drawGapMax: Math.round(Math.max(0, ...dg)), drawGapP95: Math.round(dg.slice().sort((a, b) => a - b)[Math.floor(dg.length * .95)] || 0),
          framesOver20: g.filter(x => x > 20).length, frames: g.length, frameMax: Math.round(Math.max(...g)), pr: prs });
      }
    })(performance.now());
  }), SECONDS);
  if (mode === "walking") { await p.keyboard.up("e"); await p.keyboard.up("w"); }
  const row = { label, name, mode, ...r }; results.push(row); console.log(JSON.stringify(row));
}
await p.evaluate(() => Room.explore(false));
console.log(JSON.stringify({ label, errors: errs }));
await b.close();
