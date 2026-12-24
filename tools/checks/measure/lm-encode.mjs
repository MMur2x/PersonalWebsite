// Re-encode PNG lightmaps (lm_convert.py output) to KTX2 exactly as compress.mjs does, with a chosen ETC1S quality per layer,
// for size / quality experiments:  node measure/lm-encode.mjs <lm_png_dir> <out_dir> <desktop|mobile> [--q=160] [--layers=night,day] [--clevel=2]
import fs from "node:fs"; import path from "node:path";
import sharp from "sharp"; import { encodeToKTX2 } from "ktx2-encoder";
const [IN, OUT, PROFILE] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const Q = +(opt("q") || 160), CL = +(opt("clevel") || 2), LAYERS = (opt("layers") || "night,practical,desklamp,day").split(","), MAX = PROFILE === "mobile" ? 512 : 1024;
fs.mkdirSync(OUT, { recursive: true });
const man = JSON.parse(fs.readFileSync(path.join(IN, "manifest.json"))); const tot = {};
for (const [g, layers] of Object.entries(man.groups)) for (const [l, e] of Object.entries(layers)) {
  if (!LAYERS.includes(l)) continue;
  let img = sharp(fs.readFileSync(path.join(IN, e.file))); const m = await img.metadata();
  const k = Math.min(1, MAX / Math.max(m.width, m.height)), tw = Math.max(4, Math.round(m.width * k / 4) * 4), th = Math.max(4, Math.round(m.height * k / 4) * 4);
  if (tw !== m.width || th !== m.height) img = img.resize(tw, th, { fit: "fill" });
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const px = new Uint8Array(data);
  const out = await encodeToKTX2(px, { isUASTC: false, qualityLevel: Q, compressionLevel: CL, generateMipmap: true, isSetKTX2SRGBTransferFunc: false, imageDecoder: async () => ({ data: px, width: info.width, height: info.height }) });
  fs.writeFileSync(path.join(OUT, e.file.replace(".png", ".ktx2")), out); tot[l] = (tot[l] || 0) + out.length;
}
console.log(JSON.stringify({ profile: PROFILE, q: Q, kB: Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, Math.round(v / 1024)])) }));
