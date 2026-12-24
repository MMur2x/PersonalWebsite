// Lighthouse (web-quality-skills) on the phone preset (Lighthouse's own mobile throttling: slow 4G, 4x CPU) and on desktop, in headed Edge
// (the real GPU, so the room can draw). Scores per category and the Core Web Vitals lab numbers; full reports saved as JSON.
//   node measure/lighthouse.mjs <url> <outDir> [--runs=1] [--form=mobile,desktop]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const [url, outDir] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const runs = +(opt("runs") || 1), forms = (opt("form") || "mobile,desktop").split(",");
const LH = path.join(process.env.PW_HOME || path.join(os.homedir(), ".claude/skill-repos/web-tools"), "node_modules/lighthouse/cli/index.js");
fs.mkdirSync(outDir, { recursive: true });
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const rows = [];
for (const form of forms) for (let i = 0; i < runs; i++) {
  const file = path.join(outDir, `lh-${form}-${i}.json`);
  const args = [LH, url, "--output=json", "--output-path=" + file, "--quiet", "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--window-size=1460,1000 --ignore-gpu-blocklist --disable-features=CalculateNativeWinOcclusion", "--max-wait-for-load=90000"];
  if (form === "desktop") args.push("--preset=desktop");
  const r = spawnSync(process.execPath, args, { env: { ...process.env, CHROME_PATH: EDGE }, encoding: "utf8", timeout: 600000 });
  if (!fs.existsSync(file)) { console.log(form, "failed", (r.stderr || "").slice(-400)); continue; }
  const j = JSON.parse(fs.readFileSync(file, "utf8")), a = j.audits, c = j.categories;
  const row = { form, run: i, perf: Math.round(c.performance.score * 100), a11y: Math.round(c.accessibility.score * 100), bp: Math.round(c["best-practices"].score * 100), seo: Math.round(c.seo.score * 100),
    fcp: a["first-contentful-paint"].numericValue | 0, lcp: a["largest-contentful-paint"].numericValue | 0, tbt: a["total-blocking-time"].numericValue | 0, cls: +a["cumulative-layout-shift"].numericValue.toFixed(3), si: a["speed-index"].numericValue | 0,
    bytes: a["total-byte-weight"].numericValue | 0, failing: Object.values(a).filter(x => x.score !== null && x.score < .9 && x.scoreDisplayMode !== "informative" && x.scoreDisplayMode !== "manual" && x.scoreDisplayMode !== "notApplicable").map(x => x.id) };
  rows.push(row); console.log(JSON.stringify(row));
}
fs.writeFileSync(path.join(outDir, "lighthouse-summary.json"), JSON.stringify(rows, null, 1));
