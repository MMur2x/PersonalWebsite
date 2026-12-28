// The link-preview picture (assets/images/og-room.jpg): the room at night from the doorway, 1200 x 630, with
// "Mayne Murray · Software Engineer" set in the site's own Inter and tan, rendered by the site itself.
//   node look/og-image.mjs <site root url> <out.jpg> [quality] [--cam=ex,ey,ez,tx,ty,tz]
import { launch, wait } from "../lib/lib.mjs";
import sharp from "sharp";
const args = process.argv.slice(2), [base, out, q = "82"] = args.filter(a => !a.startsWith("--"));
const camArg = args.find(a => a.startsWith("--cam="));
const b = await launch({ headless: false, defaultViewport: null, args: ["--window-size=1300,800", "--ignore-gpu-blocklist"] });
const p = (await b.pages())[0]; await p.setViewport({ width: 1200, height: 630, deviceScaleFactor: 2 });
await p.goto(base + "?debug&gpu=high", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room && (!__room.layers || __room.layers().got.every((g, i) => g === __room.layers().need[i])), { timeout: 240000 });
await p.evaluate(cam => { Room.time(22.5); if (!Room.lamp()) Room.lamp(); if (cam) { const c = cam.split(",").map(Number); window.__cam = [c.slice(0, 3), c.slice(3)]; } __room.kick(); }, camArg ? camArg.slice(6) : null);
await wait(4500); await p.evaluate(() => { const P = window.__mrPlay && __mrPlay.pets; if (P && P.debugVisible) P.debugVisible(false); __room.kick(); }); await wait(500);   // no pet: visitors choose their own
await p.addStyleTag({ content: `
  body *:not(canvas):not(#og):not(#og *) { opacity: 0 !important; } .spots, .plays { display: none !important; }
  html, body { overflow: hidden !important; scrollbar-width: none !important; } ::-webkit-scrollbar { display: none; }
  #og { position: fixed; inset: 0; z-index: 99; pointer-events: none; font-family: Inter, system-ui, sans-serif;
    background: linear-gradient(90deg, rgba(12,10,8,.78) 0, rgba(12,10,8,.5) 42%, rgba(12,10,8,0) 70%), linear-gradient(0deg, rgba(12,10,8,.55) 0, rgba(12,10,8,0) 38%); }
  #og .t { position: absolute; left: 64px; bottom: 70px; display: grid; gap: 14px; }
  #og .k { font-size: 17px; font-weight: 650; letter-spacing: .14em; text-transform: uppercase; color: #cfc6b8; display: flex; align-items: center; gap: 10px; }
  #og .k i { width: 9px; height: 9px; border-radius: 50%; background: #eeb26a; box-shadow: 0 0 12px #eeb26a; }
  #og h1 { margin: 0; font-size: 64px; line-height: 1; font-weight: 800; letter-spacing: -.035em; color: #f4efe6; text-shadow: 0 4px 30px rgba(12,10,8,.8); }
  #og h1 em { font-style: normal; color: #eeb26a; }` });
await p.evaluate(() => { const d = document.createElement("div"); d.id = "og"; d.innerHTML = '<div class="t"><p class="k"><i></i>Mayne’s Room</p><h1>Mayne Murray <em>· Software Engineer</em></h1></div>'; document.body.appendChild(d); });
await p.evaluate(() => document.fonts.ready); await wait(600);
const font = await p.evaluate(() => document.fonts.check("800 64px Inter"));
const png = await p.screenshot({ type: "png" });
await b.close();
let quality = +q, buf;
for (;;) { buf = await sharp(png).resize(1200, 630, { kernel: "lanczos3" }).jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer(); if (buf.length < 280000 || quality <= 60) break; quality -= 4; }
await sharp(buf).toFile(out);
const m = await sharp(out).metadata();
console.log(JSON.stringify({ out, width: m.width, height: m.height, KB: +(buf.length / 1024).toFixed(1), quality, interLoaded: font }));
