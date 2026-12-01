// Scroll benchmark: how smoothly the ROOM redraws while you move through the tour.
//   node bench/scroll.mjs <rounds> name=url [name=url ...]
//   e.g. node bench/scroll.mjs 4 v3=http://127.0.0.1:8781/index.html v4=http://127.0.0.1:8780/index.html
// Headed Edge on the real GPU with vsync, a fresh browser per run, sites alternated each round. Night is pinned.
// Two ways of moving, both through the whole tour:
//   wheel: 120 px mouse-wheel notches every 140 ms (real input events)
//   glide: clicking the step dots 0 -> 4 (the site's own eased scroll, as the nav links and chevron use)
// It times the room's own draws (renderer.render on the main camera), counting only draws where the camera moved,
// so idle time between moves is not mistaken for dropped frames. A gap over 20 ms while moving is a dropped frame.
// Keep the Edge window visible: a hidden or minimised window stops drawing and the run times out.
import puppeteer from "puppeteer-core";
const [rounds = "2", ...pairs] = process.argv.slice(2);
const SITES = Object.fromEntries(pairs.map(s => { const i = s.indexOf("="); return [s.slice(0, i), s.slice(i + 1)]; }));
if (!pairs.length) { console.error("usage: node bench/scroll.mjs <rounds> name=url [name=url ...]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.error(new Date().toTimeString().slice(0, 8), ...a);

async function run(name) {
  const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 120000,
    args: ["--window-size=1536,900", "--window-position=0,0", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  try {
    const p = (await b.pages())[0]; await p.bringToFront();
    await p.goto(SITES[name] + (SITES[name].includes("?") ? "&" : "?") + "debug", { waitUntil: "load" });
    await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 120000 });
    await p.evaluate(() => {
      Room.time(21.5); const r = __room.renderer, cam = __room.camera, draw = r.render.bind(r); window.__log = null;
      r.render = (s, c) => { draw(s, c); if (__log && c === cam) { const e = cam.matrixWorld.elements; __log.push([performance.now(), r.getPixelRatio(), e[12], e[13], e[14], e[8], e[10]]); } };
      window.__sum = () => {
        const L = __log; __log = null; const moving = [], prs = {}; let was = false;
        const moved = (a, c) => Math.abs(c[2] - a[2]) + Math.abs(c[3] - a[3]) + Math.abs(c[4] - a[4]) + Math.abs(c[5] - a[5]) + Math.abs(c[6] - a[6]) > 2e-4;
        for (let i = 1; i < L.length; i++) {
          // a gap counts only when the draw before it was moving too: the first draw after the room sat idle is a start, not a dropped frame
          const now = moved(L[i - 1], L[i]);
          if (now && was) { moving.push(L[i][0] - L[i - 1][0]); prs[L[i][1]] = (prs[L[i][1]] || 0) + 1; }
          was = now;
        }
        const s = moving.slice().sort((x, y) => x - y), n = s.length, avg = moving.reduce((x, v) => x + v, 0) / Math.max(1, n);
        return { frames: n, fps: +(1000 / avg).toFixed(1), p50: +(s[n >> 1] || 0).toFixed(1), p95: +(s[Math.floor(n * .95)] || 0).toFixed(1), max: Math.round(s[n - 1] || 0),
          dropped: +(100 * moving.filter(x => x > 20).length / Math.max(1, n)).toFixed(1), pixelRatios: prs };
      };
    });
    await wait(8000); log(name, "ready");
    const out = { site: name, lowgpu: await p.evaluate(() => document.documentElement.classList.contains("low-gpu")) };
    // wheel
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await wait(2500); await p.mouse.move(768, 450);
    const n = await p.evaluate(() => Math.ceil((document.getElementById("film").offsetHeight - innerHeight) / 120));
    await p.evaluate(() => { __log = []; });
    for (let i = 0; i < n; i++) { await p.mouse.wheel({ deltaY: 120 }); await wait(140); }
    await wait(1500); out.wheel = await p.evaluate(() => __sum());
    // glide: the step dots
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await wait(2500);
    await p.evaluate(() => { __log = []; });
    for (let i = 1; i <= 4; i++) { await p.click(`#steps button[data-go="${i}"]`); await wait(1400); }
    await wait(500); out.glide = await p.evaluate(() => __sum());
    log(name, "done");
    return out;
  } finally { await b.close().catch(() => {}); }
}

const names = Object.keys(SITES), rows = [];
for (let round = 1; round <= +rounds; round++) for (const name of round % 2 ? names : names.slice().reverse()) {
  try { const r = { round, ...(await run(name)) }; rows.push(r); console.log(JSON.stringify(r)); }
  catch (e) { log(name, "FAILED", e.message); console.log(JSON.stringify({ round, site: name, error: e.message })); }
}
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
console.error("\nmedians (room draws while the camera moves)");
for (const name of names) for (const mode of ["wheel", "glide"]) {
  const xs = rows.filter(r => r.site === name).map(r => r[mode]); if (!xs.length) continue;
  console.error(`${name.padEnd(6)} ${mode}  n=${xs.length}  fps ${med(xs.map(x => x.fps)).toFixed(1)} (${Math.min(...xs.map(x => x.fps))}-${Math.max(...xs.map(x => x.fps))})` +
    `  dropped ${med(xs.map(x => x.dropped)).toFixed(1)}%  p95 ${med(xs.map(x => x.p95)).toFixed(1)} ms  worst ${med(xs.map(x => x.max))} ms`);
}
