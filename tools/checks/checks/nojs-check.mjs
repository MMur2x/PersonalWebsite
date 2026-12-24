// The page with JavaScript switched off, and the 404 page, on a GitHub-Pages-like server:
//   node checks/nojs-check.mjs <site root url, e.g. http://localhost:8790/PersonalWebsite/> [shotsDir]
// Every section (work, projects, skills, about, contact) must be on screen and readable: nothing left hidden by the
// js class, data-reveal, [hidden] panels or stacked cards; the <noscript> note shows the still and links to each section.
import { launch } from "../lib/lib.mjs";
const [base, shots] = process.argv.slice(2);
const b = await launch({ headless: true });
const R = [], ok = (name, pass, info = "") => { R.push(pass); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + JSON.stringify(info) : "")); };
for (const vp of [{ width: 1440, height: 900, name: "desktop" }, { width: 390, height: 844, name: "phone", mobile: true }]) {
  const p = await b.newPage(); await p.setJavaScriptEnabled(false);
  await p.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
  const bad = []; p.on("requestfailed", r => bad.push(r.url()));
  await p.goto(base, { waitUntil: "load" });
  // evaluate() still runs (DevTools), even with page scripts off
  const r = await p.evaluate(() => {
    const vis = el => { if (!el) return false; const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < .5) return false; let e = el.parentElement; while (e) { const c = getComputedStyle(e); if (c.display === "none" || c.visibility === "hidden" || +c.opacity < .5) return false; e = e.parentElement; } const rc = el.getBoundingClientRect(); return rc.width > 0 && rc.height > 0; };
    const out = {};
    for (const id of ["work", "projects", "skills", "about", "contact"]) {
      const s = document.getElementById(id), texts = [...s.querySelectorAll("h2, h3, p, li, dd, .tag")].filter(x => x.textContent.trim() && !x.closest("nav, .lead-index"));
      // (not the in-page indexes, the roles beside Experience and the leadership 01-06: they repeat the cards' own titles and
      // dates, and are left out without JS, where their buttons would do nothing, and on narrow screens)
      const hidden = texts.filter(x => !vis(x)).map(x => x.textContent.trim().slice(0, 40));
      out[id] = { n: texts.length, hidden: hidden.slice(0, 5), nHidden: hidden.length };
    }
    const cards = [...document.querySelectorAll(".deck__card")].map(c => c.getBoundingClientRect().top), pps = [...document.querySelectorAll(".pp")].filter(vis).length;
    const ns = document.querySelector(".nojs");
    return { out, overlap: new Set(cards.map(Math.round)).size !== cards.length, pps, nojs: !!ns && vis(ns), nojsText: ns ? ns.textContent.replace(/\s+/g, " ").trim() : "", nojsLinks: ns ? [...ns.querySelectorAll("a")].map(a => a.getAttribute("href")) : [], img: ns ? ns.querySelector("img").complete && ns.querySelector("img").naturalWidth > 0 : false,
      hero: vis(document.getElementById("hero-h")), lede: vis(document.querySelector(".layer--hero .lede")) };
  });
  for (const [id, v] of Object.entries(r.out)) ok(`${vp.name}: #${id} fully readable without JS`, v.n > 0 && v.nHidden === 0, v);
  ok(`${vp.name}: all four projects and every leadership card are shown, not stacked`, r.pps === 4 && !r.overlap, { pps: r.pps, overlap: r.overlap });
  ok(`${vp.name}: the hero is readable`, r.hero && r.lede);
  ok(`${vp.name}: <noscript> note: the still, the message, links to each section`, r.nojs && r.img && /The 3D room needs JavaScript\. Everything else is below\./.test(r.nojsText) && ["#work", "#projects", "#skills", "#about", "#contact"].every(h => r.nojsLinks.includes(h)), { text: r.nojsText.slice(0, 80), links: r.nojsLinks });
  ok(`${vp.name}: nothing failed to load`, bad.length === 0, bad);
  if (shots) await p.screenshot({ path: `${shots}/nojs-${vp.name}.png`, fullPage: true });
  await p.close();
}
// 404: an address that does not exist, at depth
const p = await b.newPage(); await p.setViewport({ width: 1200, height: 800 });
const bad = []; p.on("requestfailed", r => bad.push(r.url())); p.on("response", r => { if (r.status() >= 400 && !/no-such|deeper/.test(r.url())) bad.push(r.status() + " " + r.url()); });
const res = await p.goto(base + "no-such-room/deeper/page", { waitUntil: "load" });
const f = await p.evaluate(() => ({ title: document.title, h1: document.querySelector("h1").textContent, home: document.querySelector("a.key").getAttribute("href"), font: document.fonts.check("800 40px Inter"), icon: document.querySelector('link[rel="icon"]').href, bg: getComputedStyle(document.body).backgroundImage.slice(0, 80) }));
ok("404: status 404, 'Wrong room.', link home, Inter, favicon, all assets load at depth", res.status() === 404 && f.h1 === "Wrong room." && f.home === "/PersonalWebsite/" && f.font && /favicon\.svg$/.test(f.icon) && bad.length === 0, { status: res.status(), ...f, bad });
if (shots) await p.screenshot({ path: `${shots}/404.png` });
await p.click("a.key"); await p.waitForNavigation({ waitUntil: "domcontentloaded" }).catch(() => {});
ok("404: the link goes home", /\/PersonalWebsite\/$/.test(p.url()), p.url());
await b.close();
const fail = R.filter(x => !x).length; console.log(`\n${R.length - fail} of ${R.length} checks passed`); process.exit(fail ? 1 : 0);
