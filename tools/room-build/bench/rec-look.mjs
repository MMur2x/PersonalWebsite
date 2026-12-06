// Quick look at the record player while building it: walk up, open it, screenshot each screen.
//   node bench/rec-look.mjs <url> <outDir> [--phone|--small|--land] [--calm]
import puppeteer from "puppeteer-core";
import fs from "node:fs";
const args = process.argv.slice(2), url = args[0], out = args[1], phone = args.includes("--phone"), small = args.includes("--small"), land = args.includes("--land"), calmM = args.includes("--calm");
fs.mkdirSync(out, { recursive: true });
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 600000,
  args: ["--window-size=1536,900", "--window-position=0,0", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const p = (await b.pages())[0]; await p.bringToFront();
const vp = phone ? { width: 390, height: 844 } : small ? { width: 360, height: 740 } : land ? { width: 844, height: 390 } : { width: 1440, height: 900 };
if (phone || small || land) await p.emulate({ viewport: { ...vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: land }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
else await p.setViewport(vp);
if (calmM) await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
const errs = []; p.on("pageerror", e => errs.push("pageerror: " + e.message)); p.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.type() + ": " + m.text()); });
await p.goto(url + "?debug", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 });
await wait(2500);
const ev = (f, ...a) => p.evaluate(f, ...a);
await ev(() => Room.explore(true)); await wait(1200);
await ev(() => __room.place(5.55, 1.25, .62, -.42)); await wait(1800);
await p.screenshot({ path: out + "/0-walk.png" });
const tag = phone ? "phone" : small ? "small" : land ? "land" : "desk";
console.log("uses", await ev(() => Object.keys(__room.uses).join()), "chips", await ev(() => [...document.querySelectorAll(".playchip.is-on")].map(c => c.getAttribute("aria-label") + "@" + c.style.transform).join(" | ")));
await ev(() => __room.use("records")); await wait(2500);
await p.screenshot({ path: out + "/1-how-" + tag + ".png" });
await ev(() => document.querySelector('.recui [data-a="go"]').click()); await wait(800);
await p.screenshot({ path: out + "/2-crate-" + tag + ".png" });
await ev(() => document.querySelector('.recui [data-rec="0"]').click()); await wait(3500);
await p.screenshot({ path: out + "/3-playing-" + tag + ".png" });
console.log("state", JSON.stringify(await ev(() => __mrPlay.records.debug.state())));
console.log("errors", errs.length, errs.slice(0, 8).join("\n"));
await b.close();
