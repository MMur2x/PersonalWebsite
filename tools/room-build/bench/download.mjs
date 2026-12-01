// Download size: what the page transfers until the room is ready (the night light first, then the other lightmaps), per profile.
//   node bench/download.mjs <url>
// Headless Edge, cache off. Sizes are the bytes on the wire (encoded), grouped by kind. "lazy" counts requests for the
// games (play-*.js), which should be 0: they load only when you start one.
import puppeteer from "puppeteer-core";
const [url] = process.argv.slice(2);
if (!url) { console.error("usage: node bench/download.mjs <url>"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const b = await puppeteer.launch({ executablePath: EDGE, headless: "new", args: ["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const DEV = { desktop: { width: 1360, height: 742, deviceScaleFactor: 1.25 }, phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
for (const [dev, vp] of Object.entries(DEV)) {
  const p = await b.newPage(); await p.setViewport(vp); await p.setCacheEnabled(false);
  const cdp = await p.createCDPSession(); await cdp.send("Network.enable");
  const sizes = new Map(), urls = new Map();
  cdp.on("Network.responseReceived", e => urls.set(e.requestId, e.response.url));
  cdp.on("Network.loadingFinished", e => sizes.set(e.requestId, e.encodedDataLength));
  await p.goto(url + (url.includes("?") ? "&" : "?") + "cb=" + Date.now(), { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 180000 });
  await new Promise(r => setTimeout(r, 3000));
  const by = {}; let total = 0;
  for (const [id, n] of sizes) {
    const u = urls.get(id) || "";
    const k = /\.glb/.test(u) ? "model" : /lightmaps/.test(u) ? "lightmaps" : /basis/.test(u) ? "transcoder" : /\.js/.test(u) ? "js" : /\.css/.test(u) ? "css" : /\.woff2?/.test(u) ? "fonts" : "other";
    by[k] = (by[k] || 0) + n; total += n;
  }
  const mb = x => +(x / 1e6).toFixed(3);
  console.log(JSON.stringify({ dev, totalMB: mb(total), requests: sizes.size, ...Object.fromEntries(Object.entries(by).sort().map(([k, v]) => [k, mb(v)])),
    lazy: [...urls.values()].filter(u => /play-/.test(u)).length }));
  await p.close();
}
await b.close();
