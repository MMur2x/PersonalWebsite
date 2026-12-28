// node install.mjs <export_dir> <group,group,...>
// Puts a finished export into assets/models: room.glb, room-mobile.glb, the detail tiles, and the lightmaps of the named
// groups only. The other groups keep the files they have: re-encoding an unchanged lightmap still changes it a little and
// made each one ~6% bigger. Also merges the lightmap manifests and writes the models' real sizes (for the loading bar).
import fs from "node:fs"; import path from "node:path";
const [X, list = ""] = process.argv.slice(2), G = list.split(",").filter(Boolean), M = path.resolve(import.meta.dirname, "../../../assets/models");
const cp = (a, b) => fs.copyFileSync(path.join(X, a), path.join(M, b));
for (const f of ["room.glb", "room-mobile.glb", "detail-512.webp", "detail-256.webp"]) cp(f, f);
for (const [prof, glb] of [["desktop", "room.glb"], ["mobile", "room-mobile.glb"]]) {
  const mf = path.join(M, "lightmaps", prof, "manifest.json"), man = JSON.parse(fs.readFileSync(mf)), neu = JSON.parse(fs.readFileSync(path.join(X, "lm_" + prof, "manifest.json")));
  for (const g of G) { man.groups[g] = neu.groups[g]; for (const e of Object.values(neu.groups[g])) cp(`lm_${prof}/${e.file}`, `lightmaps/${prof}/${e.file}`); }
  man.glb = { [prof]: fs.statSync(path.join(M, glb)).size };
  fs.writeFileSync(mf, JSON.stringify(man, null, 1));
}
console.log("installed", G.join(" "));
