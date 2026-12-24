// per-pixel difference histogram and sharpness (mean luminance gradient) of a-stopN.png vs b-stopN.png in a still-diff folder
import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { createRequire } from "node:module";
const { PNG } = createRequire(path.join(process.env.PW_HOME || path.join(os.homedir(), ".claude/skill-repos/web-tools"), "x.js"))("pngjs");
const dir = process.argv[2], rows = [];
const sh = p => { let s = 0, n = 0; const L = (x, y) => { const i = (y * p.width + x) * 4; return .2126 * p.data[i] + .7152 * p.data[i + 1] + .0722 * p.data[i + 2]; };
  for (let y = 1; y < p.height - 1; y++) for (let x = 1; x < p.width - 20; x++) { s += Math.abs(L(x + 1, y) - L(x, y)) + Math.abs(L(x, y + 1) - L(x, y)); n++; } return s / n; };
for (const f of fs.readdirSync(dir).filter(f => /^a-stop\d+\.png$/.test(f))) {
  const a = PNG.sync.read(fs.readFileSync(path.join(dir, f))), b = PNG.sync.read(fs.readFileSync(path.join(dir, f.replace("a-", "b-")))); let c2 = 0, c8 = 0, c24 = 0, n = 0;
  for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(...[0, 1, 2].map(c => Math.abs(a.data[i + c] - b.data[i + c]))); if (d >= 2) c2++; if (d >= 8) c8++; if (d >= 24) c24++; n++; }
  const sa = sh(a), sb = sh(b);
  rows.push({ stop: f.slice(2, -4), off2: +(100 * c2 / n).toFixed(2), off8: +(100 * c8 / n).toFixed(2), off24: +(100 * c24 / n).toFixed(3), sharpA: +sa.toFixed(3), sharpB: +sb.toFixed(3), sharpPct: +(100 * (sb / sa - 1)).toFixed(1) });
  console.log(JSON.stringify(rows.at(-1)));
}
fs.writeFileSync(path.join(dir, "stats.json"), JSON.stringify(rows, null, 1));
