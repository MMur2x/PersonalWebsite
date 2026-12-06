// node trim.mjs <in.glb> <out.glb> [--far]
// Drops what the site never reads from a finished room GLB, without re-encoding anything else:
//   - roughness/metal/occlusion textures on the glowing materials too (the site draws them with no lights or reflections and
//     metalness 0, and their occlusion channel is all 1, so these textures never change a pixel; desk_orm + rightwall_orm:
//     ~300 KB desktop, ~100 KB mobile, all of it before the first frame);
//   - helper nodes: the fairy_light_NN and L_* light empties (lights are baked) and the Start_View camera.
// compress.mjs calls trimDoc() too, so a full rebuild gives the same file.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune, simplifyPrimitive } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

export const HELPERS = /^(fairy_light_\d+|L_[A-Za-z0-9_]+|Start_View)$/;
export async function trimDoc(doc) {
  const root = doc.getRoot(); let orm = 0, nodes = 0;
  for (const m of root.listMaterials()) if (m.getMetallicRoughnessTexture() || m.getOcclusionTexture()) { m.setMetallicRoughnessTexture(null).setOcclusionTexture(null); orm++; }
  for (const n of root.listNodes()) if (HELPERS.test(n.getName()) && !n.getMesh() && !n.listChildren().length) { n.dispose(); nodes++; }
  for (const c of root.listCameras()) c.dispose();
  await doc.transform(prune({ propertyTypes: ["Texture", "Camera", "Accessor"], keepLeaves: true, keepAttributes: true }));
  return { materialsTrimmed: orm, helperNodesRemoved: nodes };
}

// Dense meshes only ever seen from afar get a second, stronger simplification (after compress.mjs's global 0.5): the
// two potted plants (leaf cards with vertex lighting): close-ups unchanged. [ratio, error]. Not the view outside the window:
// at ratio 0.4 the tree's silhouette and facets changed visibly (skills pass, 2026-12).
export const FAR = { plant_left: [0.5, 0.002], shelf_succulent: [0.5, 0.002] };
export async function simplifyFar(doc, far = FAR) {
  await MeshoptSimplifier.ready; const out = {};
  for (const n of doc.getRoot().listNodes()) {
    const f = far[n.getName()], m = n.getMesh(); if (!f || !m) continue;
    const tris = () => m.listPrimitives().reduce((s, p) => s + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute("POSITION").getCount()) / 3, 0);
    const before = tris(); for (const p of m.listPrimitives()) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: f[0], error: f[1], lockBorder: true });
    out[n.getName()] = [before, tris()];
  }
  await doc.transform(prune({ propertyTypes: ["Accessor"], keepAttributes: true }));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [IN, OUT] = process.argv.slice(2);
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(IN), before = fs.statSync(IN).size;
  const r = await trimDoc(doc); if (process.argv.includes("--far")) r.far = await simplifyFar(doc); await io.write(OUT, doc);
  console.log(JSON.stringify({ ...r, before, after: fs.statSync(OUT).size, savedKB: Math.round((before - fs.statSync(OUT).size) / 1024) }));
}
