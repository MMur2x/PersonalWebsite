// close-up walk-mode screenshots of points in the room (Blender coordinates), for checking objects by eye
//   node look/look-at.mjs <url> <outDir> '[["shot", bx, by, bz, dist?] | ["shot", "objectName", dist?], ...]' [--hour=23]
import fs from "node:fs"; import path from "node:path";
import { chromium, EDGE, DESKTOP, wait } from "../lib/pw.mjs";
const [url, out, list] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000"] });
const p = await (await b.newContext(DESKTOP)).newPage();
await p.goto(url + "?debug"); await p.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 240000 }); await wait(1500);
await p.evaluate(h => __room.setClock(h), +(opt("hour") || 23));
await p.evaluate(() => document.querySelector("[data-explore]").click()); await wait(1200);
await p.addStyleTag({ content: ".hud, .rail, .dock, header, .spots, .plays, .stick, .lookpad { visibility: hidden !important }" });
for (const e of JSON.parse(list)) {
  // ["shot", bx, by, bz, dist?] (Blender coordinates) or ["shot", "objectName", dist?] (the centre of that object's bounds)
  const name = e[0], byObj = typeof e[1] === "string", dist = (byObj ? e[2] : e[4]) || 1.1;
  const t = byObj ? await p.evaluate(n => { const o = __room.scene.getObjectByName(n); if (!o) return null; const V = __room.camera.position.constructor, mn = new V(1e9, 1e9, 1e9), mx = new V(-1e9, -1e9, -1e9);
      o.updateWorldMatrix(true, true); o.traverse(m => { if (m.isMesh) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); mn.min(b.min); mx.max(b.max); } }); return mn.add(mx).multiplyScalar(.5).toArray(); }, e[1])
    : [e[1], e[3], -e[2]];   // three.js: y up, z = -Blender y
  if (!t) { console.log(name, "not found"); continue; }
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
