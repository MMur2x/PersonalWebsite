// node detail_maps.mjs <src_dir> <out_dir>
// The room's detail layers: one greyscale tile per material (linen, knit, boucle, pile, plaster, oak, nylon, mesh,
// leather, wool, twill, paper, metal, cork, pebble, fine), mid-grey = no change. The renderer uses each as a small
// brightness change and as a height for bump lighting. Scanned layers come from Poly Haven (CC0, CREDITS.md):
// their Displacement and Diffuse maps, high-passed so only the weave or grain is left. The rest are drawn here.
// Writes <out_dir>/detail-<512|256>.webp: the layers in a 4 x 4 grid. The renderer decodes it once to plain pixels, cuts out
// the layers into a texture array and builds the mipmaps on the GPU. detail-<size>.png: the same, to look at.
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const [SRC, OUT] = process.argv.slice(2);
if (!SRC || !OUT) { console.error("usage: node detail_maps.mjs <src_dir> <out_dir>"); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const N = 1024;   // working size

// the layers, in order (the renderer's DETAIL table uses these numbers). scan: [Poly Haven id, weight of the height map, weight of the colour map]
export const LAYERS = [
  { name: "linen", scan: ["rough_linen", .65, .35] },
  { name: "knit", draw: "knit" },
  { name: "boucle", draw: "boucle" },
  { name: "pile", scan: ["velour_velvet", .5, .5] },
  { name: "plaster", draw: "plaster" },
  { name: "oak", scan: ["white_oak_veneer", .35, .65] },
  { name: "nylon", scan: ["terlenka", .6, .4] },
  { name: "mesh", scan: ["waffle_pique_cotton", .7, .3] },
  { name: "leather", scan: ["fabric_leather_02", .6, .4], hp: 6 },
  { name: "wool", scan: ["caban", .5, .5] },
  { name: "twill", scan: ["denim_fabric_03", .55, .45] },
  { name: "paper", draw: "paper" },
  { name: "metal", draw: "metal" },
  { name: "cork", draw: "cork" },
  { name: "pebble", draw: "pebble" },
  { name: "fine", draw: "fine" }
];

async function grey(file) {   // N x N floats 0..1
  const { data } = await sharp(file).resize(N, N, { fit: "fill", kernel: "lanczos3" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return Float32Array.from(data, v => v / 255);
}
function blurWrap(a, r) {   // box blur x3 with wrap-around (keeps the tile seamless)
  let src = a, tmp = new Float32Array(N * N);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < N; y++) { let s = 0; for (let k = -r; k <= r; k++) s += src[y * N + ((k + N) % N)];
      for (let x = 0; x < N; x++) { tmp[y * N + x] = s / (2 * r + 1); s += src[y * N + ((x + r + 1) % N)] - src[y * N + ((x - r + N) % N)]; } }
    const o = new Float32Array(N * N);
    for (let x = 0; x < N; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[((k + N) % N) * N + x];
      for (let y = 0; y < N; y++) { o[y * N + x] = s / (2 * r + 1); s += tmp[((y + r + 1) % N) * N + x] - tmp[((y - r + N) % N) * N + x]; } }
    src = o;
  }
  return src;
}
function highpass(a, r) { const b = blurWrap(a, r); return a.map((v, i) => v - b[i]); }
function norm(a) { let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) || 1; return a.map(v => (v - m) / s); }
// periodic value noise on the tile (period p cells), smooth
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }
function vnoise(px, py, seed) {   // px, py: cells across the tile (integers, so it wraps)
  const r = rng(seed), g = Float32Array.from({ length: px * py }, r), o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * px, fy = y / N * py, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    const a = g[y0 * px + x0], b = g[y0 * px + x1], c = g[y1 * px + x0], d = g[y1 * px + x1];
    o[y * N + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  return o;
}
function fbm(base, oct, seed, ax = 1, ay = 1) { const o = new Float32Array(N * N); let amp = 1;
  for (let i = 0; i < oct; i++) { const n = vnoise(base * ax << i, base * ay << i, seed + i * 101); for (let k = 0; k < o.length; k++) o[k] += n[k] * amp; amp *= .5; } return o; }
function blobs(count, rmin, rmax, seed) {   // random round bumps on the torus (cork granules, pebbles)
  const r = rng(seed), o = new Float32Array(N * N);
  for (let i = 0; i < count; i++) {
    const cx = r() * N, cy = r() * N, rad = rmin + (rmax - rmin) * r(), h = .6 + .4 * r(), R = Math.ceil(rad);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const d = Math.hypot(dx, dy) / rad; if (d >= 1) continue;
      const x = ((Math.round(cx) + dx) % N + N) % N, y = ((Math.round(cy) + dy) % N + N) % N, v = h * Math.sqrt(1 - d * d); if (v > o[y * N + x]) o[y * N + x] = v; }
  }
  return o;
}
const DRAW = {
  // eggshell paint rolled on: a soft, low stipple of ~2 mm (never sharp grains: that reads as stucco), and the faint bands of the roller's laps
  plaster: () => { const st = norm(blurWrap(highpass(fbm(110, 2, 11), 5), 2)), lap = norm(fbm(3, 2, 17, 1, 1)); return st.map((v, i) => .85 * v + .5 * lap[i]); },
  paper: () => { const f = norm(highpass(fbm(128, 3, 23), 3)), s = norm(highpass(fbm(256, 1, 29, 1, .125), 2)); return f.map((v, i) => .7 * v + .5 * s[i]); },
  metal: () => { const w = fbm(8, 2, 37); return norm(highpass(fbm(512, 1, 31, 1 / 64, 1), 1)).map((v, i) => v + .25 * (w[i] - .5)); },
  // small round loops of uneven yarn, no rows or bands (the scanned boucle was a plaid cloth: its stripes showed across a cushion)
  boucle: () => { const a = norm(highpass(blobs(9000, 6, 13, 61), 14)), f = norm(highpass(fbm(128, 2, 67), 3)); return a.map((v, i) => (v < 0 ? .4 * v : v) + .45 * f[i]); },   // the gaps between loops kept shallow: deep ones look like cracks
  cork: () => { const b = blobs(9000, 2, 6, 41), n = fbm(64, 3, 43); return norm(highpass(b, 8)).map((v, i) => v + .6 * (n[i] - .9)); },
  pebble: () => norm(highpass(blobs(14000, 3, 5, 47), 6)),
  fine: () => norm(highpass(fbm(128, 2, 53), 3)),
  // stockinette knit: columns of V-shaped stitches (two slanted legs each), 32 across and 40 down the tile, with fibre fuzz
  knit: () => {
    const o = new Float32Array(N * N), CW = N / 32, CH = N / 40, fz = highpass(fbm(256, 2, 59), 2), legs = [[.28, 1], [.72, -1]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = Math.floor(x / CW), cy = y / CH; let h = 0;
      for (let r = Math.floor(cy) - 1; r <= Math.floor(cy) + 1; r++) for (const [lx, sgn] of legs) {
        const u0 = (x - (cx + lx) * CW) / CW, v0 = (y - (r + .5) * CH) / CH, c = Math.cos(.5), s = Math.sin(.5) * sgn;
        const u = u0 * c - v0 * s, v = u0 * s + v0 * c, d = (u / .2) ** 2 + (v / .62) ** 2;
        if (d < 1) h = Math.max(h, Math.sqrt(1 - d));
      }
      o[y * N + x] = h + .35 * fz[y * N + x];
    }
    return o;
  }
};

const layers = [];
for (const L of LAYERS) {
  let d;
  if (L.scan) {
    const [id, wh, wc] = L.scan;
    const hp = L.hp || 24;   // high-pass radius (px of 1024): keeps the weave or grain, drops the swatch's own folds and light
    const h = norm(highpass(await grey(path.join(SRC, `${id}_Displacement_1k.jpg`)), hp));
    const c = norm(highpass(await grey(path.join(SRC, `${id}_Diffuse_1k.jpg`)), hp));
    d = h.map((v, i) => wh * v + wc * c[i]);
  } else d = DRAW[L.draw]();
  if (L.name === "leather") {   // the scan has a sewn seam down it: cover it with plain hide from further along, blended at the edges
    const o = d.slice(), at = Math.round(N * .395), half = 60, from = 330;
    for (let y = 0; y < N; y++) for (let x = at - half; x <= at + half; x++) { const w = Math.min(1, (half - Math.abs(x - at)) / 25); o[y * N + x] = d[y * N + x] * (1 - w) + d[y * N + (x + from) % N] * w; }
    d = o;
  }
  d = norm(norm(d).map(v => Math.max(-3, Math.min(3, v))));   // a few stray scan marks must not set the scale (they left the nylon almost blank)
  layers.push(Uint8ClampedArray.from(d, v => 128 + v * 40));   // mid-grey 128, one standard deviation = 40 levels
  console.log("layer", layers.length - 1, L.name);
}
const COLS = 4, ROWS = Math.ceil(LAYERS.length / COLS);   // a 4 x 4 grid: layer i at column i % 4, row i / 4
const Q = { 512: 34, 256: 38 };   // WebP: the relief needs smooth slopes, and ETC1S keeps only one per 4x4 block
for (const S of [512, 256]) {
  const W = S * COLS, H = S * ROWS, grid = Buffer.alloc(W * H, 128);
  for (let li = 0; li < layers.length; li++) {
    const t = await sharp(Buffer.from(layers[li].buffer), { raw: { width: N, height: N, channels: 1 } }).resize(S, S, { kernel: "lanczos3" }).extractChannel(0).raw().toBuffer();   // one channel: sharp hands back three after a resize
    if (t.length !== S * S) throw new Error(`${LAYERS[li].name}: ${t.length} bytes for ${S} x ${S}`);   // three read as one squashed every tile into lines
    const ox = (li % COLS) * S, oy = Math.floor(li / COLS) * S;
    for (let y = 0; y < S; y++) t.copy(grid, (oy + y) * W + ox, y * S, y * S + S);
  }
  fs.writeFileSync(path.join(OUT, `detail-${S}.png`), await sharp(grid, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer());
  const k = await sharp(grid, { raw: { width: W, height: H, channels: 1 } }).webp({ quality: Q[S], effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(OUT, `detail-${S}.webp`), k);
  console.log(`detail-${S}.webp`, (k.byteLength / 1024).toFixed(0), "KB,", layers.length, "layers of", S, "px");
}
