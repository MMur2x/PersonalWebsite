// Every pet model on the bed, close up: renders of its face (awake, eyes open) and how it sits on the bed. Each vertex, as
// posed at that moment, is compared with the top of the bed straight below it (the duvet, sheet, mattress and pillows):
// "sunk" is how far the deepest vertex is under that surface, "under" how many vertices are below it by over 2 mm.
// Also the whole pet, in colour and as a flat black shape on white (can you tell what it is from its outline alone?), from
// the two places it is seen: "bedside" (a visitor standing at the foot of the bed) and "picker" (the camera while the picker
// is open). For each outline it prints numbers: fill (area / its convex hull's: near 1 is a blob, limbs, ears and a muzzle
// bring it down) and aspect; and how alike each two species' outlines are (overlap when laid on each other, 1 = the same).
//   node look/pets-look.mjs <url> <out-dir> [tag] [--only=dog,cat] [--every] [--no-bed]
// --every: every colour and pattern too (pictures only); --no-bed: skip the slow "sunk into the bed" measurement
import { launch, device, openRoom, wait, opt, flag } from "../lib/lib.mjs";
import fs from "node:fs"; import sharp from "sharp";
const args = process.argv.slice(2), [url, out, tag = "now"] = args.filter(a => !a.startsWith("--")); fs.mkdirSync(out, { recursive: true });
const only = opt(args, "only").split(",").filter(Boolean), every = flag(args, "every"), noBed = flag(args, "no-bed");
const b = await launch({ gpu: true, awake: true }); const p = await b.newPage(); await device(p, "desk");
const errs = []; p.on("pageerror", e => errs.push(e.message));
await openRoom(p, url.includes("?") ? url : url + "?debug"); await p.evaluate(() => Room.time(13));
await p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }); await wait(1500);
await p.waitForFunction(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, { timeout: 90000 });
const PETS = [["cat", { age: "adult" }], ["cat", { age: "kitten" }], ["dog", { age: "adult", coat: "short" }], ["dog", { age: "adult", coat: "long" }],
  ["dog", { age: "puppy", coat: "short" }], ["dog", { age: "puppy", coat: "long" }], ["hamster", {}], ["chameleon", {}], ["snake", {}]].filter(x => !only.length || only.includes(x[0]));
const COL = { cat: { color: "grey", pattern: "none" }, dog: { color: "blonde", pattern: "none" }, hamster: { color: "golden", pattern: "none" }, chameleon: { color: "veiled", pattern: "cham" }, snake: { color: "corn", pattern: "snake" } };
const report = [], masks = [];
// the whole pet from the bedside and from the picker's camera: [colour, black shape] each, 480 x 480, framed on the pet
const whole = () => p.evaluate(() => {
  const R = __room, scene = R.scene; let g = null; scene.traverse(x => { if (x.userData && x.userData.petGroup && x.parent) g = x; });
  const V3 = R.camera.position.constructor, sk = [], v = new V3(), lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9); let flat = null;
  g.updateMatrixWorld(true); g.traverse(x => { if (x.isSkinnedMesh) sk.push(x); else if (x.isMesh && x.visible && x.material.transparent) flat = x; });
  for (const m of sk) for (let i = 0, n = m.geometry.attributes.position.count; i < n; i += 3) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); lo.min(v); hi.max(v); }
  const mid = lo.clone().add(hi).multiplyScalar(.5), rad = hi.distanceTo(lo) / 2, c = R.renderer.domElement, cam = R.camera.clone(), out = [];
  const P = __mrPlay.pets.debugPos(), from = { bedside: [P[0] - 1.35, 1.6, P[2] + .95], picker: [P[0] - 1.15, P[1] + .75, P[2] + .55] };
  const snap = () => { const s = Math.min(c.width, c.height), q = document.createElement("canvas"); q.width = q.height = 480; q.getContext("2d").drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, 480, 480); return q.toDataURL("image/png"); };
  for (const k in from) {
    cam.position.set(...from[k]); cam.lookAt(mid); cam.near = .05; cam.fov = 2 * Math.atan(rad * 1.02 / cam.position.distanceTo(mid)) * 180 / Math.PI; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    R.renderer.render(scene, cam); const colour = snap();
    const hid = [], mats = sk.map(m => m.material), black = new flat.material.constructor({ color: 0, toneMapped: false }), bg = scene.background; black.side = 2;
    scene.children.forEach(o => { if (o !== g && o.visible) { hid.push(o); o.visible = false; } }); flat.visible = false; sk.forEach(m => { m.material = black; });
    const old = R.renderer.getClearColor(black.color.clone()).clone(), oa = R.renderer.getClearAlpha(); scene.background = null; R.renderer.setClearColor(0xffffff, 1);
    R.renderer.render(scene, cam); const shape = snap();
    R.renderer.setClearColor(old, oa); scene.background = bg; hid.forEach(o => { o.visible = true; }); flat.visible = true; sk.forEach((m, i) => { m.material = mats[i]; }); black.dispose();
    out.push([k, colour, shape]);
  }
  R.kick(); return out;
});
const png = u => Buffer.from(u.split(",")[1], "base64");
async function outline(buf) {   // fill, aspect and a 64 x 64 mask framed on the shape
  const { data, info } = await sharp(buf).greyscale().raw().toBuffer({ resolveWithObject: true }), W = info.width, P = []; let x0 = W, x1 = 0, y0 = W, y1 = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * info.channels] < 128) { P.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = Q => { const h = []; for (const q of Q) { while (h.length > 1 && cr(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  const S = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), H = [...half(S), ...half(S.slice().reverse())]; let area = 0; H.forEach((a, i) => { const q = H[(i + 1) % H.length]; area += a[0] * q[1] - a[1] * q[0]; });
  const mask = new Uint8Array(4096), k = 63 / Math.max(x1 - x0, y1 - y0, 1), ox = (63 - (x1 - x0) * k) / 2, oy = (63 - (y1 - y0) * k) / 2; for (const [x, y] of P) mask[Math.round((y - y0) * k + oy) * 64 + Math.round((x - x0) * k + ox)] = 1;
  return { fill: +(P.length / (area / 2)).toFixed(3), aspect: +((x1 - x0) / (y1 - y0)).toFixed(2), mask };
}
for (const [species, o] of PETS) {
  await p.evaluate((s, d) => __mrPlay.pets.set({ species: s, ...d }), species, { ...COL[species], ...o });
  await p.waitForFunction(() => !__mrPlay.pets.state().loading, { timeout: 60000 }); await wait(900);
  await p.evaluate(() => __room.use("pet")); await wait(2600);   // the picker wakes it: eyes open
  const name = await p.evaluate(() => __mrPlay.pets.state().model);
  const sh = {}; for (const [k, colour, shape] of await whole()) { fs.writeFileSync(`${out}/${name}-${k}-${tag}.png`, png(colour)); fs.writeFileSync(`${out}/${name}-shape-${k}-${tag}.png`, png(shape)); const o = await outline(png(shape)); masks.push({ name, species, k, mask: o.mask }); sh[k] = { fill: o.fill, aspect: o.aspect }; }
  const r = await p.evaluate(noBed => {
    const R = __room, scene = R.scene; let g = null; scene.traverse(x => { if (x.userData && x.userData.petGroup && x.parent) g = x; });
    const V3 = R.camera.position.constructor; let headBone = null; const meshes = [];
    g.updateMatrixWorld(true); g.traverse(x => { if (x.isBone && x.name === "head") headBone = x; if (x.isSkinnedMesh) meshes.push(x); });
    const pts = []; const v = new V3();
    for (const m of meshes) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); pts.push([v.x, v.y, v.z, /eye/.test(m.material.name) ? 1 : 0]); } }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9; for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); y0 = Math.min(y0, q[1]); }
    // the bed's triangles under the pet, in world space, top-facing only
    const tris = [], names = new Set();
    if (!noBed) scene.traverse(m => { if (!m.isMesh || m.isSkinnedMesh || !m.visible || g.getObjectById(m.id)) return; let vis = true; for (let a = m; a; a = a.parent) if (!a.visible) vis = false; if (!vis) return;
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
  }, noBed);
  for (let i = 0; i < r.shots.length; i++) fs.writeFileSync(`${out}/${name}-${["front", "left", "right"][i]}-${tag}.jpg`, Buffer.from(r.shots[i].split(",")[1], "base64"));
  delete r.shots; report.push({ model: name, shape: sh, ...r }); console.log(JSON.stringify(report.at(-1)));
  await p.keyboard.press("Escape"); await wait(1200);
}
// how alike the outlines of different species are (the same animal at another age or coat is left out)
const alike = []; for (const A of masks) for (const B of masks) if (A.k === B.k && A.species < B.species) { let i = 0, u = 0; A.mask.forEach((v, n) => { i += v & B.mask[n]; u += v | B.mask[n]; }); alike.push([+(i / u).toFixed(2), A.k, A.name, B.name]); }
alike.sort((a, c) => c[0] - a[0]); console.log("most alike outlines:", JSON.stringify(alike.slice(0, 6)));
if (every) for (const [species, o] of PETS) {
  await p.evaluate((s, d) => __mrPlay.pets.set({ species: s, ...d }), species, o); await p.waitForFunction(() => !__mrPlay.pets.state().loading, { timeout: 60000 });
  const { SPECIES, modelOf } = await import("../../room-site/play/pets-core.js"), S = SPECIES[species];
  for (const c of S.colors) for (const [pat] of S.patterns) { await p.evaluate((s, d) => __mrPlay.pets.set({ species: s, ...d }), species, { ...o, color: c.id, pattern: pat }); await wait(700);
    fs.writeFileSync(`${out}/every-${modelOf({ species, ...o })}-${c.id}-${pat}-${tag}.png`, png((await whole())[1][1])); }
}
fs.writeFileSync(`${out}/report-${tag}.json`, JSON.stringify(report, null, 1)); console.log("errors", JSON.stringify(errs.slice(0, 3))); await b.close();
