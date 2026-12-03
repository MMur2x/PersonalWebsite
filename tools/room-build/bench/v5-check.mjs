// The v5 features in a real browser, the way a visitor would use them (mouse clicks / taps, keys):
//   node bench/v5-check.mjs <url> [shotsDir] [--phone]
// Loading bar (never backwards, reaches 100, goes away), the tour stops, walk mode, every spot (incl. Projects, with
// Previous / Next), the found total and the "You found everything" card, the résumé dialog, sound (off by default, nothing
// made before a click, the speaker button, a song switches it on, muting keeps the game going), the bonus song, no console errors.
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), url = args[0], shots = args[1] && !args[1].startsWith("--") ? args[1] : null, phone = args.includes("--phone");
if (!url) { console.error("usage: node bench/v5-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, protocolTimeout: 600000,
  args: ["--window-size=" + (phone ? "430,900" : "1460,1000"), "--window-position=0,0", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const p = (await b.pages())[0]; await p.bringToFront();
if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
else await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const errs = []; p.on("pageerror", e => errs.push("pageerror: " + e.message)); p.on("console", m => { if (m.type() === "error" || m.type() === "warning") errs.push(m.type() + ": " + m.text()); });
p.on("requestfailed", r => { if (!/gc\.zgo\.at/.test(r.url())) errs.push("requestfailed: " + r.url() + " " + (r.failure() && r.failure().errorText)); });
// record every value the loading bar shows, from the very start
await p.evaluateOnNewDocument(() => {
  window.__bar = []; window.__still = null;
  document.addEventListener("DOMContentLoaded", () => {
    const l = document.getElementById("loader"); if (!l) return;
    window.__still = getComputedStyle(document.body, "::before").backgroundImage;
    new MutationObserver(() => { const v = +l.getAttribute("aria-valuenow"); if (window.__bar[window.__bar.length - 1] !== v) window.__bar.push(v); }).observe(l, { attributes: true, attributeFilter: ["aria-valuenow"] });
  });
});
await p.goto(url + (url.includes("?") ? "&" : "?") + "debug", { waitUntil: "load" });
await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room, { timeout: 240000 });
await wait(2500);
const R = [], ok = (name, pass, info = "") => { R.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + (typeof info === "string" ? info : JSON.stringify(info)) : "")); };
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + (phone ? "phone-" : "") + n + ".png" }); };
const ev = (f, ...a) => p.evaluate(f, ...a);
const click = async sel => { const h = await p.$(sel); if (!h) throw new Error("no " + sel); if (phone) await h.tap(); else await h.click(); };

/* ---- loading */
const bar = await ev(() => ({ seq: window.__bar, hidden: document.getElementById("loader").hidden, role: document.getElementById("loader").getAttribute("role"), still: window.__still }));
ok("loading bar: role=progressbar, values never go backwards, reach 100, then it goes away",
  bar.role === "progressbar" && bar.seq.length > 1 && bar.seq.every((v, i) => !i || v >= bar.seq[i - 1]) && bar.seq[bar.seq.length - 1] === 100 && bar.hidden, { n: bar.seq.length, first: bar.seq.slice(0, 4), last: bar.seq.slice(-3), hidden: bar.hidden });
ok("the still picture of the room shows while it loads", /room-still/.test(bar.still || ""), (bar.still || "").slice(0, 90));
ok("first view first: first-frame mark set, lamps and daylight came after it", await ev(() => {
  const m = performance.getEntriesByName("room-first-frame")[0]; if (!m) return false;
  const lat = performance.getEntriesByType("resource").filter(e => /_lm_(practical|desklamp)\.ktx2/.test(e.name) && !/closet/.test(e.name));
  return lat.length > 0 && lat.every(e => e.startTime >= m.startTime - 1);
}));
const lay = await ev(() => __room.layers());
ok("every lightmap layer arrived", lay.need.every((n, i) => lay.got[i] >= n), lay);

/* ---- sound: off, and nothing made before you interact */
const s0 = await ev(() => ({ room: __room.sound(), btn: document.getElementById("soundBtn").getAttribute("aria-pressed"), size: (() => { const r = document.getElementById("soundBtn").getBoundingClientRect(); return [r.width, r.height]; })() }));
ok("sound is off by default and no AudioContext exists before a click", !s0.room.on && !s0.room.made && s0.btn === "false", s0);
ok("the speaker button is at least 44 x 44", s0.size[0] >= 44 && s0.size[1] >= 44, s0.size);

/* ---- the tour: each stop */
for (let n = 0; n < 5; n++) {
  await ev(n => { const max = document.getElementById("film").offsetHeight - innerHeight; scrollTo(0, Room.stops[n] * max); }, n); await wait(1600);
  await shot("stop-" + n);
}
ok("the tour reaches the last stop", (await ev(() => Room.progress())) > .9, await ev(() => Room.progress()));
await ev(() => scrollTo(0, 0)); await wait(1500);

/* ---- every spot: through the room API + the page's own click handler (as the dots are offered at their stops) */
const total = await ev(() => +document.getElementById("foundT").textContent);
ok("found total comes from the spots: 19", total === 19, total);
const keys = await ev(() => [...document.querySelectorAll(".spot")].map(s => s.getAttribute("data-spot")).filter(k => k !== "frames"));
const homes = await ev(keys => Object.fromEntries(keys.map(k => [k, Room.home(k)])), keys);
let opened = 0, last = null;
for (const k of keys) {
  if (k === keys[keys.length - 1]) break;   // the last one is clicked below, for the reward
  await ev(n => { const max = document.getElementById("film").offsetHeight - innerHeight; scrollTo(0, Room.stops[n] * max); }, homes[k]); await wait(1300);
  await ev(k => document.querySelector('.spot[data-spot="' + k + '"]').click(), k); await wait(900);
  const d = await ev(() => ({ open: !document.getElementById("drawer").hidden, title: document.getElementById("drawerTitle").textContent }));
  if (d.open && d.title) opened++; else console.log("   spot", k, d);
  if (k === "projects") {
    await shot("projects-drawer");
    const t0 = d.title; await ev(() => [...document.querySelectorAll("#drawerKeys button")].find(b => b.textContent === "Next").click()); await wait(200);
    const t1 = await ev(() => document.getElementById("drawerTitle").textContent);
    await ev(() => [...document.querySelectorAll("#drawerKeys button")].find(b => b.textContent === "Previous").click()); await wait(200);
    const t2 = await ev(() => document.getElementById("drawerTitle").textContent);
    await ev(() => [...document.querySelectorAll("#drawerKeys button")].find(b => b.textContent === "Previous").click()); await wait(200);
    const t3 = await ev(() => [document.getElementById("drawerTitle").textContent, document.getElementById("drawerKicker").textContent]);
    ok("Projects spot opens the project cards, Next / Previous page through the four (wrapping round)", t0 === "Homework Tracker" && t1 === "Crypto Investment App" && t2 === t0 && t3[0] === "QR Code Generator" && /4 of 4/.test(t3[1]), { t0, t1, t2, t3 });
    const pose = await ev(() => __room.focusPose("projects"));
    ok("the camera walks up to the pinboard (inside the room, facing it)", pose[0][0] > .6 && pose[0][0] < 2 && pose[1][0] < .2, pose);
  }
  last = k; await ev(() => document.getElementById("drawerClose").click()); await wait(500);
}
ok("every spot opens its drawer", opened === keys.length - 1, { opened, of: keys.length - 1 });
ok("no reward before the last one", await ev(() => document.getElementById("reward").hidden));
const lastK = keys[keys.length - 1];
await ev(n => { const max = document.getElementById("film").offsetHeight - innerHeight; scrollTo(0, Room.stops[n] * max); }, homes[lastK]); await wait(1300);
await ev(k => document.querySelector('.spot[data-spot="' + k + '"]').click(), lastK); await wait(1200);
const rw = await ev(() => { const r = document.getElementById("reward"); return { shown: !r.hidden && r.classList.contains("is-on"), count: document.getElementById("rewardCount").textContent, live: document.getElementById("rewardLive").textContent, found: document.getElementById("foundN").textContent, focusIn: r.contains(document.activeElement), links: [...r.querySelectorAll("a")].map(a => a.href), play: !document.getElementById("rewardPlay").hidden }; });
ok("19 of 19: the reward card slides in, is announced, and does not take focus", rw.shown && rw.count === "19 of 19 found" && /found everything/.test(rw.live) && rw.found === "19" && !rw.focusIn, rw);
ok("it has LinkedIn, GitHub and email links, and the bonus song", rw.links.some(h => /linkedin/.test(h)) && rw.links.some(h => /github/.test(h)) && rw.links.some(h => /^mailto:/.test(h)) && rw.play, rw.links);
const cover = await ev(() => { const r = document.getElementById("reward").getBoundingClientRect(); return +(r.width * r.height / (innerWidth * innerHeight)).toFixed(3); });
ok("the card is small (covers under 30% of the screen)", cover < .3, cover);
await shot("reward");
await ev(() => document.getElementById("drawerClose").click()); await wait(500);
await p.keyboard.press("Escape"); await wait(600);
ok("Esc dismisses the card", await ev(() => document.getElementById("reward").hidden));

/* ---- the résumé */
await click("#nav [data-resume]"); await wait(800);
ok("the résumé dialog opens", await ev(() => document.getElementById("resume").open));
await ev(() => document.querySelector("#resume [data-close]").click()); await wait(400);

/* ---- walk mode */
await click(".dock__walk"); await wait(1500);
ok("walk mode starts from the dock button", await ev(() => Room.exploring() && !document.getElementById("hud").hidden));
if (!phone) { const w0 = await ev(() => __room.walker().pos); await p.keyboard.down("w"); await wait(700); await p.keyboard.up("w"); await wait(400); const w1 = await ev(() => __room.walker().pos);
  ok("W walks", Math.hypot(w1[0] - w0[0], w1[2] - w0[2]) > .1, { w0, w1 }); }
await shot("walk");

/* ---- the speaker button, then the bonus song (switches sound on), then muting mid-song */
await click("#soundBtn"); await wait(400);
const s1 = await ev(() => ({ room: __room.sound(), btn: document.getElementById("soundBtn").getAttribute("aria-pressed") }));
ok("the speaker button switches sound on (and makes the AudioContext only now)", s1.room.on && s1.room.made && s1.btn === "true", s1);
await click("#soundBtn"); await wait(400);
ok("and off again", !(await ev(() => __room.sound().on)) && (await ev(() => document.getElementById("soundBtn").getAttribute("aria-pressed"))) === "false");
await ev(() => { document.getElementById("reward").hidden = false; }); await ev(() => document.getElementById("rewardPlay").click()); await wait(4500);
const gs = await ev(() => ({ st: __mrPlay.guitar && __mrPlay.guitar.debug.state(), list: [...document.querySelectorAll(".gtrui__song b")].map(x => x.textContent), snd: __room.sound(), btn: document.getElementById("soundBtn").getAttribute("aria-pressed") }));
ok("Play the bonus song: walk mode, the guitar, Jingle Bells starts", gs.st && gs.st.id === "jinglebells" && !gs.st.over, gs.st && { id: gs.st.id, t: gs.st.t });
ok("seven songs on the list once unlocked", gs.list.length === 7 && gs.list[6] === "Jingle Bells", gs.list);
ok("starting a song switches sound on, and the speaker shows it", gs.snd.on && gs.btn === "true", gs.snd);
await shot("bonus-song");
if (!phone) {
  await ev(() => document.getElementById("soundBtn").click()); await wait(1500);
  const gm = await ev(() => ({ st: __mrPlay.guitar.debug.state(), snd: __room.sound() }));
  ok("muting mid-song keeps the game running (silent)", !gm.snd.on && !gm.st.paused && !gm.st.over && gm.st.t > gs.st.t + 1, { t0: gs.st.t, t1: gm.st.t, on: gm.snd.on });
}
await p.keyboard.press("Escape"); await wait(800); await p.keyboard.press("Escape"); await wait(2000);
ok("Esc leaves the game", !(await ev(() => Room.playing())));

/* ---- found resets on a new visit */
await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 240000 }); await wait(1000);
ok("a new visit starts at 0 of 19, sound off", (await ev(() => document.getElementById("foundN").textContent + "/" + document.getElementById("foundT").textContent)) === "0/19" && !(await ev(() => window.__room ? __room.sound().on : Room.sound())));

const bad = errs.filter(e => !/favicon|DevTools/.test(e));
ok("no console errors or warnings", bad.length === 0, bad.slice(0, 6));
const fail = R.filter(r => !r.pass).length;
console.log(`\n${R.length - fail} of ${R.length} checks passed`);
await b.close();
process.exit(fail ? 1 : 0);
