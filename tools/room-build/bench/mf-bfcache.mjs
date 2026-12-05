// Walk mode, leave the page (a link), come back with Back: is the joystick still up? (the back/forward cache restores the page as it was)
import puppeteer from "puppeteer-core";
const base = process.argv[2], out = process.argv[3], tag = process.argv[4] || "x", wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1000,1000"] });
const p = await b.newPage();
await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
await p.goto(base, { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed"), { timeout: 240000 }); await wait(2500);
await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1200);
const vis = () => p.evaluate(() => { const e = document.getElementById("stick"); return { stick: getComputedStyle(e).display, hidden: e.hidden, exploring: document.documentElement.classList.contains("exploring"), restored: window.__restored || false }; });
const a = await vis();
await p.evaluate(() => { window.addEventListener("pageshow", e => { window.__restored = e.persisted; }); location.href = "contact.html"; }); await wait(2500);
await p.goBack(); await wait(1500);
const c = await vis(); await p.screenshot({ path: out + "/" + tag + "-iphone-bfcache-back.png" });
console.log(JSON.stringify({ walking: a, afterBack: c }));
await b.close();
