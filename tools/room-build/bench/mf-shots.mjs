// Screenshots for the mobile-fixes round (before / after), on phone sizes and desktop, with touch emulation on phones.
//   node bench/mf-shots.mjs <site root url> <outDir> <tag: before|after> [device ...] [--only=a,b]
// devices: android (360x740), iphone (390x844), landscape (844x390), desktop (1440x900). Default: iphone android desktop.
// Every scenario saves <outDir>/<tag>-<device>-<scenario>.png and prints what it checked as JSON lines.
import puppeteer from "puppeteer-core";
import fs from "fs";
const args = process.argv.slice(2), [base, out, tag] = args.filter(a => !a.startsWith("--")).slice(0, 3);
const only = (args.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const devs = args.filter(a => !a.startsWith("--")).slice(3);
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", wait = ms => new Promise(r => setTimeout(r, ms));
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const UA_A = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
export const DEV = {
  android: { width: 360, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ua: UA_A },
  iphone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ua: UA },
  landscape: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true, ua: UA },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 }
};
fs.mkdirSync(out, { recursive: true });
const log = (o) => console.log(JSON.stringify(o));
async function page(b, d) {
  const p = await b.newPage(), D = DEV[d];
  if (D.isMobile) await p.emulate({ viewport: { width: D.width, height: D.height, deviceScaleFactor: D.deviceScaleFactor, isMobile: true, hasTouch: true, isLandscape: !!D.isLandscape }, userAgent: D.ua });
  else await p.setViewport({ width: D.width, height: D.height, deviceScaleFactor: 1 });
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (m.type() === "error" || m.type() === "warning") p.errs.push(m.text()); });
  return p;
}
const shot = async (p, d, name) => { const f = `${out}/${tag}-${d}-${name}.png`; await p.screenshot({ path: f }); return f; };
const ready = p => p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 240000 });
const settle = p => p.waitForFunction(() => document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 60000 }).then(() => wait(2800));
// what is on screen: the walk controls and anything else that should not show yet
const visible = p => p.evaluate(() => {
  const v = s => [...document.querySelectorAll(s)].filter(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return c.display !== "none" && c.visibility !== "hidden" && +c.opacity > .05 && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; }).length;
  return { cls: document.documentElement.className, stick: v("#stick"), lookpad: v("#lookpad"), hud: v("#hud"), chips: v(".playchip"), spots: v(".spot.is-on"), dock: v("#dock > *"), loader: v("#loader") };
});
// stand near an object, facing it (walk mode)
async function near(p, key, dist = 1.0, side = 0) {
  await p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); });
  await wait(900);
  return p.evaluate((key, dist, side) => {
    const U = __room.uses[key], c = U.kind === "door" ? (() => { const d = U; return { x: d.hinge[0] - .35, y: 1.1, z: d.hinge[1] + (key === "doorL" ? -.3 : .3) }; })() : U.center;
    // from the object, step back towards the middle of the room
    const W = 0, cx = 3.0, cz = 3.0, dx = cx - c.x, dz = cz - c.z, l = Math.hypot(dx, dz) || 1, a = side;
    const ux = dx / l * Math.cos(a) - dz / l * Math.sin(a), uz = dx / l * Math.sin(a) + dz / l * Math.cos(a);
    const x = c.x + ux * dist, z = c.z + uz * dist, yaw = Math.atan2(c.x - x, -(c.z - z)), pitch = Math.atan2(c.y - 1.6, Math.hypot(c.x - x, c.z - z));
    __room.place(x, z, yaw, pitch); return { x, z, yaw, pitch, c: [c.x, c.y, c.z] };
  }, key, dist, side);
}
const SC = {
  // the load sequence: what shows before the room is ready (the joystick bug)
  async load(b, d) {
    const p = await page(b, d), seen = [];
    p.goto(base + "?debug", { waitUntil: "domcontentloaded" }).catch(() => {});
    for (const t of [300, 900, 1800, 3500]) { await wait(t - (seen.length ? [300, 900, 1800, 3500][seen.length - 1] : 0)); try { seen.push({ t, ...(await visible(p)) }); await shot(p, d, "load-" + t); } catch (e) { seen.push({ t, err: e.message }); } }
    await ready(p); await settle(p); seen.push({ t: "ready", ...(await visible(p)) }); await shot(p, d, "load-ready");
    log({ d, sc: "load", seen, errs: p.errs }); await p.close();
  },
  async hero(b, d) { const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p); await shot(p, d, "hero"); log({ d, sc: "hero", vis: await visible(p), errs: p.errs }); await p.close(); },
  async walk(b, d) {
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    const before = await visible(p); await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1500);
    await shot(p, d, "walk"); log({ d, sc: "walk", before, during: await visible(p), hud: await p.evaluate(() => document.querySelector(".hud__tip").innerText), errs: p.errs }); await p.close();
  },
  async chips(b, d) {   // near the cube, the guitar and the closet: the chips
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    for (const [k, dist] of [["cube", 1.1], ["guitar", 1.5], ["doorL", 1.4]]) {
      const pos = await near(p, k, dist); await wait(1800);
      const chips = await p.evaluate(() => [...document.querySelectorAll(".playchip")].map(c => { const r = c.getBoundingClientRect(), cs = getComputedStyle(c); return { on: c.classList.contains("is-on"), text: c.innerText.trim(), label: c.getAttribute("aria-label"), w: Math.round(r.width), h: Math.round(r.height), op: cs.opacity, x: Math.round(r.left), y: Math.round(r.top) }; }));
      await shot(p, d, "near-" + k); log({ d, sc: "chips", k, pos, chips });
    }
    log({ d, sc: "chips", errs: p.errs }); await p.close();
  },
  async cube(b, d) {
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    await near(p, "cube", 1.0); await wait(800); await p.evaluate(() => __room.use("cube"));
    await p.waitForFunction(() => document.querySelector(".cubeui"), { timeout: 20000 }); await wait(1800);
    await shot(p, d, "cube"); log({ d, sc: "cube", ui: await p.evaluate(() => document.querySelector(".cubeui").innerText.replace(/\s+/g, " ").slice(0, 400)), errs: p.errs });
    const how = await p.$('.cubeui [data-act="play"]'); if (how) { await how.click(); await wait(600); await shot(p, d, "cube-play"); }
    await p.close();
  },
  async guitar(b, d) {
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    await near(p, "guitar", 1.4); await wait(800); await p.evaluate(() => __room.use("guitar"));
    await p.waitForFunction(() => document.querySelector(".gtrui") && document.querySelector(".gtrui").getAttribute("data-s") !== "load", { timeout: 20000 }); await wait(1500);
    await shot(p, d, "guitar"); const s = [await p.evaluate(() => document.querySelector(".gtrui").getAttribute("data-s"))];
    for (const [sel, name] of [['[data-a="play"]', "guitar-menu"], ['[data-a="settings"]', "guitar-settings"]]) { const el = await p.$(".gtrui " + sel); if (el) { await el.click(); await wait(500); await shot(p, d, name); s.push(await p.evaluate(() => document.querySelector(".gtrui").getAttribute("data-s"))); } }
    log({ d, sc: "guitar", screens: s, errs: p.errs }); await p.close();
  },
  async drawer(b, d) {
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    await p.evaluate(() => Room.goTo(1)); await wait(3000);
    const sp = await p.evaluate(() => { const s = [...document.querySelectorAll(".spot.is-on")][0]; if (s) { s.click(); return s.dataset.spot; } return null; }); await wait(2200);
    await shot(p, d, "drawer"); log({ d, sc: "drawer", spot: sp, errs: p.errs }); await p.close();
  },
  async resume(b, d) {
    const p = await page(b, d); await p.goto(base + "#resume", { waitUntil: "load" }); await wait(2500); await shot(p, d, "resume"); log({ d, sc: "resume", errs: p.errs }); await p.close();
  },
  async sections(b, d) {   // the detail sections, for the text colours
    const p = await page(b, d); await p.goto(base + "#work", { waitUntil: "load" }); await wait(2500);
    for (const id of ["work", "exp-leap", "projects", "skills", "about", "contact"]) {
      await p.evaluate(id => { const e = document.getElementById(id); if (e) e.scrollIntoView({ block: "start", behavior: "instant" }); }, id); await wait(900); await shot(p, d, "sec-" + id);
    }
    log({ d, sc: "sections", overflowX: await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), errs: p.errs }); await p.close();
  },
  async tour(b, d) {   // the scroll tour, the page dots and the chevron
    const p = await page(b, d); await p.goto(base + "?debug", { waitUntil: "load" }); await ready(p); await settle(p);
    for (let s = 1; s < 5; s++) { await p.evaluate(s => Room.goTo(s), s); await wait(2600); await shot(p, d, "tour-" + s); }
    const t = await p.evaluate(() => [...document.querySelectorAll("#steps button, #chev, #dock > *, .nav a, .nav button")].filter(e => e.getBoundingClientRect().width).map(e => { const r = e.getBoundingClientRect(); return { e: (e.id || e.className || e.tagName).toString().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; }));
    log({ d, sc: "tour", targets: t, errs: p.errs }); await p.close();
  }
};
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
for (const d of devs.length ? devs : ["iphone", "android", "desktop"]) for (const [k, f] of Object.entries(SC)) {
  if (only.length && !only.includes(k)) continue;
  try { await f(b, d); } catch (e) { log({ d, sc: k, fail: e.message.slice(0, 200) }); for (const pg of (await b.pages()).slice(1)) await pg.close().catch(() => {}); }
}
await b.close();
