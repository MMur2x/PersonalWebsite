// An exported room GLB checked against the one on the site (export-pipeline skill's checklist, for the web):
//   node checks/export-check.mjs <new.glb> <current.glb>
// - every node the site looks up by name is still there (col_*, spot_*, closet_door_*, the record player, cube and guitar
//   parts: in practice every named node of the current file), with nothing new and unexpected;
// - transforms: no node with a scale other than its current one, no mesh node moved;
// - no empty node without children that the current file does not have (stray empties);
// - triangles per mesh within 10% of the current file, and in total;
// - inside-out parts: closed pieces (every edge shared by exactly two triangles) whose signed volume is negative. Cycles
//   bakes those black (the "black tops" of the closet v2). Only new ones are counted.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const [NEW, CUR] = process.argv.slice(2);
if (!NEW || !CUR) { console.error("usage: node checks/export-check.mjs <new.glb> <current.glb>"); process.exit(1); }

function tris(prim) { const i = prim.getIndices(), p = prim.getAttribute("POSITION"); return i ? i.getCount() / 3 : p.getCount() / 3; }
function insideOut(prim) {   // closed islands with negative signed volume
  const P = prim.getAttribute("POSITION"), I = prim.getIndices(); if (!P) return 0;
  const n = I ? I.getCount() : P.getCount(), idx = k => (I ? I.getScalar(k) : k), v = [0, 0, 0], key = (a, b) => (a < b ? a + "," + b : b + "," + a);
  // weld by position (the exporter splits vertices at UV seams), then flood islands over shared edges
  const pos = new Map(), wid = []; for (let k = 0; k < P.getCount(); k++) { P.getElement(k, v); const h = v.map(x => x.toFixed(5)).join(); if (!pos.has(h)) pos.set(h, pos.size); wid.push(pos.get(h)); }
  const T = []; for (let k = 0; k < n; k += 3) T.push([wid[idx(k)], wid[idx(k + 1)], wid[idx(k + 2)], idx(k), idx(k + 1), idx(k + 2)]);
  const edges = new Map(); T.forEach((t, ti) => [[0, 1], [1, 2], [2, 0]].forEach(([a, b]) => { const e = key(t[a], t[b]); (edges.get(e) || edges.set(e, []).get(e)).push(ti); }));
  const seen = new Uint8Array(T.length); let bad = 0;
  for (let s = 0; s < T.length; s++) {
    if (seen[s]) continue; const st = [s], isl = []; seen[s] = 1;
    while (st.length) { const t = st.pop(); isl.push(t); for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) for (const u of edges.get(key(T[t][a], T[t][b]))) if (!seen[u]) { seen[u] = 1; st.push(u); } }
    let closed = true; for (const t of isl) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) if (edges.get(key(T[t][a], T[t][b])).length !== 2) closed = false;
    if (!closed || isl.length < 4) continue;
    let vol = 0; const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    for (const t of isl) { P.getElement(T[t][3], A); P.getElement(T[t][4], B); P.getElement(T[t][5], C);
      vol += A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]); }
    if (vol < -1e-9) bad++;
  }
  return bad;
}
async function read(f) {
  const doc = await io.read(f), nodes = {}, meshes = {};
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getMesh(); nodes[n.getName()] = { t: n.getTranslation().map(x => +x.toFixed(4)), s: n.getScale().map(x => +x.toFixed(4)), mesh: !!m, kids: n.listChildren().length };
    if (m) meshes[n.getName()] = { tris: m.listPrimitives().reduce((a, p) => a + tris(p), 0), inside: m.listPrimitives().reduce((a, p) => a + insideOut(p), 0) };
  }
  return { nodes, meshes };
}
const a = await read(NEW), b = await read(CUR), fails = [], notes = [];
const missing = Object.keys(b.nodes).filter(k => !(k in a.nodes)), extra = Object.keys(a.nodes).filter(k => !(k in b.nodes));
if (missing.length) fails.push("nodes missing: " + missing.join(", "));
if (extra.length) fails.push("unexpected new nodes: " + extra.join(", "));
for (const k of Object.keys(a.nodes)) if (b.nodes[k]) {
  const x = a.nodes[k], y = b.nodes[k];
  if (x.s.join() !== y.s.join()) fails.push(`scale changed: ${k} ${y.s} -> ${x.s}`);
  if (x.mesh && x.t.join() !== y.t.join()) fails.push(`moved: ${k} ${y.t} -> ${x.t}`);
  if (!x.mesh && !x.kids && y.kids) fails.push(`became an empty with no children: ${k}`);
}
let ta = 0, tb = 0, newInside = 0;
for (const k of Object.keys(a.meshes)) {
  const x = a.meshes[k], y = b.meshes[k] || { tris: 0, inside: 0 }; ta += x.tris; tb += y.tris;
  if (y.tris && Math.abs(x.tris - y.tris) / y.tris > .1) fails.push(`${k}: triangles ${y.tris} -> ${x.tris} (over 10%)`);
  else if (x.tris !== y.tris) notes.push(`${k}: triangles ${y.tris} -> ${x.tris}`);
  if (x.inside > y.inside) { newInside += x.inside - y.inside; fails.push(`${k}: ${x.inside - y.inside} new inside-out closed part(s)`); }
}
const out = { file: NEW, nodes: Object.keys(a.nodes).length, triangles: ta, currentTriangles: tb, change: +((ta - tb) / tb * 100).toFixed(2) + "%", newInsideOut: newInside, notes, fails };
console.log(JSON.stringify(out, null, 1));
console.log(fails.length ? "FAIL" : "PASS");
process.exit(fails.length ? 1 : 0);
