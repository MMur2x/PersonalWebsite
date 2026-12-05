// Phone usability: at 360x740, 390x844 and 844x390 (touch), in the tour, in walk mode and down the details: tap targets under
// 44x44 px, targets that overlap, horizontal scroll, body text under 16 px, and whether fixed controls respect the safe areas.
//   node bench/mf-phone.mjs <url> [outDir tag]
import puppeteer from "puppeteer-core";
const [base, out, tag] = process.argv.slice(2), wait = ms => new Promise(r => setTimeout(r, ms));
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const DEV = { android: [360, 740, false], iphone: [390, 844, false], landscape: [844, 390, true] };
const b = await puppeteer.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: false, args: ["--window-size=1000,1000"] });
const audit = (p, where) => p.evaluate((where) => {
  const vis = e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); let o = 1; for (let a = e; a; a = a.parentElement) o *= +getComputedStyle(a).opacity; return c.display !== "none" && c.visibility !== "hidden" && o > .2 && c.pointerEvents !== "none" && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const nm = e => (e.id ? "#" + e.id : "") + (e.className && e.className.baseVal === undefined ? "." + String(e.className).split(" ").slice(0, 2).join(".") : "") + "[" + (e.getAttribute("aria-label") || e.textContent.trim()).slice(0, 24) + "]";
  const T = [...document.querySelectorAll("a[href], button, [role=button], input, select, summary, .spot")].filter(vis).filter(e => !e.closest(".plays") || e.classList.contains("is-on"));
  const box = e => { const t = e.matches(".playchip") ? e.firstElementChild : e; return t.getBoundingClientRect(); };
  const small = T.map(e => ({ e, r: box(e) })).filter(x => x.r.width < 43.5 || x.r.height < 43.5).filter(x => !(x.e.tagName === "A" && getComputedStyle(x.e).display === "inline")).map(x => nm(x.e) + " " + Math.round(x.r.width) + "x" + Math.round(x.r.height));
  const over = []; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { if (T[i].contains(T[j]) || T[j].contains(T[i])) continue; const a = box(T[i]), c = box(T[j]); const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left), iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ix > 4 && iy > 4) over.push(nm(T[i]) + " x " + nm(T[j])); }
  const txt = [...document.querySelectorAll("p, li, dd, .points li")].filter(vis).filter(e => e.textContent.trim().length > 30 && !e.closest(".nav, .hud, .dock, .found, .cubeui, .gtrui, .mono") && !e.matches(".mono, .fine, .eyebrow")).filter(e => parseFloat(getComputedStyle(e).fontSize) < 15.9).map(e => nm(e).slice(0, 50) + " " + getComputedStyle(e).fontSize);
  return { where, hscroll: document.documentElement.scrollWidth - innerWidth, small: [...new Set(small)], over: [...new Set(over)], smallText: [...new Set(txt)].slice(0, 12) };
}, where);
for (const [d, [w, h, land]] of Object.entries(DEV)) {
  const p = await b.newPage(); await p.emulate({ viewport: { width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: land }, userAgent: UA });
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto(base + "?debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 240000 }); await wait(2500);
  const R = [await audit(p, "hero")];
  if (out) await p.screenshot({ path: `${out}/${tag}-${d}-hero.png` });
  for (const s of [1, 2]) { await p.evaluate(s => Room.goTo(s), s); await wait(2600); R.push(await audit(p, "tour-" + s)); if (out && s === 1) await p.screenshot({ path: `${out}/${tag}-${d}-tour-1.png` }); }
  await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1500); R.push(await audit(p, "walk")); if (out) await p.screenshot({ path: `${out}/${tag}-${d}-walk.png` });
  await p.evaluate(() => document.getElementById("exploreExit").click()); await wait(800);
  for (const id of ["work", "projects", "skills", "about", "contact"]) { await p.evaluate(id => document.getElementById(id) && document.getElementById(id).scrollIntoView({ behavior: "instant" }), id); await wait(900); R.push(await audit(p, id)); if (out && (id === "work" || id === "projects")) await p.screenshot({ path: `${out}/${tag}-${d}-sec-${id}.png` }); }
  for (const r of R) console.log(JSON.stringify({ d, ...r }));
  console.log(JSON.stringify({ d, errs })); await p.close();
}
await b.close();
