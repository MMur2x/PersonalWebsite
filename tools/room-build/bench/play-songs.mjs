// Plays every song on both difficulties with the debug bot (it presses each note when you would hear it) and checks
// the game stays in sync: no misses, every hit within 20 ms, no backing note scheduled late, and silence after.
//   node bench/play-songs.mjs <url>        (headed Edge, sound on; about 12 minutes)
import puppeteer from "puppeteer-core";
const url = process.argv[2]; if (!url) { console.error("usage: node bench/play-songs.mjs <url>"); process.exit(1); }
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, defaultViewport: null, protocolTimeout: 900000,
  args: ["--window-size=1280,800", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const p = (await b.pages())[0]; await p.bringToFront();
const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
await p.goto(url + (url.includes("?") ? "&" : "?") + "debug"); await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 });
await p.evaluate(() => Room.explore(true)); await wait(1500);
await p.evaluate(() => __room.use("guitar") || (__room.uses.guitar && (window.__forced = true)));
if (await p.evaluate(() => !window.__mrPlay || !__mrPlay.guitar)) { await p.evaluate(() => { const c = __room.uses.guitar.center; __room.place(5.81, 2.81, .63, -.7); }); await wait(1500); await p.evaluate(() => __room.use("guitar")); }
await p.waitForFunction(() => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.active(), { timeout: 30000 }); await wait(2000);
const charts = await p.evaluate(() => __mrPlay.guitar.debug.charts); let bad = 0;
for (let i = 0; i < charts.length; i++) for (const lv of ["easy", "normal"]) {
  await p.evaluate((i, lv) => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(i, lv); }, i, lv);
  await p.waitForFunction(() => { const s = __mrPlay.guitar.debug.state(); return s && s.over; }, { timeout: (charts[i].seconds + 30) * 1000, polling: 500 });
  const s = await p.evaluate(() => __mrPlay.guitar.debug.state());
  const worst = Math.max(...s.hits.map(Math.abs)), mean = s.hits.reduce((a, x) => a + x, 0) / s.hits.length;
  const pass = s.M === 0 && s.P + s.G === s.total && worst <= .02 && s.late === 0 && !s.failed;
  if (!pass) bad++;
  console.log((pass ? "PASS " : "FAIL ") + charts[i].id.padEnd(14) + lv.padEnd(7) + ` notes ${String(s.total).padStart(4)}  P ${s.P} G ${s.G} M ${s.M}  worst ${(worst * 1000).toFixed(1)} ms  mean ${(mean * 1000).toFixed(1)} ms  late ${s.late}  min lead ${(s.lead * 1000).toFixed(0)} ms  score ${s.score}`);
  await wait(1500);
  await p.evaluate(() => document.querySelector('.gtrui [data-a="back"]') && [...document.querySelectorAll('.gtrui [data-p="results"] [data-a="back"]')][0].click()); await wait(800);
  const live = await p.evaluate(() => __mrPlay.guitar.debug.live());
  if (live) { bad++; console.log("FAIL sound still playing after the song: " + live); }
}
await p.keyboard.press("Escape"); await wait(2500);
const after = await p.evaluate(() => ({ live: __mrPlay.guitar.debug.live(), playing: Room.playing() }));
console.log(after.live === 0 && !after.playing ? "PASS quit: silent, back to walking" : "FAIL quit " + JSON.stringify(after));
console.log(errs.length ? "FAIL console errors: " + errs.slice(0, 5).join(" | ") : "PASS no console errors");
console.log(bad || errs.length || after.live ? "SOME FAILED" : "ALL PASSED");
await b.close();
