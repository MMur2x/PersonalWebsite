// Bytes over the wire on a cold load: before the room's first frame, and before it is fully loaded (every lightmap layer).
//   node bench/loadbytes.mjs <url> [--phone] [--runs=N] [--save-data|--2g] [--tz=Europe/London]
// --tz sets the page's time zone, so the room's clock (night or day) is the same for every build being compared.
// Desktop is a 1440x900 window; --phone emulates an iPhone 13 (390x844 @3x, touch). The cache is off.
// "First frame": the performance mark 'room-first-frame' (room.js v5+); older builds: the moment the first lightmap that is not
// a night layer is requested (they started the lamp and daylight layers right after their first frame).
// "Fully loaded": Room.ready() is true and the network has been quiet for 2 s. The closet's lazy lightmaps are not counted.
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), url = args[0], phone = args.includes("--phone");
const runs = +((args.find(a => a.startsWith("--runs=")) || "--runs=1").split("=")[1]);
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const out = [];
for (let run = 0; run < runs; run++) {
  const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
  const p = (await b.pages())[0];
  if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  else await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  const tz = args.find(a => a.startsWith("--tz=")); if (tz) await p.emulateTimezone(tz.slice(5));
  const c = await p.createCDPSession(); await c.send("Network.enable"); await c.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (args.includes("--save-data")) await c.send("Network.setExtraHTTPHeaders", { headers: { "Save-Data": "on" } });
  const req = new Map(); let t0 = 0;
  c.on("Network.requestWillBeSent", e => { if (!t0) t0 = e.timestamp; req.set(e.requestId, { url: e.request.url, start: e.timestamp - t0 }); });
  c.on("Network.loadingFailed", e => { const r = req.get(e.requestId); if (r) { r.end = e.timestamp - t0; r.bytes = 0; r.failed = e.errorText; } });
  c.on("Network.loadingFinished", e => { const r = req.get(e.requestId); if (r) { r.end = e.timestamp - t0; r.bytes = e.encodedDataLength; } });
  await p.goto(url, { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 240000 });
  let quiet = 0, lastN = -1, guard = 0; while (quiet < 8 && guard++ < 160) { await wait(250); const n = [...req.values()].filter(r => r.end !== undefined).length; quiet = n === lastN && [...req.values()].every(r => r.end !== undefined) ? quiet + 1 : 0; lastN = n; }
  const markMs = await p.evaluate(() => { const m = performance.getEntriesByName("room-first-frame")[0]; return m ? m.startTime : null; });
  const navStart = await p.evaluate(() => performance.timeOrigin);
  const pending = [...req.values()].filter(r => r.end === undefined).map(r => r.url); if (pending.length) console.error("still pending:", pending);
  const all = [...req.values()].filter(r => r.end !== undefined && !/closet_lm_/.test(r.url));
  let first;
  if (markMs !== null) {   // the mark is on the page clock; convert: request times are relative to the first request (~navigation start)
    first = markMs / 1000;
  } else {
    const later = all.filter(r => /_lm_(practical|desklamp|day)\.ktx2/.test(r.url)).map(r => r.start).sort((a, b) => a - b)[0];
    first = later !== undefined ? later : Infinity;
  }
  const sum = list => list.reduce((s, r) => s + (r.bytes || 0), 0);
  const before = all.filter(r => r.end <= first + .05), kind = u => /\.glb/.test(u) ? "glb" : /\.ktx2/.test(u) ? "lightmaps" : /\.js/.test(u) ? "js" : /\.(webp|jpg|png|svg)/.test(u) ? "images" : /\.woff2/.test(u) ? "fonts" : "other";
  const byKind = list => list.reduce((o, r) => { const k = kind(r.url); o[k] = +((o[k] || 0) + r.bytes / 1e6).toFixed(3); return o; }, {});
  const res = { profile: phone ? "phone" : "desktop", url, firstFrameS: +first.toFixed(2), beforeFirstFrameMB: +(sum(before) / 1e6).toFixed(3), fullyLoadedMB: +(sum(all) / 1e6).toFixed(3), requests: all.length,
    firstByKind: byKind(before), allByKind: byKind(all) };
  console.log(JSON.stringify(res)); out.push(res);
  await b.close();
}
