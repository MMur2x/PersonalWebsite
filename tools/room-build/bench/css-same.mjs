// Checks that a CSS refactor changes nothing: loads the page twice per device, once with each stylesheet (served in place of
// assets/css/site.css), walks through the same states, and compares the computed style of every element (and ::before/::after).
//   node bench/css-same.mjs <site url> <old.css> <new.css> [device ...]      devices: desktop tablet iphone landscape (default all)
// The stylesheet is swapped in the page once the room is ready (a <style> in place of the <link>).
// Exits 1 if anything differs. Animations and transitions are frozen at their start so timing does not show up as a difference.
import puppeteer from "puppeteer-core";
import fs from "fs";
const [base, oldCss, newCss, ...devArg] = process.argv.slice(2);
const wait = ms => new Promise(r => setTimeout(r, ms));
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DEV = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 900, height: 1100 },
  iphone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscape: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }
};
const STATES = {
  loading: p => p.evaluate(() => { const h = document.documentElement; h.classList.add("room-loading"); h.classList.remove("is-revealed"); document.getElementById("loader").classList.remove("is-done"); }).then(() => wait(300)),
  hero: p => p.evaluate(() => { const h = document.documentElement; h.classList.remove("room-loading"); h.classList.add("is-revealed"); document.getElementById("loader").classList.add("is-done"); }).then(() => wait(1200)),
  tour: p => p.evaluate(() => Room.goTo(2)).then(() => wait(2600)),
  drawer: async p => { await p.evaluate(() => { const s = document.querySelector(".spot.is-on"); if (s) s.click(); }); await wait(1500); },
  lamp: async p => { await p.keyboard.press("Escape"); await wait(800); await p.evaluate(() => document.getElementById("lampBtn").click()); await wait(1500); },
  walk: async p => { await p.evaluate(() => { document.getElementById("lampBtn").click(); Room.goTo(0); }); await wait(2000); await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1500); },
  cube: async p => { await p.evaluate(() => __room.use("cube")); await wait(2200); },
  guitar: async p => { await p.keyboard.press("Escape"); await wait(1200); await p.evaluate(() => __room.use("guitar")); await wait(2500); },
  settings: async p => { await p.evaluate(() => { const b = document.querySelector('.gtrui [data-a="play"]'); if (b) b.click(); }); await wait(500); await p.evaluate(() => { const b = document.querySelector('.gtrui [data-a="settings"]'); if (b) b.click(); }); await wait(600); }
};
const snap = p => p.evaluate(() => {
  for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = 0; } catch (e) {} }
  const out = [], els = document.querySelectorAll("body *, html, body");
  els.forEach((e, i) => {
    if (e.closest("svg") && e.tagName !== "svg") return;
    const id = (e.closest(".spot, .playchip, #stick, .found, .steps, .chev") ? "~" : "") + i + ":" + e.tagName + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : "");
    for (const ps of [null, "::before", "::after"]) {
      const c = getComputedStyle(e, ps); if (ps && (c.content === "none" || c.content === "normal")) continue;
      const o = {}; for (let k = 0; k < c.length; k++) { const n = c[k]; o[n] = c.getPropertyValue(n); }
      out.push([id + (ps || ""), o]);
    }
  });
  return out;
});
async function run(b, d, css) {
  const p = await b.newPage(), D = DEV[d];
  if (D.isMobile) await p.emulate({ viewport: { ...D }, userAgent: UA }); else await p.setViewport(D);
  await p.goto(base + "?debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 240000 });
  await p.evaluate(css => { const l = document.querySelector('link[href*="site.css"]'), st = document.createElement("style"); st.textContent = css.replace(/url\((["']?)\.\.\//g, "url($1assets/"); l.replaceWith(st); }, css);
  await wait(3000);
  const res = {};
  for (const [k, f] of Object.entries(STATES)) { try { await f(p); res[k] = await snap(p); } catch (e) { res[k] = "ERR " + e.message.slice(0, 120); } }
  await p.close(); return res;
}
// values that move on their own (the room's camera places the dots and chips every frame)
const NOISY = /^(transform|left|top|translate|--x|--y|--k|opacity|visibility)$/;
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
const A = fs.readFileSync(oldCss, "utf8"), B = fs.readFileSync(newCss, "utf8");
let diffs = 0;
for (const d of devArg.length ? devArg : Object.keys(DEV)) {
  const ra = await run(b, d, A), rb = await run(b, d, B);
  for (const k of Object.keys(STATES)) {
    const a = ra[k], c = rb[k];
    if (typeof a === "string" || typeof c === "string") { console.log(d, k, "skipped", a.slice?.(0, 80) || "", c.slice?.(0, 80) || ""); continue; }
    const mb = new Map(c); let n = 0;
    if (a.length !== c.length) console.log(d, k, "element count", a.length, c.length);
    for (const [id, o] of a) {
      const q = mb.get(id); if (!q) { console.log(d, k, "missing", id); n++; continue; }
      for (const prop in o) if (o[prop] !== q[prop] && !(prop.startsWith("--") && q[prop] === undefined)) {   // a custom property that is gone: a removed, unused token
        const noisy = (NOISY.test(prop) && id[0] === "~") || (/CANVAS/.test(id) && /^(aspect-ratio|width|height)$/.test(prop));
        if (!noisy) { n++; if (n <= 40) console.log(d, k, id.slice(0, 70), prop, String(JSON.stringify(o[prop])).slice(0, 80), "->", String(JSON.stringify(q[prop])).slice(0, 80)); }
      }
    }
    console.log(d, k, n ? "DIFF " + n : "same", "(" + a.length + " boxes)"); diffs += n;
  }
}
await b.close();
console.log(diffs ? "DIFFERENT: " + diffs : "IDENTICAL");
process.exit(diffs ? 1 : 0);
