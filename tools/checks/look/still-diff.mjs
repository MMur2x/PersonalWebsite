// The still (sharp) frame at each tour stop, from two builds, compared pixel by pixel (pixelmatch).
//   node look/still-diff.mjs <urlA> <urlB> <outDir> [--dev=desktop|phone] [--hour=23] [--q=extra query] [--stops=0,1] [--side=a|b]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import os from "node:os";
import { chromium, EDGE, DESKTOP, PHONE, wait } from "../lib/pw.mjs";
const req = createRequire(path.join(process.env.PW_HOME || path.join(os.homedir(), ".claude/skill-repos/web-tools"), "x.js"));
const { PNG } = req("pngjs"), pixelmatch = req("pixelmatch").default || req("pixelmatch");
const [A, B, out] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const dev = opt("dev") || "desktop", hour = +(opt("hour") || 23), extra = opt("q") || "", stops = (opt("stops") || "0,1,2,3,4").split(",").map(Number);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000", "--disable-features=CalculateNativeWinOcclusion"] });
async function shots(url, tag) {
  const p = await (await b.newContext(dev === "phone" ? PHONE : DESKTOP)).newPage();
  await p.goto(url + "?debug" + extra); await p.waitForFunction(() => window.Room && Room.ready(), null, { timeout: 240000 }); await wait(2500);
  await p.addStyleTag({ content: "body > *:not(canvas):not(#stage):not(.stage) { visibility: hidden !important } .spots, .spot, .playchip, .rail, .dock, .steps, .chev, header, .walknote, .layer__copy, .note { visibility: hidden !important }" });
  await p.evaluate(h => { Room.time(h); }, hour);
  const files = [];
  for (const i of stops) {
    await p.evaluate(i => { const max = document.querySelector("#film").offsetHeight - innerHeight; window.scrollTo(0, Room.stops[i] * max); }, i);
    await wait(4500);
    const f = path.join(out, `${tag}-stop${i}.png`); await p.screenshot({ path: f }); files.push(f);
  }
  await p.context().close(); return files;
}
// --side=a / --side=b shoots one side only (the other is kept from an earlier run), for comparing two states of one server
const side = opt("side"); const keep = t => stops.map(i => path.join(out, `${t}-stop${i}.png`));
const fa = side === "b" ? keep("a") : await shots(A, "a"), fbb = side === "a" ? keep("b") : await shots(B, "b"), rows = [];
if (side === "a") { await b.close(); process.exit(0); }
for (let i = 0; i < fa.length; i++) {
  const x = PNG.sync.read(fs.readFileSync(fa[i])), y = PNG.sync.read(fs.readFileSync(fbb[i])), d = new PNG({ width: x.width, height: x.height });
  const n = pixelmatch(x.data, y.data, d.data, x.width, x.height, { threshold: 0.1 });
  let se = 0; for (let k = 0; k < x.data.length; k += 4) for (let c = 0; c < 3; c++) { const e = x.data[k + c] - y.data[k + c]; se += e * e; }
  const mse = se / (x.width * x.height * 3), psnr = mse ? 10 * Math.log10(255 * 255 / mse) : 99;
  fs.writeFileSync(path.join(out, `diff-stop${stops[i]}.png`), PNG.sync.write(d));
  rows.push({ stop: stops[i], changedPx: n, changedPct: +(100 * n / (x.width * x.height)).toFixed(3), psnr: +psnr.toFixed(1) }); console.log(JSON.stringify(rows.at(-1)));
}
fs.writeFileSync(path.join(out, "diff.json"), JSON.stringify(rows, null, 1));
await b.close();
