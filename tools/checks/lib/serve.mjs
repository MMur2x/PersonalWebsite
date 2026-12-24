// A local server that behaves like GitHub Pages for this site, so local measurements match the live one:
//   node bench/serve.mjs [port=8800] [--lan]
// - serves the repo at /PersonalWebsite/ (/ redirects there, any other path outside it is 404 like the live host), folders serve their index.html
// - gzips what GitHub Pages gzips (html, css, js, json, glb, wasm, svg, txt, xml) and leaves the rest (ktx2, woff2, images, audio)
// - Cache-Control: max-age=600, like GitHub Pages; missing files get 404.html with status 404
// - --lan listens on every network interface (to open the preview on a phone on the same Wi-Fi) and prints the addresses
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const args = process.argv.slice(2), port = +(args.find(a => /^\d+$/.test(a)) || 8800), lan = args.includes("--lan");
const BASE = "/PersonalWebsite/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".mjs": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".glb": "model/gltf-binary", ".ktx2": "image/ktx2", ".wasm": "application/wasm", ".woff2": "font/woff2", ".pdf": "application/pdf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg" };
const GZIP = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml", ".glb", ".wasm", ".webmanifest"]);
const gzCache = new Map();   // file -> { mtime, buf }

function send(req, res, file, status) {
  const ext = path.extname(file).toLowerCase(), st = fs.statSync(file);
  const head = { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": "max-age=600", "Last-Modified": st.mtime.toUTCString(), "Access-Control-Allow-Origin": "*" };
  if (req.headers["if-modified-since"] && new Date(req.headers["if-modified-since"]) >= new Date(st.mtime.toUTCString()) && status === 200) { res.writeHead(304, head); return res.end(); }
  let body = fs.readFileSync(file);
  const rg = !GZIP.has(ext) && status === 200 && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");   // audio streams and seeks with range requests, as GitHub Pages serves them
  head["Accept-Ranges"] = "bytes";
  if (rg && (rg[1] || rg[2])) {
    const n = body.length, s0 = rg[1] === "" ? Math.max(0, n - +rg[2]) : +rg[1], e0 = rg[1] === "" || rg[2] === "" ? n - 1 : Math.min(n - 1, +rg[2]);
    if (s0 >= n || s0 > e0) { res.writeHead(416, { "Content-Range": "bytes */" + n }); return res.end(); }
    head["Content-Range"] = "bytes " + s0 + "-" + e0 + "/" + n; body = body.subarray(s0, e0 + 1); head["Content-Length"] = body.length;
    res.writeHead(206, head); return res.end(req.method === "HEAD" ? undefined : body);
  }
  if (GZIP.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    let c = gzCache.get(file);
    if (!c || c.mtime !== st.mtimeMs) gzCache.set(file, c = { mtime: st.mtimeMs, buf: zlib.gzipSync(body, { level: 6 }) });
    body = c.buf; head["Content-Encoding"] = "gzip"; head["Vary"] = "Accept-Encoding";
  }
  head["Content-Length"] = body.length;
  res.writeHead(status, head); res.end(req.method === "HEAD" ? undefined : body);
}

http.createServer((req, res) => {
  try {
    const u = decodeURIComponent(req.url.split("?")[0]);
    if (u === "/PersonalWebsite") { res.writeHead(301, { Location: BASE }); return res.end(); }
    if (u === "/") { res.writeHead(302, { Location: BASE }); return res.end(); }
    if (!u.startsWith(BASE)) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }   // like the live host: /robots.txt etc. are 404 there
    let f = path.join(ROOT, u.slice(BASE.length));
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
      if (!u.endsWith("/")) { res.writeHead(301, { Location: u + "/" }); return res.end(); }
      f = path.join(f, "index.html");
    }
    if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html";
    if (!fs.existsSync(f)) return send(req, res, path.join(ROOT, "404.html"), 404);
    send(req, res, f, 200);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(port, lan ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`serving ${ROOT}\n  this PC: http://localhost:${port}${BASE}`);
  if (lan) for (const [n, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) console.log(`  LAN (${n}): http://${a.address}:${port}${BASE}`);
});
