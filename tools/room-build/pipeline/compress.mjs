// node compress.mjs <desktop|mobile> <in.glb> <out.glb> [lm_png_dir lm_out_dir]
// Runtime-performance pass: strip live lights (lighting is baked), fix false emissives, size textures per device,
// KTX2 one texture at a time (low RAM), meshopt geometry; mobile also drops normal maps and simplifies heavy meshes.
// v5: drops what the site never reads: roughness/metal/occlusion textures and vertex normals on everything that is drawn
// unlit (MeshBasicMaterial: all but the glowing things), caps a few textures that were bigger than they are ever seen, and
// writes each file's size into the lightmap manifest (the loading bar weighs its parts by them).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRTextureBasisu, EXTMeshoptCompression, KHRLightsPunctual } from "@gltf-transform/extensions";
import { dedup, prune, weld, reorder, quantize, simplify } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";
import { encodeToKTX2 } from "ktx2-encoder";
import { fixMaterials } from "./matfix.mjs";
import { trimDoc, simplifyFar } from "./trim.mjs";
import sharp from "sharp"; import fs from "fs"; import path from "path";

const [PROFILE, IN, OUT, LM_IN, LM_OUT] = process.argv.slice(2);
const MOBILE = PROFILE === "mobile";
const SIZE = MOBILE
  ? { atlasColor: 1024, atlasOrm: 512, color: 512, orm: 512, normal: 0, lightmap: 512 }
  : { atlasColor: 2048, atlasOrm: 1024, color: 1024, orm: 512, normal: 0, lightmap: 1024 };
const GLOWS = /^(screen_|phone_screen|console_led|fairy_bulb|G_.*_glow|lava_|led_strip)/;
const ATLAS = /^(walls|floor|desk|deskwall|window|bed|leftwall|rightwall|frontwall|center|outdoor|closet|pinboard)_(alb|orm|nrm)/;
// textures that were stored bigger than they are ever seen on screen (desktop px; mobile halves them, capped by SIZE)
const CAP = [[/kit_grunge/, 512], [/^instant/, 640], [/^phone(?!_screen)/, 512]];

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

async function ktx(buf, { srgb, normal, max, mips = true }) {   // mips: false for lightmaps (the site samples level 0 only)
  let img = sharp(buf); const m = await img.metadata();
  // fit inside max, then snap both sides to a multiple of 4 (compressed GPU formats reject anything else)
  const k = Math.min(1, max / Math.max(m.width, m.height));
  const tw = Math.max(4, Math.round(m.width * k / 4) * 4), th = Math.max(4, Math.round(m.height * k / 4) * 4);
  if (tw !== m.width || th !== m.height) img = img.resize(tw, th, { fit: "fill" });
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = new Uint8Array(data);
  const opts = normal
    ? { isUASTC: true, isNormalMap: true, enableRDO: true, rdoQualityLevel: 3, needSupercompression: true, generateMipmap: true, isSetKTX2SRGBTransferFunc: false }
    : { isUASTC: false, qualityLevel: srgb ? 128 : 160, compressionLevel: 2, generateMipmap: mips, isSetKTX2SRGBTransferFunc: srgb };
  const out = await encodeToKTX2(px, { ...opts, imageDecoder: async () => ({ data: px, width: info.width, height: info.height }) });
  return { out, w: info.width, h: info.height };
}

const doc = await io.read(IN); const root = doc.getRoot();
// 1. lights are baked into the lightmaps -> no live lights
let lights = 0;
for (const n of root.listNodes()) if (n.getExtension("KHR_lights_punctual")) { n.setExtension("KHR_lights_punctual", null); lights++; }
root.listExtensionsUsed().filter(e => e instanceof KHRLightsPunctual).forEach(e => e.dispose());
// 2. only real light sources glow
const fixed = [];
for (const m of root.listMaterials()) if (!GLOWS.test(m.getName()) && (m.getEmissiveTexture() || m.getEmissiveFactor().some(v => v > 0))) {
  m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]); fixed.push(m.getName());
}
console.log("materials", JSON.stringify(fixMaterials(doc)));
// 3. no normal maps (lighting is baked; they cost a texture fetch + memory per pixel)
if (!SIZE.normal) for (const m of root.listMaterials()) m.setNormalTexture(null);
// 3b. the site draws everything that does not glow with an unlit material (colour x baked light): it never reads their
// roughness/metal/occlusion textures or their vertex normals. Glowing things (screens, bulbs, the moon) keep both.
const glows = m => !!m && (!!m.getEmissiveTexture() || m.getEmissiveFactor().some(v => v > 0));
let ormDropped = 0, normalsDropped = 0;
for (const m of root.listMaterials()) if (!glows(m)) {
  if (m.getMetallicRoughnessTexture() || m.getOcclusionTexture()) ormDropped++;
  m.setMetallicRoughnessTexture(null).setOcclusionTexture(null);
}
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (!glows(p.getMaterial()) && p.getAttribute("NORMAL")) {
  p.setAttribute("NORMAL", null); p.setAttribute("TANGENT", null); normalsDropped++;
}
console.log("unlit: ORM textures dropped from", ormDropped, "materials; normals dropped from", normalsDropped, "primitives");
console.log("trim", JSON.stringify(await trimDoc(doc)));   // glowing materials' unread ORM textures, helper empties, the camera (trim.mjs)
await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: true }), weld());
// simplify: SIMPLIFY="ratio,error" overrides (for A/B tests). Desktop 0.5: measured on Intel Iris Xe, ~4 ms a frame cheaper at the opening view
const [SR, SE] = (process.env.SIMPLIFY || (MOBILE ? "0.5,0.0005" : "0.5,0.0005")).split(",").map(Number);
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: SR, error: SE, lockBorder: true }));
console.log("far simplify [before, after tris]", JSON.stringify(await simplifyFar(doc)));   // the potted plants (trim.mjs FAR)

// 4. textures
const rep = [];
for (const tex of root.listTextures()) {
  const slots = new Set(doc.getGraph().listParentEdges(tex).map(e => e.getName()));
  const name = tex.getName() || tex.getURI();
  const normal = slots.has("normalTexture"), srgb = slots.has("baseColorTexture") || slots.has("emissiveTexture");
  const atlas = ATLAS.test(name);
  let max = normal ? (atlas ? SIZE.normal : SIZE.otherNormal) : srgb ? (atlas ? SIZE.atlasColor : SIZE.color) : (atlas ? SIZE.atlasOrm : SIZE.orm);
  for (const [re, px] of CAP) if (re.test(name)) max = Math.min(max, MOBILE ? px / 2 : px);
  const { out, w, h } = await ktx(Buffer.from(tex.getImage()), { srgb, normal, max });
  tex.setImage(out).setMimeType("image/ktx2");
  if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.(png|jpe?g|webp)$/i, ".ktx2"));
  rep.push({ name, w, h, kb: out.length / 1e3 });
}
doc.createExtension(KHRTextureBasisu).setRequired(true);
// 5a. plant vertex lighting: float RGBA -> normalized uint8 RGBA, same encoding as the lightmap files
const vlm = {};
for (const layer of ["NIGHT", "PRACTICAL", "DESKLAMP", "DAY"]) {
  const accs = new Set();
  root.listMeshes().forEach(m => m.listPrimitives().forEach(p => { const a = p.getAttribute("_LM_" + layer); if (a) accs.add(a); }));
  if (!accs.size) continue;
  const vals = [];
  for (const a of accs) { const arr = a.getArray(); for (let i = 0; i < arr.length; i += 4) vals.push(Math.max(arr[i], arr[i + 1], arr[i + 2])); }
  vals.sort((x, y) => x - y);
  const scale = Math.max(vals[Math.floor(vals.length * 0.998)] || 1, 1e-4);
  for (const a of accs) {
    const src = a.getArray(), dst = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) dst[i] = (i % 4 === 3) ? 255 : Math.round(255 * Math.pow(Math.min(Math.max(src[i], 0) / scale, 1), 1 / 2.2));
    a.setArray(dst).setNormalized(true);
  }
  vlm[layer.toLowerCase()] = +scale.toFixed(6);
}
root.setExtras({ ...root.getExtras(), vertexLightmapScale: vlm, vertexLightmapEncoding: "irradiance = pow(attr.rgb, 2.2) * scale" });
console.log("vertex lightmap scales", JSON.stringify(vlm));
// 5. geometry
// Quantizing moves each mesh's origin to the middle of its own bounds. The things you can use need their Blender origin
// (the closet doors turn on their hinge line), so each gets a parent node, with the original name, at that origin.
const PIVOTS = /^(closet_door_[LR](_in)?|rubik|guitar|record_player_(platter|disc|label|arm))$/;   // records: the record player's moving parts turn on the spindle and the arm's bearing
const pivots = root.listNodes().filter(n => PIVOTS.test(n.getName())).map(n => ({ n, m: n.getMatrix().slice() }));
await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(POSITION|NORMAL|TANGENT|TEXCOORD_\d+)$/ }));
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let v = 0; for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = v; } return o; };
function inv(m) {   // inverse of an affine matrix (column-major): [R t]^-1 = [R^-1  -R^-1 t]
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  const r = [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  const t = [m[12], m[13], m[14]];
  return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0,
    -(r[0] * t[0] + r[3] * t[1] + r[6] * t[2]), -(r[1] * t[0] + r[4] * t[1] + r[7] * t[2]), -(r[2] * t[0] + r[5] * t[1] + r[8] * t[2]), 1];
}
for (const { n, m } of pivots) {
  const name = n.getName(), piv = doc.createNode(name).setMatrix(m), up = n.getParentNode();
  if (up) { up.removeChild(n); up.addChild(piv); } else for (const sc of root.listScenes()) if (sc.listChildren().includes(n)) { sc.removeChild(n); sc.addChild(piv); }
  n.setMatrix(mul(inv(m), n.getMatrix())).setName(name + "_mesh"); piv.addChild(n);
  piv.setExtras({ pivot: true });
}
console.log("pivots kept", pivots.map(p => p.n.getName().replace("_mesh", "")).join(" "));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(OUT, doc);
const texMB = rep.reduce((s, r) => s + r.kb, 0) / 1e3;
console.log(JSON.stringify({ profile: PROFILE, lightsRemoved: lights, emissiveFixed: fixed, textures: rep.length,
  textureMB: +texMB.toFixed(2), glbMB: +(fs.statSync(OUT).size / 1e6).toFixed(2) }));
rep.sort((a, b) => b.kb - a.kb).slice(0, 8).forEach(r => console.log("  big tex", r.name, r.w, Math.round(r.kb), "KB"));

// 6. lightmaps (separate files; the site streams the lamp / day layers after first paint)
if (LM_IN) {
  fs.mkdirSync(LM_OUT, { recursive: true }); let total = 0;
  const man = JSON.parse(fs.readFileSync(path.join(LM_IN, "manifest.json")));
  for (const [g, layers] of Object.entries(man.groups)) for (const [l, e] of Object.entries(layers)) {
    const dst = path.join(LM_OUT, e.file.replace(".png", ".ktx2"));
    if (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(path.join(LM_IN, e.file)).mtimeMs) fs.writeFileSync(dst, (await ktx(fs.readFileSync(path.join(LM_IN, e.file)), { srgb: false, normal: false, max: SIZE.lightmap, mips: false })).out);
    e.file = path.basename(dst); e.size = Math.min(e.size, SIZE.lightmap); e.bytes = fs.statSync(dst).size; total += e.bytes;
  }
  man.glb = { [PROFILE]: fs.statSync(OUT).size };   // for the loading bar (room.js), with each lightmap's bytes
  man.encoding = `linear KTX2 (not sRGB-flagged): irradiance = pow(texel, ${man.gamma || 2.2}) * scale`;
  fs.writeFileSync(path.join(LM_OUT, "manifest.json"), JSON.stringify(man, null, 1));
  console.log("LIGHTMAPS", PROFILE, (total / 1e6).toFixed(2), "MB");
}
