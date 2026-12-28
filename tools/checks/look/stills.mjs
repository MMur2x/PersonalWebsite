// The stills shown without WebGL or JavaScript, and while the room loads: the room at 22:30 with the desk lamp on, standing
// where the tour's first view stands, no interface.   node look/stills.mjs <site url> <out dir>
import { launch, wait } from "../lib/lib.mjs"; import sharp from "sharp";
const [base, out] = process.argv.slice(2); if (!out) { console.error("usage: node look/stills.mjs <site url> <out dir>"); process.exit(1); }
const b = await launch({ headless: "new", args: ["--ignore-gpu-blocklist"] });
for (const [name, w, h, dpr] of [["room-still", 1600, 900, 1.5], ["room-still-portrait", 360, 800, 3]]) {
  const p = await b.newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr }); await p.goto(base + "?debug&gpu=high", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room && __room.detail().on === 1 && __room.layers().got.every((g, i) => g === __room.layers().need[i]), { timeout: 240000 });
  await p.evaluate(() => { Room.time(22.5); if (!Room.lamp()) Room.lamp(); Room.goTo(0); }); await wait(3000);
  await p.evaluate(() => { const c = __room.camera, d = c.getWorldDirection(c.position.clone()), e = c.position; window.__cam = [[e.x, e.y, e.z], [e.x + d.x, e.y + d.y, e.z + d.z]]; Room.explore(true); __room.kick(); }); await wait(3500);
  await p.evaluate(() => { const P = window.__mrPlay && __mrPlay.pets; if (P && P.debugVisible) P.debugVisible(false); __room.kick(); });   // no pet: the visitor's own may be another one
  await p.addStyleTag({ content: "body *:not(canvas):not(:has(canvas)) { opacity: 0 !important; } body::before, body::after, *::before, *::after { opacity: 0 !important; } html, body { scrollbar-width: none !important; }" }); await wait(800);
  const W = name === "room-still" ? 1600 : 720, H = name === "room-still" ? 900 : 1599;
  await sharp(await p.screenshot({ type: "png" })).resize(W, H, { fit: "cover" }).webp({ quality: 68, effort: 6 }).toFile(out + "/" + name + ".webp"); await p.close(); console.log(name);
}
await b.close();
