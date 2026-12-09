// node pets_compress.mjs <in_raw.glb> <out.glb>
// The pets' size pass (see pets_build.py): coat textures to KTX2 (the detail map ETC1S, the normal map UASTC), animation
// channels that never move dropped, geometry quantised and meshopt-compressed. _BODY (the site's pattern coordinates)
// stays float so the stripes and spots don't step.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRTextureBasisu, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, prune, resample, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { encodeToKTX2 } from "ktx2-encoder";
import sharp from "sharp"; import fs from "fs";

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

// 2. textures -> KTX2
async function ktx(buf, normal, max) {
  let img = sharp(buf); const m = await img.metadata();
  const s = Math.min(max, m.width); if (s !== m.width) img = img.resize(s, s);
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = new Uint8Array(data);
  const opts = normal
    ? { isUASTC: true, isNormalMap: true, enableRDO: true, rdoQualityLevel: 2, needSupercompression: true, generateMipmap: true, isSetKTX2SRGBTransferFunc: false }
    : { isUASTC: false, qualityLevel: 160, compressionLevel: 2, generateMipmap: true, isSetKTX2SRGBTransferFunc: true };
  return encodeToKTX2(px, { ...opts, imageDecoder: async () => ({ data: px, width: info.width, height: info.height }) });
}
const rep = [];
for (const tex of root.listTextures()) {
  const slots = new Set(doc.getGraph().listParentEdges(tex).map(e => e.getName()));
  const normal = slots.has("normalTexture");
  const out = await ktx(Buffer.from(tex.getImage()), normal, 256);
  tex.setImage(out).setMimeType("image/ktx2"); rep.push(tex.getName() + " " + out.byteLength);
}
if (root.listTextures().length) doc.createExtension(KHRTextureBasisu).setRequired(true);

// 3. geometry
await doc.transform(dedup(), prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder }),
  quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_\d|JOINTS_\d|WEIGHTS_\d|COLOR_\d)$/, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8, quantizeWeight: 8 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(OUT, doc);
console.log(JSON.stringify({ out: OUT, bytes: fs.statSync(OUT).size, droppedChannels: dropped, textures: rep,
  anims: root.listAnimations().map(a => a.getName() + ":" + a.listChannels().length) }));
