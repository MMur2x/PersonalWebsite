// What the bench scripts share: starting Edge, phone emulation, catching console errors, waiting for the room, PASS / FAIL
// lines, and a page driver whose click() only ever hits what is on screen (a hidden duplicate of a button is never picked).
//   import { launch, device, catchErrors, roomUrl, openRoom, checks, driver, wait, opt, sections } from "./lib.mjs";
import puppeteer from "puppeteer-core";

export const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
export const wait = ms => new Promise(r => setTimeout(r, ms));

export const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
};
// the screen sizes the checks use: desk 1440x900, phone 390x844, small 360x740, land 844x390 (the last three with touch)
export const SIZES = {
  desk: { width: 1440, height: 900 },
  phone: { width: 390, height: 844, touch: true },
  small: { width: 360, height: 740, touch: true },
  land: { width: 844, height: 390, touch: true, landscape: true }
};
// keep a window that is not in front drawing at full speed (timers, rAF, audio)
export const AWAKE = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];

/** Edge (headed unless headless is given). window "w,h"; at00: top-left; gpu: --ignore-gpu-blocklist; autoplay: sound without a
 *  click; awake: AWAKE; args: anything else. Other options go to puppeteer.launch as they are (defaultViewport, protocolTimeout...). */
export function launch({ window, at00 = false, gpu = false, autoplay = false, awake = false, args = [], ...o } = {}) {
  const a = [];
  if (window) a.push("--window-size=" + window);
  if (at00) a.push("--window-position=0,0");
  if (gpu) a.push("--ignore-gpu-blocklist");
  if (autoplay) a.push("--autoplay-policy=no-user-gesture-required");
  if (awake) a.push(...AWAKE);
  // HEADLESS=1 in the environment runs every check without a window (nothing pops up on the screen)
  return puppeteer.launch({ executablePath: EDGE, headless: !!process.env.HEADLESS, ...o, args: [...a, ...args, ...(process.env.HEADLESS ? ["--use-angle=d3d11", "--enable-gpu"] : [])] });
}

/** A page at a size: a SIZES name or { width, height, touch, landscape }. Touch sizes are emulated as a phone (isMobile, hasTouch)
 *  with the given dpr (2) and user agent (ua: "iphone" | "android" | a string); desk sizes just set the viewport (dpr 1).
 *  reduce: prefers-reduced-motion. Returns { width, height, touch }. */
export async function device(p, size = "desk", { dpr = 2, ua = "iphone", reduce = false } = {}) {
  const s = typeof size === "string" ? SIZES[size] : size;
  if (!s) throw new Error("unknown size " + size + " (" + Object.keys(SIZES).join(", ") + ")");
  if (s.touch) await p.emulate({ viewport: { width: s.width, height: s.height, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, isLandscape: !!s.landscape }, userAgent: UA[ua] || ua });
  else await p.setViewport({ width: s.width, height: s.height, deviceScaleFactor: 1 });
  if (reduce) await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  return { width: s.width, height: s.height, touch: !!s.touch };
}

/** Collects what goes wrong on the page into an array: uncaught errors, console errors (and warnings unless warn: false), and
 *  failed requests when failed is true or a RegExp of the ones to ignore. label: false keeps the bare messages. */
export function catchErrors(p, { warn = true, failed = false, label = true } = {}) {
  const errs = [], L = (k, s) => (label ? k + ": " + s : s);
  p.on("pageerror", e => errs.push(L("pageerror", e.message)));
  p.on("console", m => { if (m.type() === "error" || (warn && m.type() === "warning")) errs.push(L(m.type(), m.text())); });
  if (failed) p.on("requestfailed", r => { if (!(failed instanceof RegExp && failed.test(r.url()))) errs.push(L("requestfailed", r.url() + (label === "detail" && r.failure() ? " " + r.failure().errorText : ""))); });
  return errs;
}

export const roomUrl = (url, q = "debug") => (q ? url + (url.includes("?") ? "&" : "?") + q : url);

/** Goes to the page and waits until the room is ready (and, with revealed, shown and done loading), then settles. */
export async function openRoom(p, url, { q = "debug", timeout = 180000, room = true, revealed = false, settle = 2500 } = {}) {
  await p.goto(roomUrl(url, q), { waitUntil: "load" });
  await p.waitForFunction((room, revealed) => window.Room && Room.ready && Room.ready() && (!room || window.__room) &&
    (!revealed || (document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"))), { timeout }, room, revealed);
  if (settle) await wait(settle);
}

/** PASS / FAIL lines. ok(name, pass, info) prints info as it is when it is a string, as JSON otherwise.
 *  fails() counts the failures; summary(tag) prints "n/m passed (tag)" and returns the failure count. */
export function checks() {
  const R = [];
  const ok = (name, pass, info = "") => {
    R.push({ name, pass: !!pass, info });
    console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" && info !== undefined ? "  " + (typeof info === "string" ? info : JSON.stringify(info)) : ""));
    return !!pass;
  };
  const fails = () => R.filter(r => !r.pass).length;
  const summary = tag => { const f = fails(); console.log(`\n${R.length - f}/${R.length} passed` + (tag ? ` (${tag})` : "")); return f; };
  return { R, ok, fails, summary };
}

/** The ways a visitor acts on a page, with touch or a mouse.
 *  ev(f, ...a)                 p.evaluate
 *  tap(x, y)                   a tap (touch) or a click (mouse) at a point
 *  click(sel, { dom, text, optional })
 *                              the first match of sel that is on screen (has a box, not visibility: hidden; text: its text is
 *                              exactly this). By default a real tap / click at its middle, after scrolling it into view, and
 *                              only if nothing else is on top of it there. dom: true calls el.click() instead (no pointer).
 *                              Throws when nothing matches on screen, unless optional (then it returns false).
 *  visible(sel, text)          is a match of sel on screen?
 *  press(key, ms = 120)        a key, then a short wait
 *  until(f, ms, step, ...a)    polls f in the page until it is truthy: the ms it took, or -1 */
export function driver(p, { touch = false } = {}) {
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const tap = async (x, y) => { if (touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); };
  const find = (sel, text, dom) => ev((sel, text, dom) => {
    const on = e => { const r = e.getBoundingClientRect(); return e.getClientRects().length > 0 && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
    const e = [...document.querySelectorAll(sel)].find(x => on(x) && (text == null || x.textContent.trim() === text));
    if (!e) return null;
    if (dom) { e.click(); return { done: true }; }
    e.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    const mine = hit && (hit === e || e.contains(hit) || (hit.closest("label") && hit.closest("label").contains(e)) || hit.control === e);
    const name = n => n ? n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (n.classList.length ? "." + [...n.classList].join(".") : "") : "nothing";
    return { x, y, covered: mine ? null : name(hit) };
  }, sel, text ?? null, !!dom);
  const click = async (sel, { dom = false, text, optional = false } = {}) => {
    const r = await find(sel, text, dom);
    if (!r) { if (optional) return false; throw new Error("nothing on screen matches " + sel + (text != null ? ' with text "' + text + '"' : "")); }
    if (r.done) return true;
    if (r.covered) throw new Error(sel + " is covered by " + r.covered + " at its middle");
    await tap(r.x, r.y); return true;
  };
  const visible = (sel, text) => ev((sel, text) => [...document.querySelectorAll(sel)].some(e => { const r = e.getBoundingClientRect(); return e.getClientRects().length > 0 && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden" && (text == null || e.textContent.trim() === text); }), sel, text ?? null);
  const press = async (k, ms = 120) => { await p.keyboard.press(k); await wait(ms); };
  const until = async (f, ms = 6000, step = 50, ...a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, ...a)) return Date.now() - t0; await wait(step); } return -1; };
  return { p, ev, tap, click, visible, press, until, wait };
}

/** driver(p).click for a page that has no driver of its own: clickOn(p, sel, { dom, text, optional, touch }) */
export const clickOn = (p, sel, o = {}) => driver(p, { touch: !!o.touch }).click(sel, o);

/** --name=value from the arguments ("" when absent); flag(args, "x") is args.includes("--x") */
export const opt = (args, k) => { const a = args.find(x => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : ""; };
export const flag = (args, k) => args.includes("--" + k);

/** --only=a,b and --smoke for a script made of named sections. Returns want(name): run this section?
 *  names: every section in order; smoke: the short list --smoke runs. An unknown name stops the script with the list. */
export function sections(args, names, smoke = []) {
  const only = opt(args, "only").split(",").filter(Boolean), pick = only.length ? only : flag(args, "smoke") ? smoke : [];
  const bad = pick.filter(n => !names.includes(n));
  if (bad.length) { console.error("unknown section " + bad.join(", ") + "; sections: " + names.join(", ")); process.exit(2); }
  const want = n => !pick.length || pick.includes(n);
  want.list = pick.length ? pick : names; want.all = !pick.length;
  return want;
}
