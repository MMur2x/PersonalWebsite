// watch #stick/#hud/#lookpad from the first byte: every moment they become visible, and why
import puppeteer from "puppeteer-core";
const base = process.argv[2], dev = process.argv[3] || "iphone", wait = ms => new Promise(r => setTimeout(r, ms));
const D = { iphone: [390, 844, false], landscape: [844, 390, true], android: [360, 740, false] }[dev];
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1000,1000"] });
const p = await b.newPage();
await p.emulate({ viewport: { width: D[0], height: D[1], deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: D[2] }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
await p.evaluateOnNewDocument(() => {
  window.__seen = []; const t0 = performance.now();
  const chk = why => { for (const id of ["stick", "hud", "lookpad", "stickKnob"]) { const e = document.getElementById(id); if (!e) continue; const c = getComputedStyle(e), r = e.getBoundingClientRect(); const vis = c.display !== "none" && c.visibility !== "hidden" && r.width > 0; const k = id + vis; if (window.__last && window.__last[id] === vis) continue; (window.__last = window.__last || {})[id] = vis; window.__seen.push({ t: Math.round(performance.now() - t0), id, vis, display: c.display, hidden: e.hidden, cls: document.documentElement.className, why }); } };
  const iv = setInterval(() => chk("poll"), 16); setTimeout(() => clearInterval(iv), 60000);
  document.addEventListener("room:explore", e => chk("room:explore " + e.detail.on), true);
});
await p.goto(base, { waitUntil: "domcontentloaded" });
await wait(14000);
// a few thumb gestures: swipe up on the hero, tap the room
const s = await p.createCDPSession();
const swipe = async (y0, y1) => { await s.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: D[0] / 2, y: y0 }] }); for (let k = 1; k <= 8; k++) { await s.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: D[0] / 2, y: y0 + (y1 - y0) * k / 8 }] }); await wait(16); } await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
await swipe(D[1] * .7, D[1] * .3); await wait(2500); await p.screenshot({ path: process.argv[4] + "/diag-" + dev + "-swipe1.png" });
await p.touchscreen.tap(D[0] / 2, D[1] / 2); await wait(1500);
await swipe(D[1] * .7, D[1] * .3); await wait(2500); await p.screenshot({ path: process.argv[4] + "/diag-" + dev + "-swipe2.png" });
console.log(JSON.stringify(await p.evaluate(() => window.__seen), null, 0));
await b.close();
