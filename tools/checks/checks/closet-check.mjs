// The open closet in a real browser: both doors open, night and day, what you see and what it costs.
//   node checks/closet-check.mjs <url> [shotsDir] [--phone] [--tag=before|after] [--frames]
// Checks: the closet's lightmaps are not downloaded until you come to the closet (and are when you do); both doors swing
// all the way open; the inside is drawn only while a door is open; no console errors. Screenshots (night and day): the
// walk-mode view in front of the open closet, the rail, the shelf and the floor up close. --frames: frame time with both
// doors open (Room.bench, 4 s) and the draw calls and triangles in that view.
import fs from "node:fs";
import { launch, device, openRoom, wait, catchErrors, checks, opt } from "../lib/lib.mjs";

const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), shots = args.filter(a => !a.startsWith("--"))[1];
const phone = args.includes("--phone"), frames = args.includes("--frames"), tag = (opt(args, "tag") || "now") + "-" + (phone ? "phone" : "desk");
if (!url) { console.error("usage: node checks/closet-check.mjs <url> [shotsDir] [--phone] [--tag=before|after] [--frames]"); process.exit(1); }
if (shots) fs.mkdirSync(shots, { recursive: true });

const b = await launch({ awake: true, gpu: true });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { failed: true });
await openRoom(p, url, { revealed: true });
const { ok, summary } = checks();
const ev = (f, a) => p.evaluate(f, a);
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/closet-" + n + "-" + tag + ".png" }); };
const lmFiles = () => ev(() => performance.getEntriesByType("resource").map(e => e.name).filter(n => /closet_lm_/.test(n)).map(n => n.replace(/^.*\/lightmaps\//, "")));

ok("the closet's lightmaps are not part of the first download", (await lmFiles()).length === 0, await lmFiles());
ok("doors shut at load: the inside is hidden", await ev(() => !__room.scene.getObjectByName("closet_interior").visible));

/* walk up to the closet (Blender y -3.77..-4.93 is three.js z 3.77..4.93; the opening faces -x) */
await ev(() => Room.explore(true)); await wait(1200);
await ev(() => __room.place(4.75, 4.35, Math.PI / 2, -0.12)); await wait(2500);
const t0 = Date.now(); while (Date.now() - t0 < 15000 && (await lmFiles()).length < 4) await wait(250);
const got = await lmFiles();
ok("walking up to it loads its four lightmaps", got.length === 4, got);

await ev(() => { __room.use("doorL"); __room.use("doorR"); }); await wait(2600);
const doors = await ev(() => ["doorL", "doorR"].map(k => { const d = __room.uses[k]; return { open: d.open, deg: +(d.a * 180 / Math.PI).toFixed(1) }; }));
ok("both doors swing all the way open (105°)", doors.every(d => d.open && d.deg >= 104), doors);
ok("the inside is drawn while they are open", await ev(() => __room.scene.getObjectByName("closet_interior").visible && !__room.scene.getObjectByName("closet_front").visible));
const inside = await ev(() => { let n = 0; __room.scene.getObjectByName("closet_interior").traverse(o => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return n; });
console.log("closet_interior triangles in the page: " + inside);

const VIEWS = {   // [eye, target] in three.js space
  rail: [[5.35, 1.55, 4.35], [6.45, 1.25, 4.35]],
  railL: [[5.55, 1.45, 3.95], [6.40, 1.25, 4.55]],
  shelf: [[5.55, 1.85, 4.35], [6.45, 1.80, 4.35]],
  floor: [[5.45, 0.75, 4.35], [6.40, 0.08, 4.35]],
  shoes: [[5.80, 0.45, 4.05], [6.40, 0.06, 4.25]],
};
for (const [h, lab] of [[23, "night"], [13, "day"]]) {
  await ev(H => Room.time(H), h); await wait(1500);
  await ev(() => { window.__cam = null; }); await wait(900); await shot(lab + "-walk");
  for (const [k, v] of Object.entries(VIEWS)) { await ev(V => { window.__cam = V; __room.kick(); }, v); await wait(900); await shot(lab + "-" + k); }
  await ev(() => { window.__cam = null; __room.kick(); }); await wait(600);
}

if (frames) {
  await ev(() => Room.time(23)); await wait(1200);
  const r = await ev(() => Room.bench(4));
  const info = await ev(() => { __room.kick(); return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res({ ...__room.renderer.info.render })))); });
  console.log("frames  doors open: " + JSON.stringify(r) + "  calls " + info.calls + "  triangles " + info.triangles);
}

await ev(() => { __room.use("doorL"); __room.use("doorR"); }); await wait(2600);
ok("closing both hides the inside again", await ev(() => !__room.scene.getObjectByName("closet_interior").visible));
ok("no console errors", errs.length === 0, errs.slice(0, 5));
const f = summary(tag);
await b.close(); process.exit(f ? 1 : 0);
