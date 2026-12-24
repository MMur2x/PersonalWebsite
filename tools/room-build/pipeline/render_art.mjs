// Renders one piece of art-source/art/art.html to its PNG (the textures the .blend loads), at the size in SIZES.
//   node render_art.mjs <piece> [out.png]      e.g. node render_art.mjs phone   -> art-source/art/phone.png
// Headless Edge with file access, so art.html's fonts load from art-source/art/fonts. The canvas is read back as a PNG
// (toDataURL), so the file is exactly the canvas: no page margins, no device scaling.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "./bench/lib.mjs";

const piece = process.argv[2];
if (!piece) { console.error("usage: node render_art.mjs <piece> [out.png]"); process.exit(1); }
const here = path.dirname(fileURLToPath(import.meta.url));
const art = path.resolve(here, "../../../art-source/art");
const out = process.argv[3] || path.join(art, piece + ".png");
const b = await launch({ headless: true, args: ["--allow-file-access-from-files"] });
const p = await b.newPage();
await p.goto(pathToFileURL(path.join(art, "art.html")).href + "#" + piece);
await p.waitForFunction(() => document.title === "done", { timeout: 30000 });
const url = await p.evaluate(() => document.getElementById("c").toDataURL("image/png"));
const size = await p.evaluate(() => [document.getElementById("c").width, document.getElementById("c").height]);
fs.writeFileSync(out, Buffer.from(url.split(",")[1], "base64"));
console.log("wrote", out, size.join("x"));
await b.close();
