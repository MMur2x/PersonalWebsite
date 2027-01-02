// Is an object lit like the room around it? Measured on the picture itself, at six hours, with the lamps on and (at night) off:
// the picture is taken in linear light and divided by the surface's own colour, which leaves only the light that falls on it.
// That light is compared with the light on the surface the object stands on, a little way from its shadow.
//   node measure/light-match.mjs <url> <object> [out-dir] [--hours=6.5,9,12.5,17.5,19.5,22.5] [--base=#6f757c] [--from=x,y,z] [--json]
// <object>: see lib/object.mjs. --base: the object's own colour, for things whose colour is made by a shader (pets know theirs).
//   ratio    light on the object / light on the surface beside it (should stay about the same at every hour)
//   colour   how much warmer (over 1) or cooler (under 1) the object's light is than its surroundings' (red / blue, divided)
//   angle    degrees between where the object's lit side faces and where the room's light comes from (lightAt). Judged by day
//            only: at night a dozen lamps and string lights share the work, and the baked objects themselves are up to 139 off
//   contact  light right at its foot / light a little way off (under 1: there is a contact shadow)
//   lean     how much darker the surface is on the side away from the light than on the lit side (over 0: the shadow leans away)
//   blown, crushed   % of its pixels that are pure white / pure black on screen
// It is about LIGHT; look/depth.mjs is about shape. A new object needs both.
import { launch, device, openRoom, catchErrors, wait, opt, flag } from "../lib/lib.mjs";
import { target, install, views, look, snap, truth, calmLight, lin, W, H } from "../lib/object.mjs";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath, pathToFileURL } from "node:url"; import sharp from "sharp";

/* the limits: what three baked objects (backpack, desk chair, desk mug) measure, the worst of them with a little room. See
   .claude/skills/depth-anything/SKILL.md for the numbers. */
export const LIMITS = { ratio: [.16, 2.4], steady: 2.8, colour: [.6, 1.35], angle: 70, contact: .98, blown: 1, crushed: 28, crushedDark: 42 };

const args = process.argv.slice(2), [url, want, out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../tmp/light")] = args.filter(a => !a.startsWith("--"));
if (!url || !want) { console.error("usage: node measure/light-match.mjs <url> <object> [out-dir] [--hours=..] [--base=#rrggbb] [--from=x,y,z] [--json]"); process.exit(2); }
const hours = (opt(args, "hours") || "6.5,9,12.5,17.5,19.5,22.5").split(",").map(Number); fs.mkdirSync(out, { recursive: true });
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null, r2 = (x, n = 2) => x === null || Number.isNaN(x) ? null : +x.toFixed(n), lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const b = await launch({ window: "1460,1000", gpu: true, awake: true }), p = (await b.pages())[0], errs = catchErrors(p, { warn: false });
try {
  await device(p, "desk"); await openRoom(p, url.replace(/[?&]debug\b/, ""), { revealed: true }); await p.evaluate(h => Room.time(h), hours[0]);
  const T = await target(p, want); await install(p); let box = await p.evaluate(T => __meas.tris(T), T); if (!box) throw new Error(`nothing called "${want}" in the room`);
  let base = opt(args, "base"); if (T.pet && !base) { const C = await import(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../room-site/play/pets-core.js"))); base = C.colorOf(T.pet).base; }
  const V = (await views(p, box, T, opt(args, "from") ? opt(args, "from").split(",").map(Number) : null))[0]; await look(p, V, box); await wait(900);
  box = await p.evaluate(T => __meas.tris(T), T); const t = await truth(p);
  // where it stands: the floor plan of its lower third, in 1 cm steps
  const foot = await p.evaluate(b => { const P = __meas.P, own = __meas.own, top = b.lo[1] + Math.max(.03, (b.hi[1] - b.lo[1]) * .33), S = new Set(); for (let t = 0; t < own.length; t++) { if (!own[t]) continue; const o = t * 9; if (Math.min(P[o + 1], P[o + 4], P[o + 7]) > top) continue; for (let i = 0; i <= 3; i++) for (let j = 0; i + j <= 3; j++) { const k = 3 - i - j, x = (P[o] * i + P[o + 3] * j + P[o + 6] * k) / 3, z = (P[o + 2] * i + P[o + 5] * j + P[o + 8] * k) / 3; S.add(Math.round(x * 100) + "," + Math.round(z * 100)); } } return [...S].map(s => s.split(",").map(v => v / 100)); }, box);
  // the surface's own colour, without any light
  const shotAlb = async () => { await p.evaluate((T, base) => { const g = __meas.root(T), keep = window.__keep = []; let B = null; __room.scene.traverse(m => { if (m.isMesh && m.material && m.material.isMeshBasicMaterial && !B) B = m.material.constructor; });
    __room.scene.traverse(m => { if (!m.isMesh || !m.material) return; let mine = false; for (let a = m; a && g; a = a.parent) if (a === g) mine = true; keep.push([m, m.material]); const f = x => { if (x.transparent || x.isShaderMaterial) { if (!mine) return x; } const q = new B({ map: mine && base ? null : x.map, color: mine && base ? base : x.color, side: x.side, alphaTest: x.alphaTest || 0, vertexColors: !!x.vertexColors && !(mine && base), transparent: x.transparent, opacity: x.opacity, depthWrite: x.depthWrite }); return q; }; if (mine && (x => x.transparent || x.depthWrite === false)([].concat(m.material)[0])) { m.userData.__v = m.visible; m.visible = false; return; } m.material = Array.isArray(m.material) ? m.material.map(f) : f(m.material); }); }, T, base || ""); const s = await snap(p, "light", 1);
    await p.evaluate(() => { for (const [m, x] of window.__keep) { m.material = x; if ("__v" in m.userData) { m.visible = m.userData.__v; delete m.userData.__v; } } __room.kick(); }); return s; };
  const alb = await shotAlb(), S = Math.max(.08, Math.min(.35, Math.max(box.hi[0] - box.lo[0], box.hi[2] - box.lo[2]))), mid = [0, 1, 2].map(k => (box.lo[k] + box.hi[k]) / 2);
  const mine = [], beside = [];
  const edge = i => { const x = i % W, y = i / W | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = t.own[(y + dy) * W + x + dx]; if (q !== undefined && q !== t.own[i]) return true; } return false; };   // pixels at the outline mix both: a white shoe would light up the dark rug
  for (let i = 0; i < W * H; i++) {
    if (!t.own[i] || edge(i)) continue; const a = [lin(alb[i * 3]), lin(alb[i * 3 + 1]), lin(alb[i * 3 + 2])]; if (t.own[i] === 2 ? Math.min(...a) < .012 : lum(...a) < .004) continue;   // near-black parts of the object say nothing about the light; a dark rug still has to
    if (t.own[i] === 2) mine.push({ i, a }); else if (t.own[i] === 1 && t.N[i * 3 + 1] > .7 && Math.abs(t.Q[i * 3 + 1] - box.lo[1]) < Math.max(.05, S * .35)) { const x = t.Q[i * 3], z = t.Q[i * 3 + 2]; let d = 9; for (const f of foot) { const q = Math.hypot(f[0] - x, f[1] - z); if (q < d) d = q; } if (d < S * 1.3) beside.push({ i, a, d: d / S, x: x - mid[0], z: z - mid[2] }); }
  }
  if (mine.length < 200 || beside.length < 200) throw new Error(`too little to measure from here: ${mine.length} pixels of the object, ${beside.length} of the surface`);
  const rows = [], strip = [];
  for (const h of hours) for (const lamps of h > 19 || h < 6 ? [true, false] : [true]) {
    await p.evaluate(h => Room.time(h), h); await p.evaluate(on => { if (Room.lamp() !== on) Room.lamp(); }, lamps); await wait(200); await calmLight(p);
    const scr = await snap(p), ex = h > 7 && h < 19 ? .08 : .35, L = await snap(p, "light", ex), L8 = await snap(p, "light", ex * 8), Ld = await p.evaluate((x, y, z) => __room.lightAt(x, y, z), mid[0], box.hi[1], mid[2]);
    const raw = q => [0, 1, 2].map(k => L8[q.i * 3 + k] < 240 ? lin(L8[q.i * 3 + k]) / ex / 8 : lin(L[q.i * 3 + k]) / ex),   // the longer exposure wherever it is not blown: a dark rug needs it
      over = (qs, ls) => [0, 1, 2].map(k => qs.reduce((s, q, n) => s + ls[n][k], 0) / qs.reduce((s, q) => s + q.a[k], 0)), lumOf = (q, l) => lum(...l) / lum(...q.a), farQ = [], far = [], near = [], lit = [], dark = [], dl = Math.hypot(Ld.dir[0], Ld.dir[2]) || 1;
    for (const q of beside) { const l = raw(q), y = lumOf(q, l); if (q.d > .5 && q.d < 1.2) { far.push(l); farQ.push(q); } if (q.d < .1) near.push(y); if (q.d < .45) { const s = (q.x * Ld.dir[0] + q.z * Ld.dir[2]) / dl / (Math.hypot(q.x, q.z) || 1); if (s > .4) lit.push(y); else if (s < -.4) dark.push(y); } }
    const F = over(farQ, far), O = mine.map(raw), M = over(mine, O);
    // the lit side: fit light = a + g . normal over the object's pixels; g points where the light comes from
    const A = Array.from({ length: 4 }, () => new Float64Array(5)); mine.forEach((q, n) => { const r = [1, t.N[q.i * 3], t.N[q.i * 3 + 1], t.N[q.i * 3 + 2]], y = Math.min(lumOf(q, O[n]), 3 * lum(...M)); for (let u = 0; u < 4; u++) { for (let v = 0; v < 4; v++) A[u][v] += r[u] * r[v]; A[u][4] += r[u] * y; } });
    for (let u = 1; u < 4; u++) A[u][u] += mine.length * .01; for (let u = 0; u < 4; u++) { let m = u; for (let v = u; v < 4; v++) if (Math.abs(A[v][u]) > Math.abs(A[m][u])) m = v; [A[u], A[m]] = [A[m], A[u]]; for (let v = 0; v < 4; v++) if (v !== u) { const k = A[v][u] / A[u][u]; for (let w = u; w < 5; w++) A[v][w] -= k * A[u][w]; } }
    const g = [1, 2, 3].map(u => A[u][4] / A[u][u]), gl = Math.hypot(...g), cos = (g[0] * Ld.dir[0] + g[1] * Ld.dir[1] + g[2] * Ld.dir[2]) / (gl || 1);
    let hi = 0, lo = 0; for (const q of mine) { const c = [scr[q.i * 3], scr[q.i * 3 + 1], scr[q.i * 3 + 2]]; if (Math.min(...c) >= 250) hi++; if (Math.max(...c) <= 4) lo++; }
    rows.push({ hour: h, lamps: lamps ? "on" : "off", ratio: r2(lum(...M) / lum(...F)), colour: r2(M[0] / M[2] / (F[0] / F[2])), warmth: r2(M[0] / M[2]), angle: Math.round(Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI), contact: near.length > 20 ? r2(mean(near) / lum(...F)) : null, lean: lit.length > 20 && dark.length > 20 ? r2((mean(lit) - mean(dark)) / lum(...F)) : null, srgb: Math.round(mean(mine.map(q => (scr[q.i * 3] + scr[q.i * 3 + 1] + scr[q.i * 3 + 2]) / 3))), blown: r2(hi / mine.length * 100, 1), crushed: r2(lo / mine.length * 100, 1) });
    strip.push({ h, lamps, buf: await sharp(scr, { raw: { width: W, height: H, channels: 3 } }).resize(360, 225).png().toBuffer() });
  }
  const R = rows.map(r => r.ratio), steady = Math.max(...R) / Math.min(...R), say = [], bad = (k, f) => rows.filter(r => r[k] !== null && f(r[k])).map(r => `${r.hour}${r.lamps === "off" ? " lamps off" : ""} (${r[k]})`);
  const tell = (k, f, s) => { const x = bad(k, f); if (x.length) say.push(s + ": " + x.join(", ")); };
  tell("ratio", x => x < LIMITS.ratio[0] || x > LIMITS.ratio[1], "brightness does not match the surface beside it at"); if (steady > LIMITS.steady) say.push(`its brightness against the room changes ${steady.toFixed(1)} x through the day`);
  tell("colour", x => x < LIMITS.colour[0] || x > LIMITS.colour[1], "the light's colour is off at"); const ang = rows.filter(r => r.hour > 6 && r.hour < 19 && r.angle > LIMITS.angle); if (ang.length) say.push("lit from the wrong side at: " + ang.map(r => `${r.hour} (${r.angle})`).join(", ")); tell("contact", x => x > LIMITS.contact, "no contact shadow at"); tell("blown", x => x > LIMITS.blown, "blown out at"); const dk = rows.filter(r => r.crushed > (r.lamps === "off" ? LIMITS.crushedDark : LIMITS.crushed)); if (dk.length) say.push("crushed to black at: " + dk.map(r => `${r.hour}${r.lamps === "off" ? " lamps off" : ""} (${r.crushed} %)`).join(", "));
  const file = path.join(out, want.replace(/[^\w-]+/g, "-") + "-light.png"), cols = 4, rw = Math.ceil(strip.length / cols);
  await sharp({ create: { width: cols * 360, height: rw * 247, channels: 3, background: "#111" } }).composite(strip.flatMap((s, i) => [{ input: Buffer.from(`<svg width="360" height="22"><text x="6" y="16" font-family="Arial" font-size="13" fill="#fff">${s.h} h, lamps ${s.lamps ? "on" : "off"}: ratio ${rows[i].ratio}, angle ${rows[i].angle}</text></svg>`), left: (i % cols) * 360, top: (i / cols | 0) * 247 }, { input: s.buf, left: (i % cols) * 360, top: (i / cols | 0) * 247 + 22 }])).png().toFile(file);
  if (flag(args, "json")) console.log(JSON.stringify({ object: want, rows, steady, pass: !say.length, say, file })); else { console.table(rows); console.log("steady", steady.toFixed(2) + " x between the hours", base ? "(base colour " + base + ")" : ""); console.log((say.length ? "FAIL " : "PASS ") + want + " light: " + (say.join("; ") || "lit like the room around it")); console.log(file); }
  if (errs.length) console.log("page errors:", errs.slice(0, 3)); process.exitCode = say.length ? 1 : 0;
} finally { await b.close(); }
