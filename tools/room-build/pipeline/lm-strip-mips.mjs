// node lm-strip-mips.mjs <lightmap dir> [...more dirs]
// Drops the mip levels from every lightmap KTX2 in place, keeping level 0 byte for byte, and updates the bytes in the dir's
// manifest.json (the loading bar weighs its parts by them). The site never samples a lightmap's mips: room.src.js loadLM sets
// minFilter = LinearFilter, and the mixing pass reads level 0 only. So the smaller levels were ~30% of every lightmap's
// download, video memory and transcode time for nothing, and the picture stays exactly the same (threejs-asset-pipeline skill).
// For ETC1S (BasisLZ) files the shared codebooks stay as they are and only level 0's image descriptor is kept.
// compress.mjs now writes new lightmaps without mips; this converts the ones already made. Safe to run twice.
import { read, write } from "ktx-parse";
import fs from "fs"; import path from "path";

let before = 0, after = 0, files = 0;
for (const dir of process.argv.slice(2)) {
  const manPath = path.join(dir, "manifest.json"), man = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, "utf8")) : null;
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith(".ktx2"))) {
    const p = path.join(dir, f), buf = fs.readFileSync(p); before += buf.length;
    const c = read(new Uint8Array(buf));
    if (c.levels.length > 1) {
      const perLevel = c.globalData ? c.globalData.imageDescs.length / c.levels.length : 0;   // layers x faces (1 here)
      c.levels = c.levels.slice(0, 1); c.levelCount = 1;
      if (c.globalData) c.globalData.imageDescs = c.globalData.imageDescs.slice(0, perLevel);
      const out = write(c);
      const chk = read(out);   // level 0 must come back byte for byte
      if (chk.levels.length !== 1 || Buffer.compare(Buffer.from(chk.levels[0].levelData), Buffer.from(read(new Uint8Array(buf)).levels[0].levelData)) !== 0) throw new Error("level 0 changed in " + p);
      fs.writeFileSync(p, out); files++;
    }
    after += fs.statSync(p).size;
  }
  if (man) {
    for (const layers of Object.values(man.groups)) for (const e of Object.values(layers)) { const p = path.join(dir, e.file); if (fs.existsSync(p)) e.bytes = fs.statSync(p).size; }
    fs.writeFileSync(manPath, JSON.stringify(man, null, 1));
  }
}
console.log(JSON.stringify({ files, beforeMB: +(before / 1e6).toFixed(3), afterMB: +(after / 1e6).toFixed(3), saved: +((1 - after / before) * 100).toFixed(1) + "%" }));
