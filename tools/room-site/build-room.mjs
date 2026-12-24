// Builds assets/js/room.js from room.src.js. room.src.js is one closure (one function scope shared by everything in
// it); its parts live in room/*.js and are joined back in where room.src.js says `//#include room/<part>.js`, so
// the bundle is exactly what one long file would give. `node build-room.mjs --print` prints the joined source.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export function joinRoom(file = path.join(HERE, "room.src.js")) {
  return fs.readFileSync(file, "utf8").replace(/^[ \t]*\/\/#include (\S+)\r?\n/gm, (m, part) => fs.readFileSync(path.join(path.dirname(file), part), "utf8"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--print")) process.stdout.write(joinRoom());
  else await esbuild.build({
    entryPoints: [path.join(HERE, "room.src.js")], bundle: true, minify: true, format: "iife", target: "es2019", legalComments: "none",
    outfile: path.join(HERE, "../../assets/js/room.js"), logLevel: "warning",
    plugins: [{ name: "room-parts", setup(b) { b.onLoad({ filter: /room\.src\.js$/ }, a => ({ contents: joinRoom(a.path), loader: "js", resolveDir: path.dirname(a.path) })); } }]
  });
}
