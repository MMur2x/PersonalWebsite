// node pets_compress.mjs <in_raw.glb> <out.glb>
// The pets' size pass (see pets_build.py): animation channels that never move dropped, geometry quantised and meshopt-compressed.
// _BODY (the site's pattern coordinates) stays float so the stripes and spots don't step. There are no textures.
import { NodeIO, PropertyType } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, prune, resample, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import fs from "fs";

const [IN, OUT] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(IN); const root = doc.getRoot();

// 1. animation: resample (drops keys that interpolation already gives), then drop channels that stay at the rest pose
await doc.transform(resample({ tolerance: 1e-4 }));
let dropped = 0;
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
for (const anim of root.listAnimations()) for (const ch of anim.listChannels()) {
  const node = ch.getTargetNode(), path = ch.getTargetPath(), out = ch.getSampler().getOutput();
  const n = { translation: 3, rotation: 4, scale: 3 }[path]; if (!n || !node) continue;
  const rest = path === "translation" ? node.getTranslation() : path === "rotation" ? node.getRotation() : node.getScale();
  let still = true; const a = out.getArray();
  for (let i = 0; i < a.length && still; i += n) still = same(Array.from(a.slice(i, i + n)), rest);
  if (still) { ch.getSampler().dispose(); ch.dispose(); dropped++; }
}

// 2. geometry (the coat's and the eyes' materials are both blank, told apart only by name: not merged)
await doc.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.SKIN] }), prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder }),
  quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_\d|JOINTS_\d|WEIGHTS_\d|COLOR_\d|_MARK|_FLOW)$/, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8, quantizeWeight: 8, quantizeGeneric: 8 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(OUT, doc);
console.log(JSON.stringify({ out: OUT, bytes: fs.statSync(OUT).size, droppedChannels: dropped,
  anims: root.listAnimations().map(a => a.getName() + ":" + a.listChannels().length) }));
