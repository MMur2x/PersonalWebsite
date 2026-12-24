// The details below the room (Experience, Projects, Skills, About & Leadership, Contact) at seven screen sizes.
//   node checks/sections-check.mjs <site url> --measure=<dir>   measures and saves screens (before/after a layout change)
//   node checks/sections-check.mjs <site url> [--sizes=1440x900,390x844]   the checks; exits 1 if any fails
// Measures, per size: how tall one whole project is (chooser to Previous/Next, "More details" closed) and About + one leadership
// card, in px and in screen heights; the empty areas over 160 x 160 px inside each section's content width; and what the fixed
// controls (the nav, the dock, the round arrow button, the social icons, the phone's project bar and sticky chooser) cover:
//   - a control when it is tabbed to (the page scrolls it into view; it must then be clear of all of them);
//   - a heading where a link lands on it (it must sit below the nav);
//   - the last lines of the page at the very end (they must be clear of the dock);
//   - each other, anywhere in Projects and About (fixed and sticky controls must never sit on one another).
// Checks (the new layout): the screenshot control directly under the photo; the button names; every leadership card's text
// starting with a bullet; the fit targets (a project within ~1.2 screens and About + a card within ~1.5 at 390 x 844, a project
// within ~1.15 at 1440 x 900 and 1920 x 1080); the phone menu's sub-links opening the right project, card and role; nothing
// covered (as above); no heading showing through the nav (a nav under 96% opaque while a heading passes under it).
import fs from "node:fs";
import path from "node:path";
import { launch, UA, wait } from "../lib/lib.mjs";

const args = process.argv.slice(2), base = args.find(a => !a.startsWith("--"));
const opt = k => (args.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const outDir = opt("measure"), measuring = !!outDir;
const ALL = ["1920x1080", "1440x900", "1280x800", "1024x768", "768x1024", "390x844", "360x780"];
const sizes = (opt("sizes") ? opt("sizes").split(",") : ALL).map(s => { const [w, h] = s.split("x").map(Number); return { w, h, id: s, touch: w < 900 }; });
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
if (measuring) fs.mkdirSync(outDir, { recursive: true });
const sep = base.includes("?") ? "&" : "?";

let fails = 0; const results = [];
// --append: add these sizes to the report already in the --measure folder (measure a few sizes per run, e.g. when memory is short)
if (measuring && args.includes("--append") && fs.existsSync(path.join(outDir, "report.json"))) {
  const done = new Set(sizes.map(s => s.id));
  results.push(...JSON.parse(fs.readFileSync(path.join(outDir, "report.json"), "utf8")).filter(r => !done.has(r.size)));
}
const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? "PASS " : "FAIL ") + name + (info !== undefined ? "  " + JSON.stringify(info).slice(0, 700) : "")); };

const b = await launch({ headless: true, gpu: true });
for (const s of sizes) {
  const p = await b.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  if (s.touch) await p.emulate({ viewport: { width: s.w, height: s.h, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: s.w >= 700 ? IPAD : UA.iphone });
  else await p.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 1 });
  if (s.touch && s.w >= 700) { const c = await p.createCDPSession(); await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }); }
  await p.goto(base + sep + "debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed"), { timeout: 240000 });
  await wait(1500);
  // everything that waits to be scrolled into view, shown at once (the measurements are of the laid-out page)
  await p.evaluate(() => { document.querySelectorAll("[data-reveal]").forEach(e => e.classList.add("is-in")); document.documentElement.style.scrollBehavior = "auto"; });
  const vh = s.h;
  await p.evaluate(() => {
    const W = window.__sc = {};
    W.vis = e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(e); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > .05 && !e.closest("[hidden],[inert],[aria-hidden='true']"); };
    W.union = els => { let t = 1e9, bt = -1e9; els.filter(Boolean).filter(W.vis).forEach(e => { const q = e.getBoundingClientRect(); t = Math.min(t, q.top); bt = Math.max(bt, q.bottom); }); return { top: t + scrollY, bottom: bt + scrollY, h: bt - t }; };
    W.label = e => (e.id ? "#" + e.id + " " : "") + (e.tagName || "").toLowerCase() + ' "' + (e.getAttribute("aria-label") || e.textContent || e.alt || "").trim().replace(/\s+/g, " ").slice(0, 36) + '"';
    W.fixed = () => {   // the fixed (and stuck sticky) controls on screen now, as boxes
      const out = [], add = (name, e) => { if (e && W.vis(e)) { const r = e.getBoundingClientRect(); out.push({ name, el: e, x: r.left, y: r.top, r: r.right, b: r.bottom }); } };
      add("nav", document.getElementById("nav"));
      document.querySelectorAll("#dock > *").forEach(e => add("dock " + (e.id || e.className.split(" ")[0]), e));
      add("arrow button", document.getElementById("chev"));
      document.querySelectorAll(".rail a").forEach(e => add("social " + e.getAttribute("aria-label"), e));
      add("project bar", document.getElementById("projbar"));
      const tabs = document.querySelector(".show__tabs");   // the phone chooser, while it is stuck under the nav
      if (tabs && innerWidth <= 980 && getComputedStyle(tabs).position === "sticky") { const r = tabs.getBoundingClientRect(), top = parseFloat(getComputedStyle(tabs).top); if (Math.abs(r.top - top) < 2) add("sticky chooser", tabs); }
      return out;
    };
    W.hit = (r, f) => Math.min(r.right, f.r) - Math.max(r.left, f.x) > 6 && Math.min(r.bottom, f.b) - Math.max(r.top, f.y) > 6;
    W.empty = sec => {   // the largest empty rectangles (over 160 x 160 px) inside the content width, from the section's top to its end
      const wrap = sec.querySelector(".wrap") || sec, wr = wrap.getBoundingClientRect(), sr = sec.getBoundingClientRect(), C = 16;
      const top = sr.top + (parseFloat(getComputedStyle(sec).paddingTop) || 0), x0 = wr.left, cols = Math.floor(wr.width / C), rows = Math.floor((sr.bottom - top) / C);
      if (cols < 1 || rows < 1) return [];
      const g = Array.from({ length: rows }, () => new Uint8Array(cols));
      const mark = r => { for (let y = Math.max(0, Math.floor((r.top - top) / C)); y < Math.min(rows, Math.ceil((r.bottom - top) / C)); y++) for (let x = Math.max(0, Math.floor((r.left - x0) / C)); x < Math.min(cols, Math.ceil((r.right - x0) / C)); x++) g[y][x] = 1; };
      for (const e of sec.querySelectorAll("*")) {
        if (!W.vis(e)) continue; const cs = getComputedStyle(e);
        const text = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
        const box = /^(IMG|SVG|BUTTON|A|INPUT|SUMMARY|CANVAS)$/i.test(e.tagName) || (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) && parseFloat(cs.backgroundColor.split(",")[3] || "1") > .05) || cs.backgroundImage !== "none" || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none");
        if (text || box) mark(e.getBoundingClientRect());
      }
      const found = [];
      for (let k = 0; k < 8; k++) {
        const hgt = new Uint16Array(cols); let best = { a: 0 };
        for (let y = 0; y < rows; y++) { for (let x = 0; x < cols; x++) hgt[x] = g[y][x] ? 0 : hgt[x] + 1;
          const st = []; for (let x = 0; x <= cols; x++) { const hh = x < cols ? hgt[x] : 0; let start = x;
            while (st.length && st[st.length - 1][1] >= hh) { const [sx, sh] = st.pop(); const a = sh * (x - sx); if (sh >= 10 && x - sx >= 10 && a > best.a) best = { a, x: sx, y: y - sh + 1, w: x - sx, h: sh }; start = sx; }
            st.push([start, hh]); } }
        if (!best.a) break; found.push({ w: best.w * C, h: best.h * C, x: Math.round(x0 + best.x * C), y: Math.round(top - sr.top + best.y * C) });
        for (let y = best.y; y < best.y + best.h; y++) for (let x = best.x; x < best.x + best.w; x++) g[y][x] = 1;
      }
      return found;
    };
    W.navTop = () => document.getElementById("nav").getBoundingClientRect().bottom;
  });
  const scrollTo = async y => { await p.evaluate(y => window.scrollTo(0, Math.max(0, y)), y); await wait(300); };
  const shot = async name => { if (measuring) await p.screenshot({ path: path.join(outDir, s.id + "-" + name + ".png") }); };
  const R = { size: s.id, sections: {}, projects: [], cards: [] };

  // the projects: one whole project (chooser to Previous/Next), each of the four
  for (let i = 0; i < 4; i++) {
    await p.evaluate(i => window.__showGo(i), i); await wait(800);
    const m = await p.evaluate(() => { const W = __sc, pp = document.querySelector(".pp.is-on");
      const u = W.union([document.querySelector(".show__tabs"), document.querySelector(".show__stage"), pp, document.querySelector(".shots"), document.querySelector(".show__nav"), ...document.querySelectorAll(".screens")]);
      const stage = document.querySelector(".show__stage").getBoundingClientRect(), row = document.querySelector(".shots__row"), sr = row && W.vis(row) ? row.getBoundingClientRect() : null;
      return { u, gap: sr ? Math.round(sr.top - stage.bottom) : null, centred: sr ? Math.round(Math.abs((sr.left + sr.right) / 2 - (stage.left + stage.right) / 2)) : null, nav: W.navTop() }; });
    await scrollTo(m.u.top - m.nav - 12); await shot("project-" + (i + 1));
    R.projects.push({ i, px: Math.round(m.u.h), screens: +(m.u.h / vh).toFixed(2), shotsGap: m.gap, shotsOffCentre: m.centred });
  }
  // About + one leadership card, each of the six
  for (let i = 0; i < 6; i++) {
    await p.evaluate(i => { if (window.__deckGo) { window.__deckGo(i); return; }
      let guard = 0; while (guard++ < 12 && [...document.querySelectorAll(".deck__card")].findIndex(c => c.getAttribute("aria-hidden") === "false") !== i) document.getElementById("deckNext").click();
    }, i); await wait(1000);
    const m = await p.evaluate(() => ({ u: __sc.union([document.querySelector("#about .head"), document.querySelector(".about__me"), document.querySelector(".deck-wrap")]), nav: __sc.navTop() }));
    await scrollTo(m.u.top - m.nav - 12); await shot("about-card-" + (i + 1));
    R.cards.push({ i, px: Math.round(m.u.h), screens: +(m.u.h / vh).toFixed(2) });
  }
  await p.evaluate(() => { window.__showGo(0); if (window.__deckGo) window.__deckGo(0); }); await wait(600);

  // every section: its empty areas; its heading where a link lands (below the nav?); the nav's opacity as a heading passes under
  for (const id of ["work", "projects", "skills", "about", "contact"]) {
    await p.evaluate(id => document.getElementById(id).scrollIntoView({ block: "start" }), id); await wait(500);
    await shot("section-" + id);
    const gap = await p.evaluate(id => Math.round(document.querySelector("#" + id + " h2").getBoundingClientRect().top - document.getElementById("nav").getBoundingClientRect().bottom), id);
    const hy = await p.evaluate(id => document.querySelector("#" + id + " h2").getBoundingClientRect().top + scrollY, id);
    await scrollTo(hy - 30);
    const navAlpha = await p.evaluate(() => { const c = getComputedStyle(document.getElementById("nav")).backgroundColor.match(/[\d.]+/g); return c ? +(c[3] ?? 1) : 1; });
    const empty = await p.evaluate(id => __sc.empty(document.getElementById(id)), id);
    R.sections[id] = { landingGap: gap, navAlpha, empty };
  }
  // fixed and sticky controls on one another, at steps through Projects and About
  R.stacked = await p.evaluate(async () => {
    const W = __sc, out = new Set(), w = () => new Promise(r => setTimeout(r, 200));
    for (const id of ["projects", "about"]) { const s = document.getElementById(id), top = s.getBoundingClientRect().top + scrollY, end = top + s.offsetHeight;
      for (let y = top - innerHeight / 2; y < end; y += innerHeight / 3) { window.scrollTo(0, y); await w(); await w();
        // a sticky element counts while it is stuck (at its offset): before that it scrolls with the page like the rest
        const sticky = [...document.querySelectorAll(".show__tabs, .show__mid, .show__nav, .jobs__index")].filter(e => W.vis(e) && getComputedStyle(e).position === "sticky" && Math.abs(e.getBoundingClientRect().top - parseFloat(getComputedStyle(e).top)) < 2);
        const items = W.fixed().concat(sticky.map(e => { const r = e.getBoundingClientRect(); return { name: "sticky " + e.className.split(" ")[0], el: e, x: r.left, y: r.top, r: r.right, b: r.bottom }; }));
        for (let a = 0; a < items.length; a++) for (let c = a + 1; c < items.length; c++) { const A = items[a], B = items[c];
          if (A.el === B.el || A.el.contains(B.el) || B.el.contains(A.el) || A.name === "nav" || B.name === "nav") continue;
          if (W.hit({ left: A.x, top: A.y, right: A.r, bottom: A.b }, B)) out.add(A.name + " / " + B.name + " in " + id); } } }
    return [...out];
  });
  // the very end of the page: its last lines clear of the dock and the arrow button
  R.atEnd = await p.evaluate(async () => { window.scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 500));
    const W = __sc, F = W.fixed().filter(f => f.name !== "nav"), hits = [];
    for (const e of document.querySelectorAll(".foot > *")) { if (!W.vis(e)) continue; const r = e.getBoundingClientRect(); for (const f of F) if (W.hit(r, f)) hits.push(f.name + " covers " + W.label(e)); }
    return [...new Set(hits)]; });
  // tabbing: every control in the details, focused (the browser scrolls it into view): clear of the fixed controls?
  R.tabbing = await p.evaluate(async () => {
    const W = __sc, out = [], els = [...document.querySelectorAll("#after a[href], #after button, #after summary")].filter(e => W.vis(e));
    for (const e of els) { e.focus(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const r = e.getBoundingClientRect(); for (const f of W.fixed()) { if (f.el.contains(e)) continue; if (W.hit(r, f)) out.push(f.name + " covers " + W.label(e)); } }
    document.activeElement.blur(); return [...new Set(out)];
  });
  R.errors = errs;
  results.push(R);

  if (!measuring) {   // ---- the checks
    const T = s.id;
    const labels = await p.evaluate(() => ({ prev: document.getElementById("showPrev")?.textContent.trim(), next: document.getElementById("showNext")?.textContent.trim(), cprev: document.getElementById("deckPrev")?.textContent.trim(), cnext: document.getElementById("deckNext")?.textContent.trim(),
      names: ["showPrev", "showNext", "deckPrev", "deckNext"].map(id => { const e = document.getElementById(id); return !!e && !e.hasAttribute("aria-label") && !e.querySelector(".sr-only"); }),
      bullets: [...document.querySelectorAll(".deck__card")].map(c => { const h = c.querySelector(".card__org"); const n = h && h.nextElementSibling; return !!(n && n.matches("ul") && n.firstElementChild && n.firstElementChild.matches("li")); }) }));
    ok(`${T}: "Previous Project" / "Next Project", "Previous card" / "Next card", the visible text is the name`, labels.prev === "Previous Project" && labels.next === "Next Project" && labels.cprev === "Previous card" && labels.cnext === "Next card" && labels.names.every(Boolean), labels);
    ok(`${T}: every leadership card's text starts with a bullet`, labels.bullets.length === 6 && labels.bullets.every(Boolean), labels.bullets);
    ok(`${T}: the screenshot control sits 8-24 px under the photo, centred on it (projects 1-3)`, R.projects.slice(0, 3).every(x => x.shotsGap !== null && x.shotsGap >= 8 && x.shotsGap <= 24 && x.shotsOffCentre <= 4), R.projects.map(x => [x.shotsGap, x.shotsOffCentre]));
    ok(`${T}: QR Code Generator: no arrows (its line only)`, R.projects[3].shotsGap === null, R.projects[3]);
    if (s.w === 390) {
      ok(`${T}: each project within ~1.2 screens ("More details" closed)`, R.projects.every(x => x.screens <= 1.25), R.projects.map(x => x.screens));
      ok(`${T}: About + one leadership card within ~1.5 screens`, R.cards.every(x => x.screens <= 1.55), R.cards.map(x => x.screens));
    }
    if (s.w >= 1440) ok(`${T}: a whole project in about one screen`, R.projects.every(x => x.screens <= 1.15), R.projects.map(x => x.screens));
    const lands = Object.entries(R.sections).filter(([, v]) => v.landingGap < 4).map(([k, v]) => k + " " + v.landingGap + " px");
    ok(`${T}: a link lands with the heading below the nav`, lands.length === 0, lands);
    ok(`${T}: the nav is solid where headings pass under it (96%+)`, Object.values(R.sections).every(v => v.navAlpha >= .96), Object.fromEntries(Object.entries(R.sections).map(([k, v]) => [k, v.navAlpha])));
    ok(`${T}: no fixed or sticky control sits on another (Projects, About)`, R.stacked.length === 0, R.stacked);
    ok(`${T}: the end of the page is clear of the dock and the arrow button`, R.atEnd.length === 0, R.atEnd);
    ok(`${T}: nothing covered when tabbed to`, R.tabbing.length === 0, R.tabbing);
    if (s.w <= 980) {   // the phone menu
      const m = await p.evaluate(async () => {
        const out = [], btn = document.getElementById("navMenu"), W = () => new Promise(r => setTimeout(r, 900));
        const at = () => { const w = document.getElementById("work"); window.scrollTo(0, w.getBoundingClientRect().top + scrollY + 200); };
        at(); await W(); const here = document.getElementById("navHere");
        if (!here || here.hidden || !/^Experience/.test(here.textContent)) out.push("you-are-here: " + (here && !here.hidden ? here.textContent : "hidden"));
        for (const [sel, test] of [["[data-proj='2']", () => document.querySelector(".pp.is-on")?.id === "pp-2" && Math.abs(document.getElementById("show").getBoundingClientRect().top - 80) < 60],
                                   ["[data-card='3']", () => document.querySelectorAll(".deck__card")[3].getAttribute("aria-hidden") === "false"],
                                   ["a[href='#exp-rsm']", () => { const r = document.getElementById("exp-rsm").getBoundingClientRect(); return r.top < innerHeight / 2 && r.bottom > innerHeight / 2; }]]) {
          at(); await W(); btn.click(); await W();
          if (!document.documentElement.classList.contains("menu-open")) out.push(sel + ": the page behind still scrolls");
          const a = document.querySelector("#navLinks " + sel); if (!a || !a.getClientRects().length) { out.push(sel + ": missing"); btn.click(); continue; }
          const rr = a.getBoundingClientRect(); if (rr.height < 47.5) out.push(sel + ": row " + rr.height + " px");
          a.click(); await W(); await W(); if (!test()) out.push(sel + ": wrong place"); if (document.getElementById("nav").classList.contains("is-menu")) out.push(sel + ": menu still open");
        }
        // Tab stays inside; Esc closes and hands focus back to the button
        at(); await W(); btn.click(); await W(); for (let i = 0; i < 40; i++) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
        if (!document.getElementById("nav").contains(document.activeElement)) out.push("focus left the menu");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await W();
        if (document.activeElement !== btn) out.push("Esc: focus not back on the button");
        return out;
      });
      ok(`${T}: the menu: you-are-here, sub-links open the right project / card / role, 48 px rows, no scroll behind, focus kept and returned`, m.length === 0, m);
    }
    ok(`${T}: no page errors`, errs.length === 0, errs);
  }
  await p.close();
}
await b.close();

if (measuring) {   // ---- the report
  const L = ["# Sections: measurements", "", "Generated by `checks/sections-check.mjs --measure`. Screens are viewport screenshots in this folder (`<size>-project-N.png`, `<size>-about-card-N.png`, `<size>-section-<id>.png`).", ""];
  L.push("## One whole project (chooser to Previous/Next), and About + one leadership card", "", "| Size | Projects 1-4 (px / screens) | About + card 1-6 (px / screens) |", "|---|---|---|");
  for (const r of results) L.push(`| ${r.size} | ${r.projects.map(x => x.px + " / " + x.screens).join("; ")} | ${r.cards.map(x => x.px + " / " + x.screens).join("; ")} |`);
  L.push("", "## Empty areas over 160 x 160 px inside the content width (w x h at x, y from the section's top)", "");
  for (const r of results) for (const [k, v] of Object.entries(r.sections)) if (v.empty.length) L.push(`- ${r.size} ${k}: ` + v.empty.map(e => `${e.w}x${e.h} at ${e.x},${e.y}`).join("; "));
  L.push("", "## Fixed controls", "", "Heading below the nav where a link lands (gap in px), the nav's opacity, fixed or sticky controls on one another, the end of the page, and what covers a control when it is tabbed to.", "");
  for (const r of results) {
    L.push(`- ${r.size} landing gaps: ` + Object.entries(r.sections).map(([k, v]) => k + " " + v.landingGap).join(", ") + `; nav opacity ${Object.values(r.sections)[0].navAlpha}`);
    if (r.stacked.length) L.push(`- ${r.size} on one another: ` + r.stacked.join("; "));
    if (r.atEnd.length) L.push(`- ${r.size} end of the page: ` + r.atEnd.join("; "));
    if (r.tabbing.length) L.push(`- ${r.size} tabbing (${r.tabbing.length}): ` + r.tabbing.join("; "));
    if (r.errors.length) L.push(`- ${r.size} page errors: ` + r.errors.join("; "));
  }
  fs.writeFileSync(path.join(outDir, "report.md"), L.join("\n") + "\n"); fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(results, null, 1));
  console.log("wrote " + path.join(outDir, "report.md"));
} else { console.log(fails ? fails + " FAILED" : "ALL PASSED"); process.exitCode = fails ? 1 : 0; }
