// node detail_ids.mjs <dump.bin> <in.glb> <out.glb> [--phone]   (--phone: no smooth normals, to keep the download small)
// The room's detail layers (detail_maps.mjs) need to know what each surface is made of, and export_room.py has swapped
// the materials for baked atlases by then. This step puts it back: every triangle of the finished room GLB is matched to
// the nearest triangle of the Blender scene (detail_dump.py: original material and object), and each vertex gets
//   _DETAIL (4 x uint8): [entry in DETAIL below, piece number 0-255, grain axis (0 x, 1 y, 2 z, 3 none), 1 = flat]
// Vertices shared by triangles of different entries are split, so the numbers never blend across a triangle.
// Soft, curved things (bedding, cushions, clothes, curtains) also get smooth NORMALs; everything else keeps none and the
// renderer works the facing out from the pixel's neighbours, as before. The table goes in the GLB's extras.detail.
// Runs on the compressed GLB (after compress.mjs), so the atlases, lightmaps and simplified meshes are untouched.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import fs from "node:fs";

// The detail entries. layer: detail_maps.mjs LAYERS; size: metres one tile covers (true size of the scanned swatch);
// col: how much it changes the colour (+-, one standard deviation); bump: how much it lights the relief; sheen, gloss: a
// soft highlight from the key light (0: none; gloss = the highlight's sharpness); tone: per-piece brightness spread
// (wood); grain: the layer runs along each piece's long axis (and end grain shows on the ends); soft: smooth normals.
export const LAYER = { linen: 0, knit: 1, boucle: 2, pile: 3, plaster: 4, oak: 5, nylon: 6, mesh: 7, leather: 8, wool: 9, twill: 10, paper: 11, metal: 12, cork: 13, pebble: 14, fine: 15 };
export const DETAIL = [
  { name: "none", layer: "fine", size: 1, col: 0, bump: 0 },
  { name: "wall", layer: "plaster", size: .45, col: .01, bump: .1 },
  { name: "ceiling", layer: "plaster", size: .45, col: .008, bump: .07 },
  { name: "paint", layer: "fine", size: .25, col: .02, bump: .3, sheen: .1, gloss: 24 },           // trim, doors, sash: satin paint
  { name: "oak", layer: "oak", size: .5, col: .075, bump: .16, sheen: .05, gloss: 20, tone: .07, grain: 1 },
  { name: "floor", layer: "oak", size: .6, col: .06, bump: .18, sheen: .16, gloss: 30, tone: 0, grain: 1 },
  { name: "linen", layer: "linen", size: .27, col: .085, bump: .55, sheen: .035, gloss: 4, soft: 1 },
  { name: "throw", layer: "knit", size: .5, col: .13, bump: .8, soft: 1 },
  { name: "upholstery", layer: "wool", size: .3, col: .09, bump: .6, soft: 1 },
  { name: "boucle", layer: "boucle", size: .32, col: .13, bump: .8, soft: 1 },
  { name: "leather", layer: "leather", size: .35, col: .08, bump: .55, sheen: .07, gloss: 14, soft: 1 },
  { name: "nylon", layer: "nylon", size: .26, col: .08, bump: .45, sheen: .045, gloss: 12, soft: 1 },
  { name: "mesh", layer: "mesh", size: .09, col: .12, bump: .6 },
  { name: "wool", layer: "wool", size: .27, col: .09, bump: .55, soft: 1 },
  { name: "twill", layer: "twill", size: .25, col: .09, bump: .5, soft: 1 },
  { name: "rug", layer: "pile", size: .3, col: .12, bump: .65 },
  { name: "roundrug", layer: "boucle", size: .22, col: .15, bump: .85 },
  { name: "metal", layer: "metal", size: .12, col: .05, bump: .2, sheen: .3, gloss: 30 },
  { name: "plastic", layer: "pebble", size: .06, col: .025, bump: .25, sheen: .05, gloss: 36 },
  { name: "varnish", layer: "oak", size: .35, col: .05, bump: .1, sheen: .06, gloss: 48, tone: .04, grain: 1 },
  { name: "powder", layer: "fine", size: .12, col: .03, bump: .2, sheen: .06, gloss: 24 },   // powder-coated black metal: a shine as strong as steel's turned it grey
  { name: "paper", layer: "paper", size: .2, col: .035, bump: .3 },
  { name: "card", layer: "paper", size: .3, col: .05, bump: .4 },
  { name: "cork", layer: "cork", size: .14, col: .12, bump: .6 },
  { name: "weave", layer: "twill", size: .14, col: .14, bump: .75 },
  { name: "pebbled", layer: "pebble", size: .035, col: .09, bump: .8, sheen: .08, gloss: 10 },
  { name: "terracotta", layer: "pebble", size: .14, col: .07, bump: .4 },
  { name: "leaf", layer: "fine", size: .12, col: .035, bump: .2, sheen: .06, gloss: 16 },
  { name: "sheer", layer: "linen", size: .14, col: .05, bump: .2, soft: 1 },
  { name: "knit", layer: "knit", size: .22, col: .09, bump: .5, soft: 1 },
  { name: "ceramic", layer: "fine", size: .1, col: .015, bump: .15, sheen: .25, gloss: 40 },
  { name: "felt", layer: "wool", size: .18, col: .05, bump: .4 },
  { name: "melamine", layer: "fine", size: .25, col: .015, bump: .15, sheen: .12, gloss: 28 },
  { name: "rubber", layer: "pebble", size: .05, col: .04, bump: .45 },
  { name: "siding", layer: "fine", size: 1.5, col: .05, bump: .2 },
  { name: "foliage", layer: "boucle", size: 1.2, col: .1, bump: 0 },
  { name: "velvet", layer: "pile", size: .15, col: .08, bump: .4, soft: 1 }
];
// original material (or object) -> entry. First match wins; tested on the material name, then 'object:<name>'.
const RULES = [
  [/^(wall_main|wall_accent)/, "wall"], [/^ceiling_pbr/, "ceiling"],
  [/^(trim_white|door_paint|sash_white|house_trim)/, "paint"],
  [/^floor_wood/, "floor"],
  [/^(oak_veneer|turntable_walnut|speaker_walnut|skate_deck)/, "oak"],
  [/^(guitar_top|guitar_side|guitar_dark)/, "varnish"],
  [/^(sheet_bed_fab|duvet_fab|pillow_fab|sheet_fab|duvet_navy|lampshade_linen|chair_linen|cl2_oxford|cl2_tee)/, "linen"],
  [/^throw_fab/, "throw"], [/^headboard_fab/, "upholstery"], [/^accent_pillow_fab/, "boucle"], [/^beanbag_fab/, "leather"],
  [/^(backpack_fab|backpack_trim|cl2_bomber|jacket_lining)/, "nylon"], [/^(chair_mesh|amp_grille|speaker_grille|sneaker_upper)/, "mesh"],
  [/^jacket_fab/, "wool"], [/^(cap_black|accent_fab|cl2_denim|cl2_chino|cl2_fold_denim)/, "twill"],
  [/^(hoodie_jersey|cl2_hoodie|cl2_knit|cl2_fold|cl2_bomber_rib)/, "knit"],
  [/^area_rug/, "rug"], [/^round_rug/, "roundrug"],
  [/^(brushed_steel|streetlamp_metal|alu_spacegrey|chrome|trophy_gold|car_rim|cl2_hook_chrome|cl2_eyelet|tassel_gold|cl2_button_copper)/, "metal"],
  [/^powder_black/, "powder"], [/^(plastic_|console_white|controller_white|kb_body|keycap_|wheel_cream|clock_face|pen_|pin_|cl2_button_pearl|sticker_)/, "plastic"],
  [/^(book_pages|paper_resume|notes_sheet|calendar_print|qr_print|poster_|frame_art_|diploma_paper|project_cards|instant_photo|portrait_photo|snap_|pillow_white|book_cover_|book_#|bookshelf_books|library_books|frame_diploma)/, "paper"],
  [/^(cardboard|shoebox|sleeve_)/, "card"], [/^cork/, "cork"], [/^tapestry_art/, "sheer"], [/^hamper_weave/, "weave"],
  [/^(basketball_leather|tyre)/, "pebbled"], [/^(sneaker_sole|cl2_.*sole|cl2_.*cupsole|cl2_high_gum|cl2_high_midsole|cl2_boot_welt)/, "rubber"],
  [/^(cl2_boot_leather|cl2_low_leather|cl2_boot_toecap|amp_tolex|cl2_high_burgundy|cl2_high_cream)/, "leather"],
  [/^potted_plant_02_pot/, "terracotta"], [/^(potted_plant_02_leaves|potted_plant_04|leaf_green)/, "leaf"],
  [/^sheer_curtain/, "sheer"], [/^(ceramic_mug|lamp_sage|bottle_sage|fan_globe)/, "ceramic"], [/^desk_mat_felt/, "felt"],
  [/^closet_melamine/, "melamine"], [/^cl2_hanger_velvet/, "velvet"],
  [/^siding_/, "siding"], [/^(foliage_)/, "foliage"],
  [/^(vinyl$|guitar_bone|car_paint|clock_red|cl2_zip_dark|laptop_deck)/, "plastic"], [/^(vinyl_label|tape)/, "paper"], [/^jacket_button/, "metal"],
  [/^(cl2_.*lace|cl2_cord|sneaker_accent|cl2_low_heel_tab)/, "twill"], [/^cl2_.*lining/, "felt"], [/^fairy_wire/, "rubber"], [/^lamp_inner/, "paint"],
  // smooth on purpose: glass, liquids, lights and screens, and the street, which is always past the distance the detail fades at
  [/^(car_glass|car_headlight|car_taillight|window_|frame_glass|lava_|streetlamp_glass|coffee|fairy_bulb|lamp_bulb|led_strip|console_led|phone_screen|screen_|road_paint|bark|front_door|chimney_brick|roof_pbr|concrete_walk|grass_night|asphalt_02|moon)/, "none"]
];
const GRAIN_OVERRIDE = { floor_wood_pbr: 2 };   // the floor's boards run along z (the atlas's own boards)

const PHONE = process.argv.includes("--phone"), [DUMP, IN, OUT] = process.argv.slice(2).filter(a => !a.startsWith("--"));
if (!DUMP || !IN || !OUT) { console.error("usage: node detail_ids.mjs <dump.bin> <in.glb> <out.glb>"); process.exit(1); }
const ENTRY = Object.fromEntries(DETAIL.map((d, i) => [d.name, i]));
function entryOf(mat, obj) { for (const [re, e] of RULES) if (re.test(mat) || re.test("object:" + obj)) return ENTRY[e]; unknown.add(mat); return 0; }
const unknown = new Set();

// ---- the Blender scene's triangles
const buf = fs.readFileSync(DUMP), hl = buf.readUInt32LE(0), H = JSON.parse(buf.subarray(4, 4 + hl)), T = H.triangles;
const at = (o, n, A) => new A(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + n * A.BYTES_PER_ELEMENT));
const DP = at(4 + hl, T * 9, Float32Array), DM = at(4 + hl + T * 36, T, Uint16Array), DO = at(4 + hl + T * 38, T, Uint16Array);
// pieces: triangles of one object joined by shared corners (one board, one book, one cushion)
const par = new Int32Array(T * 3).map((_, i) => i);
const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
{ const key = new Map();
  for (let t = 0; t < T; t++) for (let c = 0; c < 3; c++) {
    const o = t * 9 + c * 3, k = DO[t] + ":" + Math.round(DP[o] * 2e3) + "," + Math.round(DP[o + 1] * 2e3) + "," + Math.round(DP[o + 2] * 2e3);
    const v = t * 3 + c, w = key.get(k); if (w === undefined) key.set(k, v); else par[find(v)] = find(w);
    if (c) par[find(t * 3 + c)] = find(t * 3);
  } }
const piece = new Int32Array(T), pmin = new Map(), pmax = new Map();
for (let t = 0; t < T; t++) { const r = find(t * 3); piece[t] = r;
  let a = pmin.get(r), b = pmax.get(r); if (!a) { a = [1e9, 1e9, 1e9]; b = [-1e9, -1e9, -1e9]; pmin.set(r, a); pmax.set(r, b); }
  for (let c = 0; c < 9; c++) { const v = DP[t * 9 + c], ax = c % 3; if (v < a[ax]) a[ax] = v; if (v > b[ax]) b[ax] = v; } }
function hash(n) { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; }
const tri = new Array(T);   // per triangle: [entry, piece byte, grain axis]
for (let t = 0; t < T; t++) {
  const mat = H.materials[DM[t]], obj = H.objects[DO[t]], e = entryOf(mat, obj), d = DETAIL[e];
  let g = 3;
  if (d.grain) { const a = pmin.get(piece[t]), b = pmax.get(piece[t]), s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; g = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2; if (mat in GRAIN_OVERRIDE) g = GRAIN_OVERRIDE[mat]; }
  tri[t] = [e, d.grain ? hash(piece[t] + 7919 * DO[t]) & 255 : 0, g];   // (only wood tells its pieces apart: a constant byte costs nothing to download)
}
// a grid over the triangles' centres; big triangles (walls, floor, the yard) in a list of their own
const CELL = .08, grid = new Map(), big = [];
const ck = (x, y, z) => x + "," + y + "," + z;
for (let t = 0; t < T; t++) {
  const o = t * 9; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let c = 0; c < 9; c++) { const ax = c % 3; lo[ax] = Math.min(lo[ax], DP[o + c]); hi[ax] = Math.max(hi[ax], DP[o + c]); }
  if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) > 1.2) { big.push(t); continue; }
  for (let x = Math.floor(lo[0] / CELL); x <= Math.floor(hi[0] / CELL); x++) for (let y = Math.floor(lo[1] / CELL); y <= Math.floor(hi[1] / CELL); y++) for (let z = Math.floor(lo[2] / CELL); z <= Math.floor(hi[2] / CELL); z++) {
    const k = ck(x, y, z); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(t); }
}
function distTri(px, py, pz, t) {   // squared distance from a point to triangle t (Ericson, Real-Time Collision Detection 5.1.5)
  const o = t * 9, ax = DP[o], ay = DP[o + 1], az = DP[o + 2];
  const abx = DP[o + 3] - ax, aby = DP[o + 4] - ay, abz = DP[o + 5] - az, acx = DP[o + 6] - ax, acy = DP[o + 7] - ay, acz = DP[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; }
  else {
    const bpx = px - DP[o + 3], bpy = py - DP[o + 4], bpz = pz - DP[o + 5], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - DP[o + 6], cpy = py - DP[o + 7], cpz = pz - DP[o + 8], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) { qx = DP[o + 3]; qy = DP[o + 4]; qz = DP[o + 5]; }
    else if (d6 >= 0 && d5 <= d6) { qx = DP[o + 6]; qy = DP[o + 7]; qz = DP[o + 8]; }
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); qx = ax + abx * v; qy = ay + aby * v; qz = az + abz * v; }
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); qx = ax + acx * w; qy = ay + acy * w; qz = az + acz * w; }
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); qx = DP[o + 3] + (DP[o + 6] - DP[o + 3]) * w; qy = DP[o + 4] + (DP[o + 7] - DP[o + 4]) * w; qz = DP[o + 5] + (DP[o + 8] - DP[o + 5]) * w; }
    else { const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w; }
  }
  return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
}
const DN = new Float32Array(T * 3);
for (let t = 0; t < T; t++) DN.set(normalOf0(t), t * 3);
const normalOf = t => [DN[t * 3], DN[t * 3 + 1], DN[t * 3 + 2]];
function normalOf0(t) { const o = t * 9, ux = DP[o + 3] - DP[o], uy = DP[o + 4] - DP[o + 1], uz = DP[o + 5] - DP[o + 2], vx = DP[o + 6] - DP[o], vy = DP[o + 7] - DP[o + 1], vz = DP[o + 8] - DP[o + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; }
const objIndex = new Map(H.objects.map((n, i) => [n, i]));
function nearest(p, n, only) {   // the scene triangle closest to point p, facing like n; only: an object index to stay within
  let best = -1, bd = Infinity;
  const test = t => { if (only >= 0 && DO[t] !== only) return; const al = Math.abs(DN[t * 3] * n[0] + DN[t * 3 + 1] * n[1] + DN[t * 3 + 2] * n[2]);
    const d = distTri(p[0], p[1], p[2], t) + (1 - al) * 4e-4; if (d < bd) { bd = d; best = t; } };
  const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL), cz = Math.floor(p[2] / CELL);
  for (let r = 0; r <= 3 && (best < 0 || r <= 1); r++) {
    for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (let z = cz - r; z <= cz + r; z++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) !== r) continue;
      const l = grid.get(ck(x, y, z)); if (l) for (const t of l) test(t);
    }
  }
  for (const t of big) test(t);
  return [best, bd];
}

// ---- the finished GLB
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(IN), root = doc.getRoot();
const stats = { tris: 0, far: 0, split: 0, soft: 0, byEntry: {} };
const done = new Set(), none = {};   // none: triangles of materials no rule names, listed in extras.detail.unassigned (checks/detail-check.mjs wants it empty)
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh || /^col_/.test(node.getName())) continue;
  if (done.has(mesh)) { console.warn("mesh used twice, kept the first node's numbers:", node.getName()); continue; }
  done.add(mesh);
  const M = node.getWorldMatrix(), base = node.getName().replace(/_mesh$/, "").replace(/\.\d+$/, ""), only = objIndex.has(base) && !/_static$/.test(base) ? objIndex.get(base) : -1;
  const xf = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION"), idxA = prim.getIndices(); if (!pos || !idxA) continue;
    const nv = pos.getCount(), idx = Array.from(idxA.getArray()), nt = idx.length / 3, W = new Array(nv), e3 = [0, 0, 0];
    for (let i = 0; i < nv; i++) W[i] = xf(pos.getElement(i, e3));
    const tv = new Array(nt);   // per triangle: packed [entry, piece, grain, flat]
    const faceN = new Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = W[idx[t * 3]], b = W[idx[t * 3 + 1]], c = W[idx[t * 3 + 2]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; faceN[t] = [nx, ny, nz];
      const p = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      let [best, d] = nearest(p, [nx / l, ny / l, nz / l], only);
      if (best < 0 && only >= 0) [best, d] = nearest(p, [nx / l, ny / l, nz / l], -1);
      stats.tris++; if (best < 0 || d > .03 * .03) stats.far++;
      const [e, h, g] = best < 0 ? [0, 0, 3] : tri[best];
      tv[t] = [e, h, g, DETAIL[e].soft && !PHONE ? 0 : 1];
      const k = best < 0 ? "?" : H.materials[DM[best]]; if (best < 0 || unknown.has(k)) { none[k] = (none[k] || 0) + 1; }
      const nm = DETAIL[e].name; stats.byEntry[nm] = (stats.byEntry[nm] || 0) + 1;
    }
    // split vertices whose triangles disagree
    const owner = new Map(), remap = [], newIdx = new Array(idx.length);
    for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) {
      const v = idx[t * 3 + c], k = v + ":" + tv[t].join(",");
      let nvx = owner.get(k);
      if (nvx === undefined) { nvx = remap.length; remap.push([v, tv[t]]); owner.set(k, nvx); }
      newIdx[t * 3 + c] = nvx;
    }
    stats.split += remap.length - nv;
    if (remap.length !== nv) for (const sem of prim.listSemantics()) {
      const acc = prim.getAttribute(sem), n = acc.getElementSize(), src = acc.getArray(), out = new src.constructor(remap.length * n);
      for (let i = 0; i < remap.length; i++) for (let k = 0; k < n; k++) out[i * n + k] = src[remap[i][0] * n + k];
      prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(out).setNormalized(acc.getNormalized()).setBuffer(acc.getBuffer()));
    }
    const IA = remap.length > 65535 ? Uint32Array : Uint16Array;
    prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(IA.from(newIdx)).setBuffer(idxA.getBuffer()));
    const det = new Uint8Array(remap.length * 4);
    for (let i = 0; i < remap.length; i++) det.set(remap[i][1], i * 4);
    prim.setAttribute("_DETAIL", doc.createAccessor().setType("VEC4").setArray(det).setBuffer(pos.getBuffer()));
    // smooth normals for soft things: area-weighted face normals, shared by corners at the same place with the same entry
    if (tv.some(x => !x[3])) {
      const acc = new Map(), keyOf = i => { const w = W[remap[i][0]]; return remap[i][1][0] + ":" + Math.round(w[0] * 1e4) + "," + Math.round(w[1] * 1e4) + "," + Math.round(w[2] * 1e4); };
      for (let t = 0; t < nt; t++) if (!tv[t][3]) for (let c = 0; c < 3; c++) { const k = keyOf(newIdx[t * 3 + c]); let s = acc.get(k); if (!s) acc.set(k, s = [0, 0, 0]); s[0] += faceN[t][0]; s[1] += faceN[t][1]; s[2] += faceN[t][2]; }
      const R = M, n3 = new Int8Array(remap.length * 3);
      for (let i = 0; i < remap.length; i++) {
        let n = [0, 1, 0];
        if (!remap[i][1][3]) { const s = acc.get(keyOf(i)); if (s) n = s; }
        // (flat things keep any normal: the renderer uses the pixel's neighbours for them, flag in _DETAIL.w)
        // the renderer turns a local normal into a world one with inverse(M3)^T, so the local one is M3^T times the world one
        let lx = R[0] * n[0] + R[1] * n[1] + R[2] * n[2], ly = R[4] * n[0] + R[5] * n[1] + R[6] * n[2], lz = R[8] * n[0] + R[9] * n[1] + R[10] * n[2];
        const l = Math.hypot(lx, ly, lz) || 1; n3[i * 3] = Math.round(lx / l * 127); n3[i * 3 + 1] = Math.round(ly / l * 127); n3[i * 3 + 2] = Math.round(lz / l * 127);
      }
      prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(n3).setNormalized(true).setBuffer(pos.getBuffer()));
      stats.soft++;
    }
  }
}
root.setExtras(Object.assign({}, root.getExtras(), { detail: { layers: Object.keys(LAYER), entries: DETAIL.map(d => [LAYER[d.layer], d.size, d.col || 0, d.bump || 0, d.sheen || 0, d.gloss || 1, d.tone || 0, d.grain ? 1 : 0]), names: DETAIL.map(d => d.name), unassigned: none } }));
await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(OUT, doc);
console.log(JSON.stringify({ ...stats, none, inMB: +(fs.statSync(IN).size / 1e6).toFixed(3), outMB: +(fs.statSync(OUT).size / 1e6).toFixed(3) }));
