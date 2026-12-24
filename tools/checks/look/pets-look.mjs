// Every pet model on the bed, close up: renders of its face (awake, eyes open) and how it sits on the bed. Each vertex, as
// posed at that moment, is compared with the top of the bed straight below it (the duvet, sheet, mattress and pillows):
// "sunk" is how far the deepest vertex is under that surface, "under" how many vertices are below it by over 2 mm.
//   node look/pets-look.mjs <url> <out-dir> [tag]
import { launch, device, openRoom, wait } from "../lib/lib.mjs";
import fs from "node:fs";
const [url, out, tag = "now"] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const b = await launch({ gpu: true }); const p = await b.newPage(); await device(p, "desk");
const errs = []; p.on("pageerror", e => errs.push(e.message));
await openRoom(p, url.includes("?") ? url : url + "?debug"); await p.evaluate(() => Room.time(13));
await p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1500);
await p.waitForFunction(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, { timeout: 90000 });
const PETS = [["cat", { age: "adult" }], ["cat", { age: "kitten" }], ["dog", { age: "adult", coat: "short" }], ["dog", { age: "adult", coat: "long" }],
  ["dog", { age: "puppy", coat: "short" }], ["dog", { age: "puppy", coat: "long" }], ["hamster", {}], ["chameleon", {}], ["snake", {}]];
const COL = { cat: { color: "grey", pattern: "none" }, dog: { color: "blonde", pattern: "none" }, hamster: { color: "golden", pattern: "none" }, chameleon: { color: "veiled", pattern: "cham" }, snake: { color: "corn", pattern: "snake" } };
const report = [];
for (const [species, o] of PETS) {
  await p.evaluate((s, d) => __mrPlay.pets.set({ species: s, ...d }), species, { ...COL[species], ...o });
  await p.waitForFunction(() => !__mrPlay.pets.state().loading, { timeout: 60000 }); await wait(900);
  await p.evaluate(() => __room.use("pet")); await wait(2600);   // the picker wakes it: eyes open
  const name = await p.evaluate(() => __mrPlay.pets.state().model);
  const r = await p.evaluate(() => {
    const R = __room, scene = R.scene; let g = null; scene.traverse(x => { if (x.userData && x.userData.petGroup && x.parent) g = x; });
    const V3 = R.camera.position.constructor; let headBone = null; const meshes = [];
    g.updateMatrixWorld(true); g.traverse(x => { if (x.isBone && x.name === "head") headBone = x; if (x.isSkinnedMesh) meshes.push(x); });
    const pts = []; const v = new V3();
    for (const m of meshes) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); pts.push([v.x, v.y, v.z, /eye/.test(m.material.name) ? 1 : 0]); } }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9; for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); y0 = Math.min(y0, q[1]); }
    // the bed's triangles under the pet, in world space, top-facing only
    const tris = [], names = new Set();
    scene.traverse(m => { if (!m.isMesh || m.isSkinnedMesh || !m.visible || g.getObjectById(m.id)) return; let vis = true; for (let a = m; a; a = a.parent) if (!a.visible) vis = false; if (!vis) return;
      const pa = m.geometry.attributes.position; if (!pa) return; const ix = m.geometry.index; const nT = ix ? ix.count / 3 : pa.count / 3; m.updateMatrixWorld(true);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      if (bb.max.x < x0 || bb.min.x > x1 || bb.max.z < z0 || bb.min.z > z1 || bb.max.y < y0 - .05 || bb.min.y > y0 + .3) return;
      const A = new V3(), B = new V3(), C = new V3();
      for (let t = 0; t < nT; t++) { const i0 = ix ? ix.getX(t * 3) : t * 3, i1 = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, i2 = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
        A.fromBufferAttribute(pa, i0).applyMatrix4(m.matrixWorld); B.fromBufferAttribute(pa, i1).applyMatrix4(m.matrixWorld); C.fromBufferAttribute(pa, i2).applyMatrix4(m.matrixWorld);
        if (Math.max(A.x, B.x, C.x) < x0 || Math.min(A.x, B.x, C.x) > x1 || Math.max(A.z, B.z, C.z) < z0 || Math.min(A.z, B.z, C.z) > z1) continue;
        const ny = (B.z - A.z) * (C.x - A.x) - (B.x - A.x) * (C.z - A.z); // y of the normal (sign depends on winding): keep both, a top surface is the highest hit anyway
        if (Math.abs(ny) < 1e-12) continue; tris.push([A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z]); names.add(m.name); } });
    const top = (x, z) => { let best = -1e9; for (const t of tris) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = t; const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const y = l1 * ay + l2 * by + l3 * cy; if (y > best && y < 1.2) best = y; } return best; };
    let sunk = 0, under = 0, eyeSunk = 0, lowGap = 1e9; const step = Math.max(1, Math.floor(pts.length / 2500));
    for (let i = 0; i < pts.length; i += step) { const q = pts[i]; const s = top(q[0], q[2]); if (s < -1e8) continue; const d = s - q[1]; lowGap = Math.min(lowGap, -d); if (d > sunk) sunk = d; if (d > .002) under++; if (q[3] && d > eyeSunk) eyeSunk = d; }
    const h = headBone.getWorldPosition(new V3()), hd = new V3(0, 1, 0).applyQuaternion(headBone.getWorldQuaternion(R.camera.quaternion.clone()));
    // three face renders: from the front of the head, and from 35° either side, a little above
    const cam = R.camera.clone(), shots = [], c = R.renderer.domElement, size = Math.max(g.userData.size || 0, .1);
    const span = meshes.reduce((a, m) => { m.geometry.computeBoundingSphere(); return Math.max(a, m.geometry.boundingSphere.radius); }, 0);
    const dist = Math.max(.16, Math.min(.42, span * 1.1)); cam.fov = 30; cam.near = .01;
    for (const ang of [0, .6, -.6]) { const yaw = Math.atan2(hd.x, hd.z) + ang; cam.position.set(h.x + Math.sin(yaw) * dist, h.y + dist * .45, h.z + Math.cos(yaw) * dist); cam.lookAt(h); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      R.renderer.render(scene, cam); shots.push(c.toDataURL("image/jpeg", .9)); }
    R.kick();
    return { pts: pts.length, sunkMm: +(sunk * 1000).toFixed(1), under, sampled: Math.ceil(pts.length / step), eyeSunkMm: +(eyeSunk * 1000).toFixed(1), lowestAboveMm: +(lowGap * 1000).toFixed(1), bedParts: [...names], shots };
  });
  for (let i = 0; i < r.shots.length; i++) fs.writeFileSync(`${out}/${name}-${["front", "left", "right"][i]}-${tag}.jpg`, Buffer.from(r.shots[i].split(",")[1], "base64"));
  delete r.shots; report.push({ model: name, ...r }); console.log(JSON.stringify(report.at(-1)));
  await p.keyboard.press("Escape"); await wait(1200);
}
fs.writeFileSync(`${out}/report-${tag}.json`, JSON.stringify(report, null, 1)); console.log("errors", JSON.stringify(errs.slice(0, 3))); await b.close();
