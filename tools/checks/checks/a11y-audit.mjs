// Accessibility audit of every state (ux-ui-agent-skills a11y-audit + scroll-craft's verify checklist):
//   axe-core (WCAG 2.0/2.1/2.2 A and AA, plus best practices: roles, landmarks, names) on each state;
//   contrast of text over the live room measured on the composited page (scroll-craft: hide the text, shoot the same frame, grade the
//     ink against the extreme of the background under it on the ink's own side), across the tour by night and by day;
//   tap-target size (WCAG 2.5.8: 24 px, with the spacing exception; 44 px reported as advice on touch);
//   keyboard: Tab order through the page, every stop visible and not hidden under the fixed bar (2.4.7, 2.4.11);
//   reduced motion: endless animations left running;
//   phone headlines: words never broken mid-word and nothing running off the screen.
//   node checks/a11y-audit.mjs <url> <out.json> [--dev=desktop,phone] [--shots=<dir>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { chromium, EDGE, PHONE, DESKTOP, wait } from "../lib/pw.mjs";

const [url, out] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const devs = (opt("dev") || "desktop,phone").split(","), shots = opt("shots"), only = opt("only");
if (shots) fs.mkdirSync(shots, { recursive: true });
const AXE = fs.readFileSync(path.join(process.env.PW_HOME || path.join(os.homedir(), ".claude/skill-repos/web-tools"), "node_modules/axe-core/axe.min.js"), "utf8");
const browser = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
const report = { url, when: new Date().toISOString(), devices: {} };

const lin = c => (c /= 255) <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
const relL = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);

async function audit(dev) {
  const D = dev === "phone" ? PHONE : DESKTOP, R = report.devices[dev] = { states: {}, contrast: [], targets: [], keyboard: {}, motion: {}, headlines: [] };
  const ctx = await browser.newContext({ ...D }), p = await ctx.newPage();
  const ev = (f, a) => p.evaluate(f, a);
  await p.goto(url + "?debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), null, { timeout: 240000 });
  await wait(1500); await p.addScriptTag({ content: AXE });
  const axe = async (state) => {
    const r = await ev(async () => { const res = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations", "incomplete"] });
      const f = v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, where: v.nodes.slice(0, 4).map(n => n.target.join(" ") + (n.any[0] && n.any[0].data && n.any[0].data.contrastRatio ? " (" + n.any[0].data.contrastRatio + ":1 " + n.any[0].data.fgColor + " on " + n.any[0].data.bgColor + ")" : "")) });
      return { violations: res.violations.map(f), incompleteContrast: (res.incomplete.find(v => v.id === "color-contrast") || { nodes: [] }).nodes.length }; });
    R.states[state] = r; if (shots) await p.screenshot({ path: path.join(shots, `${dev}-${state}.png`) });
    console.log(dev, state, r.violations.map(v => `${v.id}(${v.impact},${v.n})`).join(" ") || "no axe violations");
  };
  const toStop = n => ev(n => { const max = document.getElementById("film").offsetHeight - innerHeight; scrollTo(0, Room.stops[n] * max); }, n);

  // composited contrast of the text over the room, at each stop, night and day (not the stop dots: their labels show only on hover/focus, on their own dark pill)
  async function overRoom(label) {
    const items = await ev(() => {
      const out = [], vis = el => { const s = getComputedStyle(el); return s.visibility !== "hidden" && +s.opacity > .85 && s.display !== "none"; };
      for (const el of document.querySelectorAll(".fx.is-live h1, .fx.is-live h2, .fx.is-live p, .fx.is-live li, .fx.is-live .eyebrow, .fx.is-live a, .fx.is-live button, .layer--hero h1, .layer--hero p, #chev, .hud, .found")) {
        if (!vis(el)) continue; let a = el, o = 1; while (a && a !== document.body) { o *= +getComputedStyle(a).opacity; a = a.parentElement; } if (o < .85) continue;
        const b = el.getBoundingClientRect(); if (b.width < 4 || b.height < 4 || b.bottom < 0 || b.top > innerHeight) continue;
        const s = getComputedStyle(el), m = /rgba?\(([^)]+)\)/.exec(s.color); const c = m[1].split(/[ ,]+/).map(Number);
        out.push({ sel: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/)[0] : ""), text: (el.textContent || "").trim().slice(0, 40), color: c.slice(0, 3), x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(innerWidth, b.right) - Math.max(0, b.left), h: Math.min(innerHeight, b.bottom) - Math.max(0, b.top), size: parseFloat(s.fontSize), weight: +s.fontWeight });
      }
      return out;
    });
    if (!items.length) return;
    await ev(() => { const st = document.createElement("style"); st.id = "__hide"; st.textContent = "*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important} svg{opacity:0!important}"; document.head.appendChild(st); });
    await wait(250); const png = await p.screenshot(); await ev(() => document.getElementById("__hide").remove());
    const img = sharp(png), meta = await img.metadata(), raw = await img.raw().toBuffer(), sc = meta.width / (await ev(() => innerWidth));
    for (const it of items) {
      let sum = 0, n = 0; const Ls = [];
      for (let y = Math.floor(it.y * sc); y < Math.min(meta.height, (it.y + it.h) * sc); y += 2) for (let x = Math.floor(it.x * sc); x < Math.min(meta.width, (it.x + it.w) * sc); x += 2) {
        const i = (y * meta.width + x) * meta.channels, L = relL([raw[i], raw[i + 1], raw[i + 2]]); Ls.push(L); sum += L; n++; }
      if (!n) continue;
      Ls.sort((a, b) => a - b); const lo = Ls[Math.floor(n * .05)], hi = Ls[Math.min(n - 1, Math.floor(n * .95))];   // the 5th / 95th percentile: one bulb or highlight in the box does not decide it
      const ink = relL(it.color), mean = sum / n, worst = ink > mean ? ratio(ink, hi) : ratio(ink, lo), large = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700), need = large ? 3 : 4.5;
      R.contrast.push({ when: label, sel: it.sel, text: it.text, worst: +worst.toFixed(2), atMean: +ratio(ink, mean).toFixed(2), need, pass: worst >= need });
    }
  }

  if (!only) await axe("landing");
  for (const [clock, label] of [[23, "night"], [13, "day"]]) {
    await ev(h => Room.time(h), clock); await wait(1200);
    for (let n = 0; n < 5; n++) { await toStop(n); await wait(1800); await overRoom(`${label} stop ${n}`); if (label === "night" && !only) await axe("stop-" + n); }
  }
  await ev(() => Room.time(null)); await toStop(0); await wait(1200);
  if (only === "contrast") { await ctx.close(); return; }

  // headlines on the phone: no word broken across lines, nothing wider than the screen
  R.headlines = await ev(() => [...document.querySelectorAll("h1, h2, h3")].filter(h => h.getClientRects().length).map(h => { const r = h.getBoundingClientRect(), s = getComputedStyle(h);
    const range = document.createRange(); range.selectNodeContents(h); const lines = new Set([...range.getClientRects()].map(q => Math.round(q.top)));
    return { text: h.textContent.trim().slice(0, 50), overflow: h.scrollWidth > h.clientWidth + 1 || r.right > innerWidth + 1, hyphens: s.hyphens, wordBreak: s.wordBreak + "/" + s.overflowWrap, lines: lines.size }; }).filter(h => h.overflow || h.wordBreak.includes("break-all")));

  // a drawer (hotspot), the résumé, the reward card
  const k0 = await ev(() => document.querySelector(".spot").getAttribute("data-spot"));
  await toStop(await ev(k => Room.home(k), k0)); await wait(1400); await ev(k => document.querySelector('.spot[data-spot="' + k + '"]').click(), k0); await wait(900); await axe("drawer");
  await ev(() => document.getElementById("drawerClose").click()); await wait(500);
  await ev(() => document.querySelector("[data-resume]").click()); await wait(1200); await axe("resume"); await p.keyboard.press("Escape"); await wait(600);
  await ev(() => { const r = document.getElementById("reward"); r.hidden = false; r.classList.add("is-on"); }); await wait(600); await axe("reward");
  await ev(() => { const r = document.getElementById("reward"); r.classList.remove("is-on"); r.hidden = true; });
  // the details below the tour
  await ev(() => document.getElementById("work").scrollIntoView()); await wait(1200); await axe("details");
  await ev(() => document.getElementById("contact").scrollIntoView()); await wait(2500);   // smooth scroll, then the deck card fades in await axe("contact");
  // walk HUD, cube, guitar
  await ev(() => scrollTo(0, 0)); await wait(900); await ev(() => document.querySelector("[data-explore]").click()); await wait(1500); await axe("walk-hud");
  const walkTo = k => ev(k => { const c = __room.uses[k].center; let best = null;
    for (const r of [1.2, 1.0, .85, .7]) { for (let a = 0; a < 6.28; a += .1) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, q = __room.collide(x, z); if (Math.hypot(q[0] - x, q[2] - z) < 1e-6) { const d = Math.hypot(x - 3.4, z - 2.9); if (!best || d < best[2]) best = [x, z, d]; } } if (best) break; }
    const dx = c.x - best[0], dz = c.z - best[1], d = Math.hypot(dx, dz); __room.place(best[0], best[1], Math.atan2(dx, -dz), -Math.atan2(1.6 - c.y, d)); }, k);
  await walkTo("cube"); await wait(1500); await ev(() => __room.use("cube")); await wait(2500); await axe("cube-how");
  await ev(() => { const b = document.querySelector('.cubeui [data-intro] [data-act="play"]'); if (b) b.click(); }); await wait(600); await axe("cube"); await p.keyboard.press("Escape"); await wait(2200);
  await walkTo("guitar"); await wait(1500); await ev(() => __room.use("guitar")); await wait(3000); await axe("guitar-how");
  await ev(() => document.querySelector('.gtrui [data-a="play"]').click()); await wait(700); await axe("guitar-menu");
  await ev(() => { const b = document.querySelector('.gtrui [data-a="settings"]'); if (b) b.click(); }); await wait(700); await axe("guitar-settings");
  await ev(() => { const b = document.querySelector('.gtrui [data-a="back"]') || document.querySelector('.gtrui [data-a="close"]'); if (b) b.click(); }); await wait(500);
  await ev(() => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(0, "normal"); }); await wait(4000); await axe("guitar-song");
  await p.keyboard.press("Escape"); await wait(2500); await ev(() => document.getElementById("exploreExit").click()); await wait(1200);

  // tap targets in the main states (landing, a drawer open, walk HUD)
  const targets = async state => { const t = await ev(() => {
    const els = [...document.querySelectorAll("a[href], button, input, select, textarea, [role=button], [role=tab], [role=link], [tabindex]:not([tabindex='-1'])")].filter(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return r.width && r.height && s.visibility !== "hidden" && s.pointerEvents !== "none" && !e.disabled && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && !e.closest("[inert]"); });
    const box = els.map(e => { const r = e.getBoundingClientRect(); return { e, r, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
    return box.filter(b => b.r.width < 24 || b.r.height < 24 || b.r.width < 44 || b.r.height < 44).map(b => {
      const inline = getComputedStyle(b.e).display === "inline" && /\S/.test((b.e.parentElement || {}).textContent || "");
      const spaced = box.every(o => o === b || Math.hypot(o.cx - b.cx, o.cy - b.cy) >= 24);
      const lab = b.e.getAttribute("aria-label") || b.e.textContent.trim().slice(0, 30) || b.e.className;
      return { el: b.e.tagName.toLowerCase() + (b.e.id ? "#" + b.e.id : "") + "." + String(b.e.className).split(" ")[0], label: lab, w: Math.round(b.r.width), h: Math.round(b.r.height), under24: (b.r.width < 24 || b.r.height < 24) && !inline && !spaced, under44: b.r.width < 44 || b.r.height < 44 };
    }); }); R.targets.push(...t.map(x => ({ state, ...x }))); };
  await ev(() => scrollTo(0, 0)); await wait(800); await targets("landing");
  await ev(() => document.querySelector("[data-explore]").click()); await wait(1500); await targets("walk-hud"); await ev(() => document.getElementById("exploreExit").click()); await wait(1000);

  // keyboard: Tab through the page from the top
  await ev(() => { scrollTo(0, 0); document.activeElement && document.activeElement.blur(); }); await wait(800);
  const seq = [];
  for (let i = 0; i < 70; i++) {
    await p.keyboard.press("Tab"); await wait(120);
    const f = await ev(() => { const e = document.activeElement; if (!e || e === document.body) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e), nav = document.getElementById("nav").getBoundingClientRect();
      const drawn = x => { const c = getComputedStyle(x); return (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0) || (c.boxShadow && c.boxShadow !== "none"); };
      const ring = drawn(e) || [...e.children].some(drawn);   // the hotspot dots draw their ring on the inner <i>
      const hidden = r.bottom <= 0 || r.top >= innerHeight || r.width === 0;
      const top = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      const underNav = !e.closest("#nav") && !!top && !!top.closest("#nav") && !e.contains(top);   // the focused control is actually covered by the bar
      return { el: e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : ""), name: (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 28), ring, hidden, underNav }; });
    if (!f) continue; seq.push(f);
  }
  R.keyboard = { stops: seq.length, noRing: seq.filter(s => !s.ring).map(s => s.el + " " + s.name), offscreen: seq.filter(s => s.hidden).map(s => s.el + " " + s.name), underFixedBar: seq.filter(s => s.underNav).map(s => s.el + " " + s.name), order: seq.slice(0, 40).map(s => s.name || s.el) };
  await ctx.close();

  // reduced motion: endless or long animations still running
  const rctx = await browser.newContext({ ...D, reducedMotion: "reduce" }), q = await rctx.newPage();
  await q.goto(url, { waitUntil: "load" }); await q.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 240000 }); await wait(2500);
  R.motion = await q.evaluate(() => ({ calm: document.documentElement.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches,
    running: document.getAnimations().filter(a => a.playState === "running" && (a.effect.getTiming().iterations === Infinity || a.effect.getTiming().duration > 1000)).map(a => (a.animationName || a.transitionProperty || "anim") + " on " + (a.effect.target && (a.effect.target.id || a.effect.target.className || a.effect.target.tagName))) }));
  await rctx.close();
}
for (const d of devs) await audit(d);
fs.writeFileSync(out, JSON.stringify(report, null, 1));
await browser.close();
for (const [d, R] of Object.entries(report.devices)) {
  const v = {}; for (const s of Object.values(R.states)) for (const x of s.violations) v[x.id] = (v[x.id] || 0) + x.n;
  console.log(`\n== ${d}: axe violations by rule (nodes over all states):`, JSON.stringify(v));
  console.log(`   text over the room below its contrast need: ${R.contrast.filter(c => !c.pass).length} of ${R.contrast.length}`, JSON.stringify(R.contrast.filter(c => !c.pass).slice(0, 8)));
  if (!R.keyboard.order) continue;
  console.log(`   targets under 24 px: ${R.targets.filter(t => t.under24).length}; under 44 px: ${R.targets.filter(t => t.under44).length}`, JSON.stringify(R.targets.filter(t => t.under24).slice(0, 6)));
  console.log(`   keyboard: ${R.keyboard.stops} Tab stops; no visible ring: ${R.keyboard.noRing.length}; off-screen: ${R.keyboard.offscreen.length}; under the fixed bar: ${R.keyboard.underFixedBar.length}`);
  console.log(`   reduced motion: still running:`, JSON.stringify(R.motion.running));
  console.log(`   headlines that overflow or break words:`, JSON.stringify(R.headlines));
}
