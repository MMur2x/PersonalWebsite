// Two versions side by side, fairly: both stay open and take turns in short bursts, so a warm or busy PC slows both alike.
//   node measure/pair.mjs a=<url> b=<url> [--dev=desktop|phone] [--turns=10] [--views=doorway,wall,day,walk]
// Prints, per view, the median ms per frame of each and the median of the turn-by-turn ratios b/a.
import { launch, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), opt = (k, d) => (args.find(a => a.startsWith("--" + k + "=")) || "--" + k + "=" + d).slice(k.length + 3);
const S = args.filter(a => !a.startsWith("--")).map(s => { const i = s.indexOf("="); return [s.slice(0, i), s.slice(i + 1)]; });
if (S.length !== 2) { console.error("usage: node measure/pair.mjs a=<url> b=<url> [--dev=desktop|phone] [--turns=10] [--views=...]"); process.exit(1); }
const dev = opt("dev", "desktop"), turns = +opt("turns", 10), DEV = { desktop: { width: 1360, height: 742, deviceScaleFactor: 1.25 }, phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const VIEWS = { doorway: [21.5, 0], wall: [21.5, 3], day: [13, 0], walk: [21.5, -1] }, med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const b = await launch({ headless: "new", args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const P = [];
for (const [, url] of S) { const p = await b.newPage(); await p.setViewport(DEV[dev]); await p.goto(url + (url.includes("?") ? "&" : "?") + "debug", { waitUntil: "load" }); await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 180000 }); await wait(5000); P.push(p); }
for (const v of opt("views", "doorway,wall,day,walk").split(",")) {
  const [hour, stop] = VIEWS[v], ms = [[], []];
  for (const p of P) { await p.bringToFront(); await p.evaluate((h, s) => { Room.time(h); Room.goTo(Math.max(0, s)); }, hour, stop); await wait(3500); if (stop < 0) { await p.evaluate(() => Room.explore(true)); await wait(1500); } }
  for (let t = 0; t < turns; t++) for (const i of t % 2 ? [1, 0] : [0, 1]) {
    const p = P[i]; await p.bringToFront(); if (stop < 0) await p.keyboard.down("e"); await wait(500);   // walking: turning on the spot, so both see the same things
    const r = await p.evaluate(() => Room.bench(1.2)); if (stop < 0) await p.keyboard.up("e"); ms[i].push(r.avgMs);
  }
  if (stop < 0) for (const p of P) await p.evaluate(() => Room.explore(false));
  console.log(`${dev} ${v.padEnd(8)} ${S[0][0]} ${med(ms[0]).toFixed(2)} ms   ${S[1][0]} ${med(ms[1]).toFixed(2)} ms   ratio ${med(ms[1].map((x, i) => x / ms[0][i])).toFixed(3)}`);
}
await b.close();
