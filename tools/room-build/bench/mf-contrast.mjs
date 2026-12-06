// Text colours on the page, measured with getComputedStyle: every visible text element, its colour, the background it sits on
// (the nearest ancestor with an opaque-ish background colour), the contrast ratio and the font size. Opens the drawers, the
// résumé, the reward card and the game screens too. Prints JSON lines: one per distinct (selector, colour, background).
//   node bench/mf-contrast.mjs <url> [--phone] [--light-only]
import puppeteer from "puppeteer-core";
const base = process.argv[2], phone = process.argv.includes("--phone"), lightOnly = process.argv.includes("--light-only"), wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1460,1000"] });
const p = await b.newPage();
if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
else await p.setViewport({ width: 1440, height: 900 });
const errs = []; p.on("pageerror", e => errs.push(e.message));
await p.goto(base + "?debug", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed"), { timeout: 240000 }); await wait(2500);
await p.exposeFunction("__noop", () => 0);
const collect = (where) => p.evaluate((where, lightOnly) => {
  const parse = c => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const hex = c => "#" + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const name = e => { let s = e.tagName.toLowerCase(); if (e.id) s += "#" + e.id; const c = [...e.classList].filter(k => !/^is-/.test(k)).slice(0, 2); if (c.length) s += "." + c.join("."); const par = e.parentElement && e.parentElement.closest("[class]"); return (par && par !== e ? ([...par.classList][0] ? "." + [...par.classList][0] + " " : "") : "") + s; };
  const out = {};
  const els = [...document.querySelectorAll("body *")].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1));
  for (const e of els) {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    if (cs.visibility === "hidden" || +cs.opacity < .1 || r.width < 1 || r.height < 1 || e.closest("[hidden], [aria-hidden=true] svg")) continue;
    let o = 1; for (let a = e; a; a = a.parentElement) o *= +getComputedStyle(a).opacity; if (o < .5) continue;
    let bg = null; for (let a = e; a; a = a.parentElement) { const c = parse(getComputedStyle(a).backgroundColor); if (c.length === 3 || c[3] > .55) { bg = c; break; } }
    if (!bg) continue;   // over the 3D room: the pixel checker (contrast-check.mjs) covers those
    const fg = parse(cs.color), k = name(e) + "|" + hex(fg) + "|" + hex(bg), light = lum(bg) > .45;
    if (lightOnly && !light) continue;
    if (!out[k]) out[k] = { where, el: name(e), color: hex(fg), bg: hex(bg), light, ratio: +ratio(fg, bg).toFixed(2), px: parseFloat(cs.fontSize), w: +cs.fontWeight, text: e.textContent.trim().slice(0, 40), n: 0 };
    out[k].n++;
  }
  return Object.values(out);
}, where, lightOnly);
const all = [];
all.push(...await collect("page"));
// the details below the tour
await p.evaluate(() => { const e = document.getElementById("work") || document.querySelector(".after"); if (e) e.scrollIntoView({ behavior: "instant" }); }); await wait(1500);
for (const id of ["work", "projects", "skills", "about", "contact"]) { await p.evaluate(id => { const e = document.getElementById(id); if (e) e.scrollIntoView({ behavior: "instant" }); }, id); await wait(700); all.push(...await collect(id)); }
// a drawer
await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await wait(1500);
await p.evaluate(() => Room.goTo(1)); await wait(2800);
await p.evaluate(() => { const s = document.querySelector(".spot.is-on"); if (s) s.click(); }); await wait(1600); all.push(...await collect("drawer"));
await p.evaluate(() => { const c = document.getElementById("drawerClose"); if (c) c.click(); }); await wait(800);
// the résumé
await p.evaluate(() => { const r = document.querySelector("[data-resume]"); if (r) r.click(); }); await wait(1500); all.push(...await collect("resume"));
await p.keyboard.press("Escape"); await wait(600);
// the reward card
await p.evaluate(() => { const r = document.getElementById("reward") || document.querySelector(".reward"); if (r) { r.hidden = false; r.classList.add("is-on"); } }); await wait(700); all.push(...await collect("reward"));
await p.evaluate(() => { const r = document.querySelector(".reward"); if (r) { r.classList.remove("is-on"); r.hidden = true; } });
// walk mode: the walk bar, the first-walk note, the "?" card; the record player (How to use, the crate, the player), the Now
// playing pill; the cube's and the guitar's How to play cards
await p.evaluate(() => Room.explore(true)); await wait(1500); all.push(...await collect("walk"));
await p.evaluate(() => document.getElementById("controlsBtn").click()); await wait(600); all.push(...await collect("controls"));
await p.keyboard.press("Escape"); await wait(500);
const toy = async (k, ready) => { await p.evaluate(() => __room.place(5.6, 1.25, .67, -.72)); await wait(600); await p.evaluate(k => __room.use(k), k); await p.waitForFunction(ready, { timeout: 30000 }); await wait(1500); };
await toy("records", () => window.__mrPlay && __mrPlay.records && document.querySelector(".recui")); all.push(...await collect("records-how"));
await p.evaluate(() => document.querySelector('.recui [data-a="go"]').click()); await wait(700); all.push(...await collect("records-crate"));
await p.evaluate(() => document.querySelector('.recui [data-rec="1"]').click()); await wait(3000); all.push(...await collect("records-player"));
await p.keyboard.press("Escape"); await wait(300); await p.keyboard.press("Escape"); await wait(2000); all.push(...await collect("pill"));
await p.evaluate(() => document.getElementById("nowStop").click()); await wait(800);
await toy("cube", () => window.__mrPlay && __mrPlay.cube && document.querySelector(".cubeui")); all.push(...await collect("cube-how"));
await p.keyboard.press("Escape"); await wait(800); if (await p.evaluate(() => !!Room.playing())) { await p.keyboard.press("Escape"); await wait(800); }
await toy("guitar", () => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.active()); all.push(...await collect("guitar-how"));
await p.keyboard.press("Escape"); await wait(800);
const seen = new Set();
for (const r of all.sort((a, b) => a.ratio - b.ratio)) { const k = r.el + r.color + r.bg; if (seen.has(k)) continue; seen.add(k); console.log(JSON.stringify(r)); }
console.log(JSON.stringify({ errs }));
await b.close();
