// node look/montage.mjs <out.png> <crop x,y,w,h | full> <scale> <img...>: before/after pictures side by side, two to a row
import sharp from "sharp";
const [out, crop, sc, ...imgs] = process.argv.slice(2); const s = +sc;
const tiles = [];
for (const f of imgs) { let im = sharp(f); if (crop !== "full") { const [x, y, w, h] = crop.split(",").map(Number); im = im.extract({ left: x, top: y, width: w, height: h }); }
  const b = await im.toBuffer(); const m = await sharp(b).metadata(); tiles.push({ b: await sharp(b).resize(Math.round(m.width * s)).toBuffer(), w: Math.round(m.width * s), h: Math.round(m.height * s) }); }
const W = tiles[0].w, H = tiles[0].h, cols = Math.min(2, tiles.length), rows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: W * cols + 4 * (cols - 1), height: H * rows + 4 * (rows - 1), channels: 3, background: "#fff" } })
  .composite(tiles.map((t, i) => ({ input: t.b, left: (i % cols) * (W + 4), top: Math.floor(i / cols) * (H + 4) }))).png().toFile(out);
console.log(out);
