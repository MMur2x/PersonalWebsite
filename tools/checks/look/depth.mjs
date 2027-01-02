// Does an object read as a solid, separate thing standing on its surface? Depth Anything V2 Small looks at a plain screenshot
// and guesses how far everything is, the way a person does from a picture; the guess is compared with the true distances, which
// three.js knows. It measures SHAPE AND SEPARATION ONLY. It says nothing about lighting: use measure/light-match.mjs for that.
//   node look/depth.mjs <url> <object> [out-dir] [--hour=13] [--ref=photo.jpg] [--from=x,y,z] [--json]
// <object>: see lib/object.mjs (bag / backpack, chair, mug, cat, dog:puppy, sneakers, any scene name, or a box).
// The model (Apache-2.0, about 95 MB) is downloaded once into the git-ignored tmp/depth-anything and runs on the processor.
// Its numbers have no unit: inverse distance up to an unknown scale and offset, so it is always fitted to the truth first and
// never read as metres. Per angle it prints:
//   form     how well the relief inside the outline follows the truth (correlation, 1 = the same)
//   relief   how deep the object looks against how deep it is, on the scale of its surroundings (1 = right, near 0 = flat)
//   outline  how big the step at the edges looks against how big it is (1 = right, near 0 = it melts into what is behind)
//   contact  the step it sees where the object really touches, in % of the distance (near 0 = it sits; large = it floats)
// and once: the real gap under the object. Writes <object>-depth.png: screenshot | estimated | true | difference, a row per angle.
import { launch, device, openRoom, catchErrors, wait, opt, flag } from "../lib/lib.mjs";
import { target, install, views, look, snap, truth, W, H } from "../lib/object.mjs";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import sharp from "sharp";

/* the limits: the worst of the three baked objects (backpack, desk chair, desk mug), with a little room. Measured, not chosen:
   see .claude/skills/depth-anything/SKILL.md. Each is for the average of the three angles. */
export const LIMITS = { form: .65, relief: .8, outline: .8, contact: 2.5, gapMm: 5 };

const here = path.dirname(fileURLToPath(import.meta.url)), TMP = path.resolve(here, "../../../tmp");
export async function estimator() {
  const { pipeline, env, RawImage } = await import("@huggingface/transformers"); env.cacheDir = path.join(TMP, "depth-anything");
  const run = await pipeline("depth-estimation", "onnx-community/depth-anything-v2-small-ONNX", { device: "cpu", dtype: "fp32" });
  return async (rgb, w, h) => { const r = await run(new RawImage(new Uint8ClampedArray(rgb), w, h, 3)), t = r.predicted_depth, [hh, ww] = t.dims.slice(-2); if (ww !== w || hh !== h) throw new Error("unexpected depth size " + t.dims); return Float32Array.from(t.data); };
}
const fit = (X, Y) => { let n = X.length, sx = 0, sy = 0, xx = 0, xy = 0, yy = 0; for (let i = 0; i < n; i++) { sx += X[i]; sy += Y[i]; xx += X[i] * X[i]; xy += X[i] * Y[i]; yy += Y[i] * Y[i]; } const cx = xx - sx * sx / n, cxy = xy - sx * sy / n, cy = yy - sy * sy / n, a = cxy / (cx || 1e-9); return { a, b: (sy - a * sx) / n, r: cxy / Math.sqrt(cx * cy || 1e-12) }; };
const mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length), R2 = x => x === null || Number.isNaN(x) ? null : +x.toFixed(2);

export function compare(est, T) {
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let i = 0; i < W * H; i++) if (T.own[i] === 2) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 <= x0) return null; const mx = (x1 - x0) * .4 | 0, my = (y1 - y0) * .4 | 0, X = [], Y = [], ox = [], oy = [];
  for (let y = Math.max(0, y0 - my); y < Math.min(H, y1 + my); y++) for (let x = Math.max(0, x0 - mx); x < Math.min(W, x1 + mx); x++) { const i = y * W + x; if (T.own[i]) { X.push(T.inv[i]); Y.push(est[i]); } }
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H ? T.own[y * W + x] : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (T.own[i] === 2 && at(x - 3, y) === 2 && at(x + 3, y) === 2 && at(x, y - 3) === 2 && at(x, y + 3) === 2) { ox.push(T.inv[i]); oy.push(est[i]); } }
  const around = fit(X, Y), inside = fit(ox, oy), stepT = [], stepE = [], con = [], D = 5;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (at(x, y) === 2) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (at(x + dx, y + dy) !== 1) continue; const a = (y - dy * D) * W + x - dx * D, o = (y + dy * D) * W + x + dx * D; if (at(x - dx * D, y - dy * D) !== 2 || at(x + dx * D, y + dy * D) !== 1) continue;
    const e = y * W + x, f = (y + dy) * W + x + dx, edge = (T.inv[e] - T.inv[f]) / T.inv[e], t = (T.inv[a] - T.inv[o]) / T.inv[a], s = (est[a] - est[o]) / around.a / T.inv[a];
    if (edge > .04) { stepT.push(t); stepE.push(s); } else if (Math.abs(edge) < .012 && dy >= 0) con.push(s - t);
  }
  return { form: R2(inside.r), relief: R2(inside.a / around.a), outline: stepT.length > 30 ? R2(mean(stepE) / mean(stepT)) : null, contact: con.length > 15 ? +(mean(con) * 100).toFixed(1) : null, px: ox.length, box: [x0, y0, x1, y1], around };
}
const grey = (v, lo, hi) => { const g = Math.max(0, Math.min(255, 255 * (v - lo) / (hi - lo || 1))); return [g, g, g]; };
async function panels(shot, est, T, c, label) {
  const [x0, y0, x1, y1] = c.box, m = .3, cx0 = Math.max(0, Math.floor(x0 - (x1 - x0) * m)), cx1 = Math.min(W, Math.ceil(x1 + (x1 - x0) * m)), cy0 = Math.max(0, Math.floor(y0 - (y1 - y0) * m)), cy1 = Math.min(H, Math.ceil(y1 + (y1 - y0) * m));
  const E = est.map(v => (v - c.around.b) / c.around.a), vals = []; for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) if (T.own[y * W + x]) vals.push(T.inv[y * W + x]); vals.sort((a, b) => a - b); const lo = vals[vals.length * .02 | 0], hi = vals[vals.length * .99 | 0];
  const draw = f => { const o = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) { const q = f(i); o[i * 3] = q[0]; o[i * 3 + 1] = q[1]; o[i * 3 + 2] = q[2]; } return o; };
  const edge = i => T.own[i] === 2 && (T.own[i + 1] !== 2 || T.own[i - 1] !== 2 || T.own[i + W] !== 2 || T.own[i - W] !== 2);
  const P = [shot, draw(i => grey(E[i], lo, hi)), draw(i => T.own[i] ? grey(T.inv[i], lo, hi) : [0, 0, 0]),
    draw(i => { if (edge(i)) return [255, 255, 255]; if (!T.own[i]) return [30, 30, 30]; const d = (E[i] - T.inv[i]) / (hi - lo) * 2.2, k = Math.max(-1, Math.min(1, d)); return k > 0 ? [60 + 195 * k, 60, 60] : [60, 60 - 20 * k, 60 - 195 * k]; })];
  const out = []; for (const b of P) out.push(await sharp(Buffer.from(b), { raw: { width: W, height: H, channels: 3 } }).extract({ left: cx0, top: cy0, width: cx1 - cx0, height: cy1 - cy0 }).resize(360, 300, { fit: "contain", background: "#111" }).png().toBuffer());
  const txt = `<svg width="1440" height="22"><rect width="1440" height="22" fill="#111"/><text x="6" y="16" font-family="Arial" font-size="13" fill="#fff">${label}   screenshot | estimated (light = near) | true | difference (red: looks nearer than it is, blue: farther)</text></svg>`;
  return sharp({ create: { width: 1440, height: 322, channels: 3, background: "#111" } }).composite([{ input: Buffer.from(txt), left: 0, top: 0 }, ...out.map((b, i) => ({ input: b, left: i * 360, top: 22 }))]).png().toBuffer();
}

export function verdict(rows, gap) {
  const avg = k => { const a = rows.map(r => r[k]).filter(x => x !== null); return a.length ? +mean(a).toFixed(2) : null; }, v = { form: avg("form"), relief: avg("relief"), outline: avg("outline"), contact: avg("contact") }, say = [];
  if (v.form < LIMITS.form || v.relief < LIMITS.relief) say.push("looks FLAT or misshapen: the shading is too even, or the forms are not where the light says they are");
  if (v.outline !== null && v.outline < LIMITS.outline) say.push("MERGES with what is behind it: weak outline, too little contrast or no contact shadow");
  const realGap = gap && gap.nearestMm > LIMITS.gapMm;
  if (v.contact !== null && v.contact > LIMITS.contact) say.push("looks like it FLOATS: " + (realGap ? "there is a real gap of " + gap.nearestMm + " mm under it" : "it does touch, so the contact shadow is missing or too weak"));
  else if (realGap) say.push("there is a REAL GAP of " + gap.nearestMm + " mm under it");
  return { ...v, gap, pass: !say.length, say };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), [url, want, out = path.join(TMP, "depth")] = args.filter(a => !a.startsWith("--"));
  if (!url || !want) { console.error("usage: node look/depth.mjs <url> <object> [out-dir] [--hour=13] [--ref=photo.jpg] [--from=x,y,z] [--json]"); process.exit(2); }
  fs.mkdirSync(out, { recursive: true }); const b = await launch({ window: "1460,1000", gpu: true, awake: true }), p = (await b.pages())[0], errs = catchErrors(p, { warn: false });
  try {
    await device(p, "desk"); await openRoom(p, url.replace(/[?&]debug\b/, ""), { revealed: true }); await p.evaluate(h => Room.time(h), +(opt(args, "hour") || 13));
    const T = await target(p, want); await install(p); const box = await p.evaluate(T => __meas.tris(T), T); if (!box) throw new Error(`nothing called "${want}" in the room`);
    const gap = await p.evaluate(b => __meas.gap(b), box), from = opt(args, "from") ? opt(args, "from").split(",").map(Number) : null, est = await estimator(), rows = [], sheet = [];
    for (const v of await views(p, box, T, from)) {
      await look(p, v, box); await wait(900); await p.evaluate(T => __meas.tris(T), T); const shot = await snap(p), t = await truth(p), e = await est(shot, W, H), c = compare(e, t); if (!c) { console.log(v.name, "the object is hidden from here"); continue; }
      rows.push({ angle: v.name, form: c.form, relief: c.relief, outline: c.outline, contact: c.contact, px: c.px }); sheet.push(await panels(shot, e, t, c, `${want}, ${v.name}`));
    }
    if (opt(args, "ref")) {   // a photo of the real thing in a similar pose: the two estimates side by side, to compare the forms by eye
      const im = sharp(opt(args, "ref")).removeAlpha().resize(W, H, { fit: "contain", background: "#777" }), raw = await im.raw().toBuffer(), e = await est(raw, W, H), s = [...e].sort((a, b) => a - b), lo = s[s.length * .05 | 0], hi = s[s.length * .99 | 0], g = Buffer.alloc(W * H * 3); e.forEach((v, i) => g.set(grey(v, lo, hi), i * 3));
      const q = x => sharp(x, { raw: { width: W, height: H, channels: 3 } }).resize(720, 300, { fit: "contain", background: "#111" }).png().toBuffer();
      sheet.push(await sharp({ create: { width: 1440, height: 322, channels: 3, background: "#111" } }).composite([{ input: Buffer.from(`<svg width="1440" height="22"><text x="6" y="16" font-family="Arial" font-size="13" fill="#fff">reference photo, and the same model's estimate of it</text></svg>`), left: 0, top: 0 }, { input: await q(raw), left: 0, top: 22 }, { input: await q(g), left: 720, top: 22 }]).png().toBuffer());
    }
    const file = path.join(out, want.replace(/[^\w-]+/g, "-") + "-depth.png"), R = verdict(rows, gap);
    await sharp({ create: { width: 1440, height: 322 * sheet.length, channels: 3, background: "#111" } }).composite(sheet.map((s, i) => ({ input: s, left: 0, top: i * 322 }))).png().toFile(file);
    if (flag(args, "json")) console.log(JSON.stringify({ object: want, rows, ...R, file })); else { console.table(rows); console.log("average", JSON.stringify({ form: R.form, relief: R.relief, outline: R.outline, contact: R.contact }), "gap", JSON.stringify(R.gap)); console.log((R.pass ? "PASS " : "FAIL ") + want + " depth: " + (R.pass ? "reads as a solid, separate object on its surface" : R.say.join("; "))); console.log(file); }
    if (errs.length) console.log("page errors:", errs.slice(0, 3)); process.exitCode = R.pass ? 0 : 1;
  } finally { await b.close(); }
}
