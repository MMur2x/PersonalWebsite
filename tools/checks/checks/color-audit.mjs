// Colour audit (color-expert skill): WCAG 2 contrast and APCA Lc for the site's text/background token pairs, and how far apart the
// guitar's five lane colours stay for each kind of colour blindness (Machado 2009 simulation, distance in OKLab).
//   node checks/color-audit.mjs [path/to/site.css] [path/to/guitar-core.js]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const css = fs.readFileSync(process.argv[2] || path.join(ROOT, "assets/css/site.css"), "utf8");
const core = fs.readFileSync(process.argv[3] || path.join(ROOT, "tools/room-site/play/guitar-core.js"), "utf8");

// ---- colour maths
const hex = h => { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const parse = s => { s = s.trim(); if (s[0] === "#") return [...hex(s), 1]; const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0] / 255, v[1] / 255, v[2] / 255, v[3] === undefined ? 1 : v[3]]; };
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);   // alpha-composite fg over an opaque bg
const lin = c => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
const toHex = c => "#" + c.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
const relL = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const wcag = (a, b) => { const x = relL(a), y = relL(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
function apca(txt, bg) {   // APCA-W3 0.0.98G-4g: Lc, + for dark text on light, - for light text on dark
  const Y = c => { let y = .2126729 * Math.pow(c[0], 2.4) + .7151522 * Math.pow(c[1], 2.4) + .072175 * Math.pow(c[2], 2.4); return y < .022 ? y + Math.pow(.022 - y, 1.414) : y; };
  const t = Y(txt), b = Y(bg); if (Math.abs(b - t) < .0005) return 0;
  if (b > t) { const s = (Math.pow(b, .56) - Math.pow(t, .57)) * 1.14; return s < .1 ? 0 : (s - .027) * 100; }
  const s = (Math.pow(b, .65) - Math.pow(t, .62)) * 1.14; return s > -.1 ? 0 : (s + .027) * 100;
}
function oklab(c) {
  const [r, g, b] = c.slice(0, 3).map(lin);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
const dE = (a, b) => { const x = oklab(a), y = oklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100; };
const CVD = {   // Machado, Oliveira & Fernandes 2009, severity 1.0, on linear RGB
  protanopia: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]],
  deuteranopia: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]],
  tritanopia: [[1.255528, -.076749, -.178779], [-.078411, .930809, .147602], [.004733, .691367, .3039]],
};
const unlin = v => v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055;
const sim = (c, M) => { const l = c.slice(0, 3).map(lin); return M.map(r => unlin(Math.max(0, Math.min(1, r[0] * l[0] + r[1] * l[1] + r[2] * l[2])))).concat(1); };

// ---- the tokens (the site runs data-theme="dark": the Lamplight palette)
const block = sel => { const i = css.indexOf(sel + " {"); return css.slice(i, css.indexOf("}", i)); };
const tok = b => Object.fromEntries([...b.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]));
const dark = { ...tok(block(":root")), ...tok(block(':root[data-theme="dark"]')) };
const C = k => parse(dark[k]);
const room = { night: parse("#0c0a08"), day: parse("#d9cdb8") };   // the room behind a translucent panel: the night backdrop, and a bright daytime wall
const panelOn = bg => over(C("panel"), bg), lowPanel = parse("rgba(30, 26, 22, .94)");
const BGS = { "bg": C("bg"), "panel over the night room": panelOn(room.night), "panel over a bright day wall": panelOn(room.day), "low-gpu panel over a day wall": over(lowPanel, room.day), "key": C("key") };
const rows = [];
for (const [bn, bg] of Object.entries(BGS)) for (const t of ["ink", "ink-2", "ink-3", "accent"]) rows.push([t, bn, C(t), bg]);
rows.push(["on-accent", "accent", C("on-accent"), C("accent")], ["key-ink", "key", C("key-ink"), C("key")], ["focus ring (non-text)", "bg", C("focus"), C("bg")], ["focus ring (non-text)", "panel over a bright day wall", C("focus"), panelOn(room.day)]);
// the leadership cards' accents (the string lights' colours): as text on the card, on the role pill (14% tint of the card) and on
// the index row (16% tint), in the dark theme the site uses and in the light theme's tokens (on --bg, which its cards use)
const lightTok = tok(block(":root")), mixc = (a, b, t) => [0, 1, 2].map(i => a[i] * t + b[i] * (1 - t)).concat(1);
for (const k of ["amber", "rose", "teal", "violet", "green"]) {
  const d = parse(dark["acc-" + k]), l = parse(lightTok["acc-" + k]), dc = parse(dark.card), lc = parse(lightTok.bg);
  rows.push([`acc-${k} (dark)`, "leadership card", d, dc], [`acc-${k} (dark)`, "its role pill", d, mixc(d, dc, .14)], [`acc-${k} (dark)`, "its index row", d, mixc(d, dc, .16)]);
  rows.push([`acc-${k} (light)`, "light card", l, lc], [`acc-${k} (light)`, "its role pill", l, mixc(l, lc, .14)]);
}
console.log("TEXT / BACKGROUND PAIRS (dark 'Lamplight' theme, the one the site uses)\n  pair".padEnd(64) + "WCAG   APCA Lc   verdict");
for (const [t, bn, fg, bg] of rows) {
  const w = wcag(fg, bg), a = apca(fg, bg), nonText = /non-text/.test(t), need = nonText ? 3 : 4.5;
  const verdict = w >= need ? (nonText ? "pass (3:1 UI)" : (Math.abs(a) >= 60 ? "pass AA, APCA ok for body" : Math.abs(a) >= 45 ? "pass AA, APCA large/bold only" : "pass AA, APCA weak")) : (w >= 3 && !nonText ? "AA large text only" : "FAIL");
  console.log(`  ${t} on ${bn}`.padEnd(62) + w.toFixed(2).padStart(6) + a.toFixed(1).padStart(9) + "   " + verdict + `   (${toHex(fg)} on ${toHex(bg)})`);
}

// ---- guitar lanes
const pal = {}; for (const m of core.matchAll(/(\w+): \{ name: '([^']+)', colors: (LANE_COLORS|\[[^\]]+\])/g)) pal[m[1]] = { name: m[2], colors: m[3] === "LANE_COLORS" ? JSON.parse(/LANE_COLORS = (\[[^\]]+\])/.exec(core)[1].replace(/'/g, '"')) : JSON.parse(m[3].replace(/'/g, '"')) };
const highway = parse("#1c1814");   // the dark highway behind the notes
console.log("\nGUITAR LANES: smallest OKLab distance (x100) between any two of the five lane colours, as seen with each vision type");
console.log("  (rough guide: under 8 = easily confused, 8-15 = tellable side by side, over 15 = clearly different. Every lane also has its own shape.)");
console.log("  palette".padEnd(34) + ["normal", ...Object.keys(CVD)].map(k => k.padStart(14)).join("") + "   lowest vs highway");
for (const [k, p] of Object.entries(pal)) {
  const cols = p.colors.map(parse), line = [];
  for (const view of ["normal", ...Object.keys(CVD)]) {
    const seen = view === "normal" ? cols : cols.map(c => sim(c, CVD[view]));
    let min = 1e9, pair = ""; for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { const d = dE(seen[i], seen[j]); if (d < min) { min = d; pair = i + "-" + j; } }
    line.push((min.toFixed(1) + " (" + pair + ")").padStart(14));
  }
  const hw = Math.min(...cols.map(c => wcag(c, highway)));
  console.log(`  ${p.name}`.padEnd(34) + line.join("") + `   ${hw.toFixed(2)}:1`);
}
