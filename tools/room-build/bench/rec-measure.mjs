// The record player, measured: how soon the music starts, clicks at every change, the level of each record against a guitar
// song, and frame time with a record spinning against the guitar view (desktop, and a phone with a 4x slower CPU).
//   node bench/rec-measure.mjs <url> [--audio] [--frames]        (both when neither is given)
// Clicks: an AudioWorklet on the site's master output keeps each 128-sample block's RMS. A change is clean when the sound
// never drops to under half (or jumps to over three times) its level from one 2.7 ms block to the next while it is loud.
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), url = args[0], doAudio = !args.includes("--frames") || args.includes("--audio"), doFrames = !args.includes("--audio") || args.includes("--frames");
if (!url) { console.error("usage: node bench/rec-measure.mjs <url> [--audio] [--frames]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const R = [], ok = (name, pass, info = "") => { R.push(!!pass); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + JSON.stringify(info) : "")); };
const POSE = [5.6, 1.25, .67, -.72];

async function launch(phone) {
  const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 600000,
    args: ["--window-size=1536,920", "--window-position=0,0", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  const p = (await b.pages())[0]; await p.bringToFront();
  if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" });
  else await p.setViewport({ width: 1440, height: 900 });
  const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(url + "?debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 180000 }); await wait(2500);
  await p.evaluate(() => Room.explore(true)); await wait(1200); await p.evaluate(P => __room.place(...P), POSE); await wait(1200);
  return { b, p, errs, ev: (f, ...a) => p.evaluate(f, ...a) };
}
const openRecords = async (p, ev) => {
  await ev(P => __room.place(...P), POSE); await wait(300); await ev(() => __room.use("records"));
  await p.waitForFunction(() => window.__mrPlay && __mrPlay.records && Room.playing() === "records" && document.querySelector(".recui"), { timeout: 20000 }); await wait(1500);
  if (await ev(() => __mrPlay.records.debug.state().screen === "how")) { await ev(() => document.querySelector('.recui [data-a="go"]').click()); await wait(400); }
};
const playRec = async (p, ev, i) => {
  if (await ev(() => __mrPlay.records.debug.state().screen === "player")) { await p.keyboard.press("Escape"); await wait(300); }
  const t0 = Date.now(); await ev(i => document.querySelector(`.recui [data-rec="${i}"]`).click(), i);
  await p.waitForFunction(i => { const s = __mrPlay.records.debug.state(); return s.idx === i && s.state === "play" && !s.paused && s.audio > .05; }, { timeout: 10000, polling: 20 }, i);
  return Date.now() - t0;
};

if (doAudio) {
  const { b, p, errs, ev } = await launch(false);
  await openRecords(p, ev);
  const first = await playRec(p, ev, 0);
  // the meter on the master output
  await ev(async () => {
    const { ac, out } = __mrPlay.records.debug.tap();
    const code = `class M extends AudioWorkletProcessor { process(i) { const c = i[0] && i[0][0]; let s = 0, pk = 0; if (c) for (let k = 0; k < c.length; k++) { const v = c[k]; s += v * v; const a = v < 0 ? -v : v; if (a > pk) pk = a; } this.port.postMessage([currentTime, c ? Math.sqrt(s / c.length) : 0, pk]); return true; } } registerProcessor('meter', M);`;
    await ac.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: "application/javascript" })));
    const n = new AudioWorkletNode(ac, "meter"), z = ac.createGain(); z.gain.value = 0; out.connect(n); n.connect(z); z.connect(ac.destination);
    window.__blk = []; n.port.onmessage = e => window.__blk.push(e.data); window.__ac = ac;
  });
  const mark = () => ev(() => window.__ac.currentTime);
  const blocks = (t0, t1) => ev((a, z) => window.__blk.filter(x => x[0] >= a && x[0] <= z), t0, t1);
  const dB = v => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
  // a change: the sound in the second around it, looked at block by block
  async function change(name, act, settle = 1600) {
    await wait(1200); const t = await mark(); await act(); await wait(settle);
    const bl = await blocks(t - .05, t + settle / 1000), steady = await blocks(t - 2.4, t - .1);
    const lvl = Math.sqrt(steady.reduce((s, x) => s + x[1] * x[1], 0) / Math.max(1, steady.length));
    const ext = arr => { let fall = 1, rise = 1, at = null; for (let k = 1; k < arr.length; k++) { const a = arr[k - 1][1], c = arr[k][1];
      if (a > Math.max(.004, lvl * .3) && c / a < fall) { fall = c / a; at = arr[k][0]; } if (c > Math.max(.004, lvl * .3) && a > 1e-6 && c / a > rise) rise = c / a; } return { fall, rise, at }; };
    const base = ext(steady), x = ext(bl);   // the music's own fastest changes, and the change's
    const clean = x.fall >= Math.min(.5, base.fall * .6) && x.rise <= Math.max(3, base.rise * 1.6);
    ok(`no click: ${name}`, clean, { levelDb: dB(lvl), music: { fall: +base.fall.toFixed(2), rise: +base.rise.toFixed(2) }, change: { fall: +x.fall.toFixed(2), rise: +x.rise.toFixed(2), at: x.at && +(x.at - t).toFixed(3) } });
  }
  const key = k => async () => { await p.keyboard.press(k); };
  await change("Pause (the needle lifts)", key("Space"));
  const tr = Date.now(); await p.keyboard.press("Space");
  await p.waitForFunction(() => { const s = __mrPlay.records.debug.state(); return s.state === "play" && !s.paused; }, { polling: 20 }); const resume = Date.now() - tr;
  await wait(400);
  await change("Play again (the needle drops)", async () => { await key("Space")(); await wait(1500); await key("Space")(); });
  await change("→ 10 s on", key("ArrowRight"));
  await change("← 10 s back", key("ArrowLeft"));
  await change("33 → 45", key("4"));
  await change("45 → 33", key("3"));
  await change("Next record: the old one fades before it is taken off", key("n"), 700);
  await change("Next record: the needle drop", async () => {}, 2600);
  await change("Crackle off", () => ev(() => document.querySelector('.recui [data-set="crackle"]').click()));
  await change("Crackle on", () => ev(() => document.querySelector('.recui [data-set="crackle"]').click()));
  await change("Volume down", async () => { await ev(() => document.querySelector(".recui [data-vol]").focus()); for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowLeft"); });
  await ev(() => { const v = document.querySelector(".recui [data-vol]"); v.value = .8; v.dispatchEvent(new Event("input", { bubbles: true })); });
  ok("the music starts within about 1 s of choosing a record (sleeve, platter, arm, needle), and within half a second of Play", first < 1500 && resume < 600, { firstMs: first, resumeMs: resume });

  // the level of each record (crackle off, volume as set, 8 s from a third of the way in) against a guitar song
  await ev(() => document.querySelector('.recui [data-set="crackle"]').click()); await ev(() => Room.unlock());
  await p.keyboard.press("Escape"); await wait(400);
  const levels = {};
  const cnt = await ev(() => document.querySelectorAll(".recui [data-rec]").length);
  for (let i = 0; i < cnt; i++) {
    await playRec(p, ev, i); const dur = await ev(() => __mrPlay.records.debug.state().dur);
    let all = [];
    for (const at of [250, 500, 750]) {   // three 6 s windows, a quarter, half and three quarters through; quiet blocks (under -50 dB) left out, like the encoder
      await ev(v => { const r = document.querySelector(".recui [data-prog]"); r.value = v; r.dispatchEvent(new Event("input", { bubbles: true })); r.dispatchEvent(new Event("change", { bubbles: true })); }, at);
      await wait(1500); const t = await mark(); await wait(6000); all = all.concat(await blocks(t, t + 6));
    }
    const g = all.filter(x => x[1] > .00316);
    levels[await ev(() => __mrPlay.records.debug.state().id)] = dB(Math.sqrt(g.reduce((s, x) => s + x[1] * x[1], 0) / Math.max(1, g.length)));
    await p.keyboard.press("Escape"); await wait(300);
  }
  // a guitar song through the same output (the bot plays it)
  await ev(() => { __mrPlay.records.debug.settings.keep = false; }); await p.keyboard.press("Escape"); await wait(1500);
  await ev(() => __room.use("guitar")); await p.waitForFunction(() => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.active(), { timeout: 20000 }); await wait(800);
  await ev(() => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(1, "easy"); }); await wait(4000);
  const tg = await mark(); await wait(12000); const gb = (await blocks(tg, tg + 12)).filter(x => x[1] > .00316);
  const gtr = dB(Math.sqrt(gb.reduce((s, x) => s + x[1] * x[1], 0) / Math.max(1, gb.length)));
  const vals = Object.values(levels), spread = +(Math.max(...vals) - Math.min(...vals)).toFixed(1), mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  ok("record levels within 6 dB of each other over the 18 s sampled (gated; a quiet piece like the Gymnopédie reads lower in short windows, the files are matched to -23.5 dB over their whole length)", spread <= 6, { levels, spread });
  ok("records sit within 3 dB of a guitar song (gated)", Math.abs(mean - gtr) <= 3, { recordsMean: +mean.toFixed(1), guitar: gtr });
  const peak = Math.max(...(await ev(() => window.__blk.map(x => x[2]))));
  ok("never clips (peak under 0 dBFS at the output)", peak < 1, { peakDb: dB(peak) });
  ok("no console errors (audio)", errs.length === 0, errs.slice(0, 4));
  await b.close();
}

if (doFrames) {
  for (const phone of [false, true]) {
    const { b, p, errs, ev } = await launch(phone);
    const cdp = await p.target().createCDPSession();
    if (phone) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const walk = await ev(() => Room.bench(5));
    await ev(() => __room.use("guitar")); await p.waitForFunction(() => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.active(), { timeout: 30000 }); await wait(2000);
    const gMenu = await ev(() => Room.bench(5));
    await ev(() => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(0, "easy"); }); await wait(2500);
    const gSong = await ev(() => Room.bench(5));
    for (let i = 0; i < 4 && await ev(() => !!Room.playing()); i++) { await p.keyboard.press("Escape"); await wait(700); }
    await wait(1500);
    await openRecords(p, ev); await playRec(p, ev, 2); await wait(1500);
    const rec = await ev(() => Room.bench(5));
    await ev(() => { __mrPlay.records.debug.settings.keep = true; }); await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await wait(2000);
    const behind = await ev(() => Room.bench(5));   // back to walking, the record still playing behind
    const f = x => ({ fps: x.fps, avgMs: x.avgMs, p95Ms: x.p95Ms, worstMs: x.worstMs, draws: x.drawCalls });
    const tag = phone ? "phone (4x slower CPU)" : "desktop";
    console.log(tag, JSON.stringify({ walk: f(walk), guitarMenu: f(gMenu), guitarSong: f(gSong), recordSpinning: f(rec), walkingWithRecord: f(behind) }));
    ok(`${tag}: a record spinning is no slower than the guitar view (avg within 10% or 1 ms of the guitar song)`, rec.avgMs <= Math.max(gSong.avgMs * 1.1, gSong.avgMs + 1), { record: rec.avgMs, guitarSong: gSong.avgMs, guitarMenu: gMenu.avgMs });
    ok(`${tag}: walking with a record playing behind costs no more than walking (within 10% or 1 ms)`, behind.avgMs <= Math.max(walk.avgMs * 1.1, walk.avgMs + 1), { walk: walk.avgMs, withRecord: behind.avgMs });
    ok(`${tag}: no console errors`, errs.length === 0, errs.slice(0, 4));
    await b.close();
  }
}
console.log(`\n${R.filter(Boolean).length}/${R.length} passed`);
process.exit(R.every(Boolean) ? 0 : 1);
