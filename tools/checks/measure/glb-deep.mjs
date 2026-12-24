// Deeper look inside a room GLB (Step 4.3): every texture (format, size, bytes, which materials use it, duplicates by content),
// and every vertex attribute with the bytes it takes, so unused data (extra UV sets, vertex colours, tangents, morph targets) shows up.
//   node measure/glb-deep.mjs <file.glb>
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import crypto from "node:crypto";
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(process.argv[2]), root = doc.getRoot();
const texUse = new Map();
for (const m of root.listMaterials()) for (const [slot, t] of [["base", m.getBaseColorTexture()], ["emis", m.getEmissiveTexture()], ["mr", m.getMetallicRoughnessTexture()], ["nrm", m.getNormalTexture()], ["occ", m.getOcclusionTexture()]]) if (t) { if (!texUse.has(t)) texUse.set(t, []); texUse.get(t).push(m.getName() + ":" + slot); }
const hashes = new Map(); let texBytes = 0;
const rows = root.listTextures().map(t => { const img = t.getImage(), h = crypto.createHash("md5").update(img).digest("hex").slice(0, 8); texBytes += img.byteLength; hashes.set(h, (hashes.get(h) || 0) + 1);
  return { name: t.getName() || t.getURI(), mime: t.getMimeType(), size: (t.getSize() || []).join("x"), kB: +(img.byteLength / 1024).toFixed(0), hash: h, usedBy: (texUse.get(t) || []).length ? texUse.get(t).slice(0, 4).join(" ") : "UNUSED" }; });
rows.sort((a, b) => b.kB - a.kB);
console.log("textures:", rows.length, "bytes", (texBytes / 1e6).toFixed(2), "MB; not KTX2:", rows.filter(r => r.mime !== "image/ktx2").length, "; duplicate contents:", [...hashes].filter(([, n]) => n > 1).length, "; unused:", rows.filter(r => r.usedBy === "UNUSED").length);
for (const r of rows) console.log(" ", r.kB.toString().padStart(5), "kB", r.mime.replace("image/", "").padEnd(5), r.size.padEnd(10), r.hash, r.name.slice(0, 28).padEnd(28), r.usedBy.slice(0, 90));
const attr = {}; let morph = 0, hidden = [];
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { morph += p.listTargets().length; for (const s of p.listSemantics()) { const a = p.getAttribute(s); attr[s] = attr[s] || [0, 0]; attr[s][0]++; attr[s][1] += a.getCount() * a.getElementSize() * a.getComponentSize(); } }
console.log("vertex attributes (primitives, decoded bytes):"); for (const [k, v] of Object.entries(attr).sort((a, b) => b[1][1] - a[1][1])) console.log(" ", k.padEnd(14), v[0], (v[1] / 1e6).toFixed(2), "MB");
console.log("morph targets:", morph, "skins:", root.listSkins().length, "animations:", root.listAnimations().length);
const extras = root.listNodes().filter(n => n.getExtras() && Object.keys(n.getExtras()).length).length;
console.log("nodes without mesh or children (empties):", root.listNodes().filter(n => !n.getMesh() && !n.listChildren().length).map(n => n.getName()).join(" "));
console.log("cameras:", root.listCameras().map(c => c.getName()).join(" "), "| nodes with extras:", extras);
