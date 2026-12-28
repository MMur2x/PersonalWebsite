// A fixed set of views for comparing a change to the room's look: the five tour stops and close-ups of each kind of
// surface, at chosen hours, with the interface hidden. Same views every time, so before/after pairs line up.
//   node look/views.mjs <url with ?debug> <outDir> [--phone] [--hours=22.5,12.5] [--only=duvet,rug]
// Writes <outDir>/<desk|phone>-<hour>-<view>.png. Uses the debug camera (window.__cam = [eye, target]) while walking.
import fs from "node:fs";
import { launch, device, openRoom, wait, catchErrors, driver } from "../lib/lib.mjs";

const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), out = args.filter(a => !a.startsWith("--"))[1];
if (!url || !out) { console.error("usage: node look/views.mjs <url> <outDir> [--phone] [--hours=22.5,12.5] [--only=a,b]"); process.exit(1); }
const phone = args.includes("--phone"), tag = phone ? "phone" : "desk";
const hours = ((args.find(a => a.startsWith("--hours=")) || "--hours=22.5,12.5").slice(8)).split(",").map(Number);
const only = (args.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
// [name, eye, target] in the room's coordinates (x across from the left wall, y up, z from the window wall)
export const VIEWS = [
  ["duvet", [4.2, 1.25, 2.2], [4.6, .62, 1.4]],
  ["pillows", [4.6, 1.2, 1.35], [4.7, .78, .25]],
  ["throw", [5.0, 1.3, 3.35], [5.3, .6, 2.5]],
  ["backpack", [3.7, 1.2, 2.9], [4.05, .75, 2.05]],
  ["navy-rug", [2.9, 1.5, 4.0], [2.9, 0, 2.7]],
  ["round-rug", [1.7, 1.4, 4.3], [.8, .1, 5.15]],
  ["desk", [1.7, 1.5, 1.6], [1.7, .75, .5]],
  ["drawers", [2.4, .85, 1.9], [2.3, .45, .8]],
  ["chair", [1.7, 1.25, 2.9], [1.54, .6, 1.77]],
  ["wall-lamp", [1.3, 1.45, 1.4], [.75, 1.45, 0]],
  ["floor", [3.2, 1.0, 2.6], [3.1, 0, 1.0]],
  ["wardrobe", [5.0, 1.35, 4.35], [6.08, 1.15, 4.35]],
  ["sill", [4.55, 1.55, 1.0], [4.55, 1.25, -.1]],
  ["door", [4.0, 1.3, 4.6], [5.0, 1.0, 5.78]],
  ["guitar", [5.4, 1.25, 3.0], [6.5, .75, 3.0]],
  ["records", [5.5, 1.2, 1.25], [6.25, .55, .45]],
  ["shelves", [1.4, 1.5, 3.4], [.05, 1.35, 3.4]],
  ["lamp-hamper", [3.3, 1.3, 4.2], [3.6, .7, 5.6]],
  ["cap", [1.15, 1.65, 2.6], [.17, 1.75, 2.41]],
  ["outside", [4.55, 1.7, 1.6], [4.55, 1.9, -2]]
];
const b = await launch({ awake: true, gpu: true });
const p = (await b.pages())[0];
await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { failed: false });
await openRoom(p, url, { revealed: true });
const { ev, until } = driver(p, {});
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000); await wait(800);
fs.mkdirSync(out, { recursive: true });
const hide = () => ev(() => document.querySelectorAll(".hud,.stick,#dock,.dock,.note,.pettag,.spot,.tryme,.daynight,.playchip,header,nav,.nav,.rail,#steps,#chev,.walktip,.layers,.toast").forEach(e => e.style.visibility = "hidden"));
const show = () => ev(() => document.querySelectorAll("[style*='visibility: hidden']").forEach(e => e.style.visibility = ""));
const name = (h, v) => `${out}/${tag}-${String(h).replace(".", "_")}-${v}.png`;
for (const h of hours) {
  await ev(h => Room.time(h), h);
  for (let s = 0; s < 5; s++) {
    const v = "stop" + s; if (only.length && !only.includes(v)) continue;
    await show(); await ev(s => { if (Room.exploring && Room.exploring()) Room.explore(false); Room.goTo(s); }, s); await wait(phone ? 4200 : 3400);
    await hide(); await wait(400); await p.screenshot({ path: name(h, v) });
  }
  await show(); await ev(() => Room.explore(true)); await wait(1500);
  for (const [v, eye, tgt] of VIEWS) {
    if (only.length && !only.includes(v)) continue;
    await ev((e, t) => { window.__cam = [e, t]; __room.kick(); }, eye, tgt); await wait(1300);
    await hide(); await wait(300); await p.screenshot({ path: name(h, v) });
  }
  await ev(() => { window.__cam = null; });
}
console.log(errs.length ? "console errors: " + JSON.stringify(errs).slice(0, 300) : "no console errors", "->", out);
await b.close();
