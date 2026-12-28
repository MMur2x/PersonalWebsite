// The surface detail layers (docs/research/textures.md): fails if a surface in the room has no detail entry, the detail set
// costs more download than its budget, or textures are back to anisotropy 1. Also: the tiles load after the first frame,
// and without them the room still works.
//   node checks/detail-check.mjs <url> [--phone]
import fs from "node:fs";
import { launch, device, openRoom, wait, checks, catchErrors, driver } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--")), phone = args.includes("--phone");
if (!url) { console.error("usage: node checks/detail-check.mjs <url> [--phone]"); process.exit(1); }
const M = new URL("../../../assets/models/", import.meta.url), { ok, summary } = checks();
// what the room's files weighed before the detail layers (main, c3e1692), and what they may add
const BASE = { desktop: 8193276 + 5352993, mobile: 4826460 + 2407458 }, MORE = { desktop: 900e3, mobile: 350e3 };
const size = f => fs.statSync(new URL(f, M)).size, dir = d => fs.readdirSync(new URL(d, M)).reduce((a, f) => a + size(d + f), 0);
for (const [prof, glb, tiles] of [["desktop", "room.glb", "detail-512.webp"], ["mobile", "room-mobile.glb", "detail-256.webp"]]) {
  const buf = fs.readFileSync(new URL(glb, M)), J = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)));
  const table = J.extras && J.extras.detail; ok(prof + ": the detail table is in " + glb, table && table.entries.length > 20);
  const bare = [], glow = /^(screen_|phone_screen|console_led|fairy_bulb|G_.*_glow|lava_|led_strip|moon)/;
  for (const n of J.nodes) if (n.mesh !== undefined && !/^col_/.test(n.name || "")) for (const p of J.meshes[n.mesh].primitives) {
    if (glow.test((J.materials[p.material] || {}).name || "")) continue;
    if (p.attributes._DETAIL === undefined) bare.push(n.name);
  }
  ok(prof + ": every surface carries a detail number", !bare.length, bare.slice(0, 8));
  const un = (table && table.unassigned) || {}; ok(prof + ": no material without an entry", table && table.unassigned && !Object.keys(un).length, un);
  const add = size(glb) + size(tiles) + dir("lightmaps/" + prof + "/") - BASE[prof];
  ok(prof + `: download +${Math.round(add / 1e3)} KB, at most ${MORE[prof] / 1e3}`, add <= MORE[prof]);
}
{ const read = f => fs.readFileSync(new URL("../../../" + f, import.meta.url), "utf8"), mv = /MV = '(\?v=\d+)'/.exec(read("tools/room-site/room/renderer.js"))[1];
  const pre = [...read("index.html").matchAll(/(?:\.glb|manifest\.json)[^?]*(\?v=\d+)/g)].map(m => m[1]); ok("the page preloads the same model version as the room asks for", pre.length >= 2 && pre.every(v => v === mv), { room: mv, page: pre }); }
const b = await launch({ awake: true, gpu: true }), p = (await b.pages())[0]; await device(p, phone ? "phone" : "desk", { ua: "android" });
const errs = catchErrors(p, { warn: false }), { ev, until } = driver(p, {});
await openRoom(p, url, { revealed: true }); await until(() => __room.detail().on === 1, 20000);
const d = await ev(() => __room.detail()); ok("the tiles are in and faded on", d.on === 1 && d.tiles === 16, { on: d.on, tiles: d.tiles });
ok("anisotropy is on, for the tiles and every colour texture", d.aniso > 1 && d.tilesAniso > 1 && d.maps.length > 10 && d.maps.every(a => a > 1), { aniso: d.aniso, maps: d.maps.length, least: Math.min(...d.maps) });
const order = await ev(() => { const f = performance.getEntriesByName("room-first-frame")[0], r = performance.getEntriesByType("resource").find(e => /detail-\d+\.webp/.test(e.name)); return f && r ? [Math.round(f.startTime), Math.round(r.startTime)] : null; });
ok("the tiles are asked for after the first frame", order && order[1] > order[0], order);
ok("no console errors", !errs.length, errs.slice(0, 3));
// without the tiles: the room as it was
await p.setRequestInterception(true); p.on("request", r => /detail-\d+\.webp/.test(r.url()) ? r.abort() : r.continue()); errs.length = 0;
await openRoom(p, url, { revealed: true }); await wait(1500);
const e = await ev(() => ({ on: __room.detail().on, ready: Room.ready() })); ok("if the tiles do not load the room still runs, without them", e.ready && e.on === 0, e);
await b.close(); process.exit(summary(phone ? "phone" : "desktop") ? 1 : 0);
