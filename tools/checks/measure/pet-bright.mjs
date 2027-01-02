// The pet against the duvet it lies on, at several hours: each hour renders the same view twice, with the pet and
// without, so the pixels it covers are known exactly; prints the pet's mean brightness over the duvet's in those pixels.
// srgb is the pet's plain average on screen, 0-255 (the grey cat should be about 110-140 by day: 200 is washed out).
// The ratio should stay about the same at every hour (the pet lit like the room around it).
//   node measure/pet-bright.mjs <url with ?debug> [--phone] [--hours=22.5,6.5,9,12.5,17.5,19.5] [--shots=dir]
import sharp from "sharp";
import { launch, device, openRoom, wait, driver } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args.find(a => !a.startsWith("--"));
if (!url) { console.error("usage: node measure/pet-bright.mjs <url> [--phone] [--hours=..] [--shots=dir]"); process.exit(1); }
const hours = ((args.find(a => a.startsWith("--hours=")) || "--hours=22.5,6.5,9,12.5,17.5,19.5").slice(8)).split(",").map(Number);
const shots = (args.find(a => a.startsWith("--shots=")) || "").slice(8);
const b = await launch({ awake: true, gpu: true }); const p = (await b.pages())[0];
await device(p, args.includes("--phone") ? "phone" : "desk", { ua: "android" });
await openRoom(p, url, { revealed: true }); const { ev, until } = driver(p, {});
await until(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, 30000); await wait(1500);
await ev(() => Room.explore(true)); await wait(800);
await ev(() => document.querySelectorAll("header,nav,.hud,.stick,#dock,.dock,.note,.pettag,.spot,.tryme,.daynight,.playchip,.walkbar,.found").forEach(e => e.style.visibility = "hidden"));
const toLum = (buf) => { const out = []; for (let i = 0; i < buf.length; i += 3) { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; out.push(.2126 * f(buf[i]) + .7152 * f(buf[i + 1]) + .0722 * f(buf[i + 2])); } return out; };
const rows = [];
for (const h of hours) {
  await ev(h => Room.time(h), h); await wait(1500);
  const pos = await ev(() => __mrPlay.pets.debugPos ? __mrPlay.pets.debugPos() : null);
  const P = pos || [4.65, .62, 1.45];
  await ev(P => { window.__cam = [[P[0] - .35, P[1] + .75, P[2] + .55], P]; __room.kick(); }, P); await wait(1500);
  const shot = async (vis) => { await ev(v => __mrPlay.pets.debugVisible && __mrPlay.pets.debugVisible(v), vis); await wait(900); return p.screenshot({ type: "png" }); };
  const A = await shot(true), B = await shot(false); await ev(() => __mrPlay.pets.debugVisible && __mrPlay.pets.debugVisible(true));
  if (shots) { await sharp(A).toFile(`${shots}/pet-${h}.png`); }
  const a = await sharp(A).removeAlpha().raw().toBuffer(), bb = await sharp(B).removeAlpha().raw().toBuffer(), la = toLum(a), lb = toLum(bb);
  let sa = 0, sb = 0, n = 0, sg = 0; for (let i = 0; i < la.length; i++) { const d = Math.abs(a[i * 3] - bb[i * 3]) + Math.abs(a[i * 3 + 1] - bb[i * 3 + 1]) + Math.abs(a[i * 3 + 2] - bb[i * 3 + 2]); if (d > 24) { sa += la[i]; sb += lb[i]; sg += (a[i * 3] + a[i * 3 + 1] + a[i * 3 + 2]) / 3; n++; } }
  rows.push({ hour: h, px: n, srgb: Math.round(sg / n), pet: +(sa / n).toFixed(4), duvet: +(sb / n).toFixed(4), ratio: +(sa / sb).toFixed(3) });
}
console.table(rows);
await b.close();
