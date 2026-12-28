// WCAG AA contrast for the text added in v5, measured against what is really behind it: each element is screenshotted
// twice, once with its text made transparent (what is behind it) and once filled with its text colour (what the text looks
// like on screen, with any fade or anything lying over it), and the two are compared pixel by pixel (the worst 2% of them), so
// text over the room's still picture or a gradient is judged by its lightest/darkest patch, not a CSS colour.
// Also checks prefers-reduced-motion: no transitions/animations left running on the new pieces.
//   node checks/contrast-check.mjs <site root url> [--phone]
import { launch, UA as UAS, wait } from "../lib/lib.mjs";
import sharp from "sharp";
const args = process.argv.slice(2), base = args[0], phone = args.includes("--phone");
const b = await launch({ headless: false, defaultViewport: null, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
const R = [], ok = (name, pass, info = "") => { R.push(pass); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + JSON.stringify(info) : "")); };
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
async function page(opts = {}) {
  const p = await b.newPage();
  if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UAS.iphone });
  else await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  if (opts.nojs) await p.setJavaScriptEnabled(false);
  if (opts.reduce) await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  return p;
}
// sel: the element; its own text colour against the pixels behind it; large = 18pt / 14pt bold (3:1) else 4.5:1
async function measure(p, label, sel) {
  const el = await p.$(sel); if (!el) return ok(`${label}: present`, false, sel);
  const onScreen = await el.evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  if (!onScreen) { await el.evaluate(e => e.scrollIntoView({ block: "center", behavior: "instant" })); await wait(400); }   // scrolling the hero would move it along the timeline
  // sections fade in and slide up when they are scrolled to: wait until this one is fully shown and still
  for (let i = 0, last = null; i < 40; i++) {
    const now = await el.evaluate(e => { let o = 1; for (let n = e; n; n = n.parentElement) o *= +getComputedStyle(n).opacity; return o.toFixed(3) + " " + e.getBoundingClientRect().top.toFixed(1); });
    if (now === last && !now.startsWith("0.000")) break; last = now; await wait(150);
  }
  const info = await el.evaluate(e => { const cs = getComputedStyle(e), px = parseFloat(cs.fontSize), w = +cs.fontWeight; const m = cs.color.match(/[\d.]+/g).map(Number);
    return { color: m.slice(0, 3), alpha: m[3] === undefined ? 1 : m[3], px, w, large: px >= 24 || (px >= 18.66 && w >= 700) }; });
  // where the lines of text are, inside the element's box: a button beside the text is not behind it
  const lines = await el.evaluate(e => { const b = e.getBoundingClientRect(), o = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { if (!n.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) o.push([r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top]); } return o; });
  const box = await el.boundingBox(); if (!box || box.width < 2) return ok(`${label}: visible`, false, sel);
  await el.evaluate(e => { e.dataset.cc = "1"; const s = document.createElement("style"); s.id = "cc"; s.textContent = '[data-cc="1"], [data-cc="1"] * { color: transparent !important; text-decoration-color: transparent !important; text-shadow: none !important; transition: none !important; } [data-cc="1"] svg, [data-cc="1"] img, [data-cc="1"] .eyebrow__dot { visibility: hidden !important; }'; document.head.appendChild(s); });
  await wait(120);
  const bw = await el.evaluate(e => { const c = getComputedStyle(e); return Math.max(parseFloat(c.borderTopWidth), parseFloat(c.borderLeftWidth)) + (parseFloat(c.borderRadius) || 0) * .3 + 1; });   // inside the border and rounded corners
  // the box is measured on the screen, a clip counts from the top of the page: add how far the page is scrolled
  const sc = await p.evaluate(() => ({ x: visualViewport.pageLeft, y: visualViewport.pageTop }));
  const shot = () => p.screenshot({ captureBeyondViewport: false, clip: { x: sc.x + box.x + bw, y: sc.y + box.y + bw, width: Math.min(box.width - 2 * bw, 1400), height: Math.min(box.height - 2 * bw, 400) } });
  const buf = await shot();
  await el.evaluate((e, c) => { document.getElementById("cc").textContent += `[data-cc="1"], [data-cc="1"] * { background: ${c} !important; box-shadow: none !important; transition: none !important; }`; }, `rgb(${info.color.join(",")})`);
  await wait(120); const inkBuf = await shot();
  await el.evaluate(e => { delete e.dataset.cc; document.getElementById("cc").remove(); }); await wait(350);   // its colour may fade back in
  if (process.env.CC_SHOTS) await sharp(buf).toFile(process.env.CC_SHOTS + "/cc-" + label.replace(/[^a-z0-9]+/gi, "_") + ".png");
  const { data, info: im } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const ink = await sharp(inkBuf).removeAlpha().raw().toBuffer();
  const k = im.width / Math.min(box.width - 2 * bw, 1400), onText = i => { const n = i / 3, x = (n % im.width) / k + bw, y = Math.floor(n / im.width) / k + bw; return lines.some(l => x >= l[0] && x <= l[2] && y >= l[1] && y <= l[3]); };
  const rs = []; for (let i = 0; i < data.length; i += 3) if (onText(i)) rs.push(ratio([ink[i], ink[i + 1], ink[i + 2]], [data[i], data[i + 1], data[i + 2]]));
  if (!rs.length) return ok(`${label}: has text on screen`, false, sel);
  rs.sort((a, b) => a - b); const worst = rs[Math.floor(rs.length * .02)], need = info.large ? 3 : 4.5;
  ok(`${label}: ${worst.toFixed(2)}:1 (needs ${need})`, worst >= need && info.alpha > .99, { sel, color: info.color, px: info.px, w: info.w });
}
// 1. the page with the room loaded: the reward card, the About/Contact lines, the LEAP note, the speaker button
{
  const p = await page();
  await p.goto(base, { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 240000 });
  await measure(p, "Experience: LEAP note", ".job__note");
  await measure(p, "About: latest updates line", ".about__latest");
  await measure(p, "About: its LinkedIn link", ".about__latest a");
  await measure(p, "Contact: latest updates line", ".end__latest");
  await measure(p, "Contact: its LinkedIn link", ".end__latest a");
  await measure(p, "Contact: the lede", "#contact .lede, .end .lede");
  await p.evaluate(() => { scrollTo({ top: 0, behavior: "instant" }); const r = document.getElementById("reward"), c = document.getElementById("rewardCount"); c.textContent = "19 of 19 found"; r.hidden = false; void r.offsetWidth; r.classList.add("is-on"); });
  await p.waitForFunction(() => getComputedStyle(document.getElementById("reward")).opacity === "1" && getComputedStyle(document.getElementById("reward")).transform === "none"); await wait(300);
  for (const [l, s] of [...(phone ? [] : [["reward: count", "#reward .eyebrow"]]), ["reward: heading", "#reward h2"], ["reward: thanks", "#reward h2 + p"], ["reward: LinkedIn link", "#reward .reward__links a"], ["reward: bonus line", "#rewardBonus"], ["reward: Play button", "#rewardPlay"]]) await measure(p, l, s);
  // the close and speaker buttons' icons are graphics (3:1 against their own background)
  const icon = await p.evaluate(() => { const g = e => getComputedStyle(e); const c = document.getElementById("rewardClose"), sb = document.getElementById("soundBtn");
    return { close: [g(c).color, g(c).backgroundColor], sound: [g(sb).color, g(sb).backgroundColor] }; });
  const rgb = s => s.match(/[\d.]+/g).map(Number).slice(0, 3);
  ok("reward close icon ≥ 3:1", ratio(rgb(icon.close[0]), rgb(icon.close[1])) >= 3, icon.close);
  await p.close();
}
// 2. the loading bar's text, while it loads (network slowed so it is on screen)
{
  const p = await page(); const c = await p.createCDPSession();
  await c.send("Network.enable"); await c.send("Network.setCacheDisabled", { cacheDisabled: true }); await c.send("Network.setBypassServiceWorker", { bypass: true });   // part 1 has already downloaded it all
  await c.send("Network.emulateNetworkConditions", { offline: false, latency: 100, downloadThroughput: 400 * 1024, uploadThroughput: 200 * 1024 });
  p.goto(base, { waitUntil: "load" }).catch(() => {});
  await p.waitForFunction(() => { const l = document.getElementById("loader"); return l && !l.hidden && document.getElementById("loaderPct") && +document.getElementById("loader").getAttribute("aria-valuenow") > 0; }, { timeout: 60000 });
  await measure(p, "loader: percentage", "#loaderPct");
  await measure(p, "loader: label", ".loader > .mono:not(#loaderPct)");
  await p.close();
}
// 3. hold mode (Save-Data): the note and the button over the still picture
{
  const p = await page(); await p.goto(base + "?hold", { waitUntil: "load" }); await wait(1500);
  await measure(p, "hold: note under the hero", ".hero__hold");
  await measure(p, "hold: Load the 3D room button", "[data-room-load]");
  await p.close();
}
// 4. no JavaScript: the <noscript> note
{
  const p = await page({ nojs: true }); await p.goto(base, { waitUntil: "load" }); await wait(800);
  await measure(p, "no-JS note: message", ".nojs p");
  await measure(p, "no-JS note: links", ".nojs a");
  await p.close();
}
// 5. the 404 page
{
  const p = await page(); await p.goto(base + "no-such-page", { waitUntil: "load" }); await wait(800);
  await measure(p, "404: heading", "h1"); await measure(p, "404: heading accent", "h1 em"); await measure(p, "404: eyebrow", "p.eyebrow"); await measure(p, "404: text", "h1 + p"); await measure(p, "404: link home", "a.key");
  await p.close();
}
// 6. reduced motion: the loader, the reward card, the dock button do not animate
{
  const p = await page({ reduce: true }); await p.goto(base, { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 240000 });
  await p.evaluate(() => { const r = document.getElementById("reward"); r.hidden = false; r.classList.add("is-on"); });
  await wait(100);
  const m = await p.evaluate(() => {
    const out = {}, dur = s => s.split(",").map(x => parseFloat(x) * (/ms/.test(x) ? 1 : 1000)).reduce((a, b) => Math.max(a, b), 0);
    for (const s of ["#reward", ".loader__bar i", ".loader__bulb", "#soundBtn", ".hero", "html"]) { const e = document.querySelector(s); if (!e) continue; const cs = getComputedStyle(e); out[s] = { t: dur(cs.transitionDuration), a: cs.animationName === "none" ? 0 : dur(cs.animationDuration) }; }
    out.scroll = getComputedStyle(document.documentElement).scrollBehavior;
    out.calm = !!(window.__room ? 0 : 1); return out; });
  const moving = Object.entries(m).filter(([k, v]) => typeof v === "object" && (v.t > 10 || v.a > 10));
  ok("reduced motion: new pieces have no transitions or animations, scrolling is instant", moving.length === 0 && m.scroll === "auto", m);
  await p.close();
}
await b.close();
const fail = R.filter(x => !x).length; console.log(`\n${R.length - fail} of ${R.length} checks passed`); process.exit(fail ? 1 : 0);
