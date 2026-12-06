// close-up walk-mode screenshots of points in the room (Blender coordinates), for checking objects by eye
//   node qa/look-at.mjs <url> <outDir> '[["name", bx, by, bz, dist?], ...]' [--hour=23]
import fs from "node:fs"; import path from "node:path";
import { chromium, EDGE, DESKTOP, wait } from "./pw.mjs";
const [url, out, list] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000"] });
const p = await (await b.newContext(DESKTOP)).newPage();
await p.goto(url + "?debug"); await p.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 240000 }); await wait(1500);
await p.evaluate(h => __room.setClock(h), +(opt("hour") || 23));
await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1200);
await p.addStyleTag({ content: ".hud, .rail, .dock, header, .spots, .plays, .stick, .lookpad { visibility: hidden !important }" });
for (const [name, bx, by, bz, dist = 1.1] of JSON.parse(list)) {
  const t = [bx, bz, -by];   // three.js: y up, z = -Blender y
  const got = await p.evaluate(([t, dist]) => {
    let best = null;
    for (let a = 0; a < 32; a++) {   // the free spot at this distance nearest the room's middle, facing the point
      const ang = a / 32 * Math.PI * 2, x = t[0] + Math.cos(ang) * dist, z = t[2] + Math.sin(ang) * dist;
      if (x < .3 || x > 6.5 || z < .3 || z > 5.6) continue; const c = __room.collide(x, z); if (Math.hypot(c[0] - x, c[2] - z) > .02) continue;
      const score = Math.hypot(x - 3.4, z - 2.9); if (!best || score < best[2]) best = [x, z, score];
    }
    if (!best) return null; const eye = __room.walker().pos[1], dx = t[0] - best[0], dz = t[2] - best[1], d = Math.hypot(dx, dz);
    __room.place(best[0], best[1], Math.atan2(dx, -dz), Math.atan2(t[1] - eye, d)); return best;
  }, [t, dist]);
  await wait(2200); await p.screenshot({ path: path.join(out, name + ".png") }); console.log(name, JSON.stringify(got));
}
await b.close();
