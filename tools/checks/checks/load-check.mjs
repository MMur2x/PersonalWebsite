// The loading screen: it always ends. An ordinary visit, a file that hangs once, a file that never comes, a model that is
// missing, and the graphics context lost while loading. Loads the page as a visitor does (no ?debug).
//   node checks/load-check.mjs <site root url> [--phone]
import { launch, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), base = args.find(a => !a.startsWith("--")), phone = args.includes("--phone");
if (!base) { console.error("usage: node checks/load-check.mjs <site root url> [--phone]"); process.exit(1); }
const b = await launch({ protocolTimeout: 120000, args: ["--window-size=1440,900"] }), out = [];
const ok = (name, pass, info) => { out.push(!!pass); console.log((pass ? "PASS " : "FAIL ") + name + "  " + JSON.stringify(info)); };
const state = p => p.evaluate(() => {
  const r = document.documentElement, L = document.getElementById("loader"), btn = document.querySelector("[data-room-load]"), h = document.querySelector("h1");
  const seen = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > .5;
  return { loader: seen(L), headline: r.classList.contains("is-revealed") && !!h, room: r.classList.contains("has-webgl") && !r.classList.contains("room-loading"), still: r.classList.contains("no-webgl"), button: seen(btn), s: Math.round(performance.now() / 1000) };
});
async function visit(name, { query = "", hang, block, lose, want, limit = 60 }) {
  const ctx = await b.createBrowserContext(), p = await ctx.newPage(), errs = []; let hung = 0;
  await p.setViewport(phone ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1440, height: 900 });
  p.on("pageerror", e => errs.push(String(e).slice(0, 160)));
  if (hang || block) {
    await p.setRequestInterception(true);
    p.on("request", r => {
      const u = r.url();
      if (block && block.test(u)) return r.respond({ status: 404, body: "" });
      if (hang && hang.re.test(u) && hung < hang.times) { hung++; return; }   // never answered
      r.continue();
    });
  }
  await p.goto(base + "?sw=0" + query, { waitUntil: "domcontentloaded" });
  if (lose) { await wait(1500); await p.evaluate(() => { const c = document.getElementById("stage"), g = c.getContext("webgl2") || c.getContext("webgl"); g && g.getExtension("WEBGL_lose_context").loseContext(); }); }
  let s; for (let i = 0; i < limit * 2; i++) { await wait(500); s = await state(p).catch(() => null); if (s && !s.loader && s.headline && s[want]) break; }
  ok(name, s && !s.loader && s.headline && s[want] && (want !== "still" || s.button) && !errs.length, { ...s, errs });
  if (want === "still" && name.includes("never")) {   // the button starts over, and the room comes
    hang = null;   // from here on everything is answered
    await Promise.all([p.waitForNavigation({ waitUntil: "domcontentloaded" }), p.evaluate(() => document.querySelector("[data-room-load]").click())]);
    for (let i = 0; i < 120; i++) { await wait(500); s = await state(p).catch(() => null); if (s && !s.loader && s.headline && s.room) break; }
    ok("... and its button brings the 3D room", s && !s.loader && s.room, s);
  }
  await ctx.close();
}
await visit("an ordinary visit: the room, no loading screen", { want: "room" });
await visit("a lightmap hangs once: asked for again, the room comes", { want: "room", query: "&stall=5", hang: { re: /bed_lm_night/, times: 1 } });
await visit("a lightmap never comes: the still picture and a button", { want: "still", query: "&stall=4", hang: { re: /bed_lm_night/, times: 9 } });
await visit("the model is missing: the still picture and a button", { want: "still", block: /room(-mobile)?\.glb/ });
await visit("the graphics context is lost while loading: the still picture and a button", { want: "still", lose: true });
await b.close();
const n = out.filter(Boolean).length; console.log(`${n}/${out.length} passed (${phone ? "phone" : "desktop"})`); process.exit(n === out.length ? 0 : 1);
