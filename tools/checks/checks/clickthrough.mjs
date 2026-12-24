// Click through the whole site in a real browser (webapp-testing): it starts its own GitHub-Pages-like server (lib/serve.mjs),
// then on each device: the tour's five stops, all 19 hotspots (each opens its drawer; the last brings the reward card), walk
// mode (walks), both closet doors, the Rubik's cube (How to play, a turn, Esc), the guitar (How to play, menu, settings, a song,
// Esc), the sound button, the résumé (opens, PDF reachable, closes), the contact links, the 404 page and every old-address stub.
// Every console error or warning, page error and failed request is collected; the run fails on any.
//   node checks/clickthrough.mjs [--dev=desktop,phone,small,landscape] [--shots=<dir>] [--url=<site root> (skips the server)]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, EDGE, PHONE, DESKTOP, wait } from "../lib/pw.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const opt = k => (process.argv.find(a => a.startsWith("--" + k + "=")) || "").slice(k.length + 3);
const DEVICES = {
  desktop: DESKTOP,
  phone: PHONE,                                                                  // 390 x 844
  small: { ...PHONE, viewport: { width: 360, height: 740 } },                    // a small Android phone
  landscape: { ...PHONE, viewport: { width: 844, height: 390 } },                // a phone on its side
};
const devs = (opt("dev") || "desktop,phone,small,landscape").split(","), shots = opt("shots");
let base = opt("url"), server = null;
if (!base) {
  const port = 8810 + Math.floor(Math.random() * 80);
  server = spawn(process.execPath, [path.join(HERE, "../lib/serve.mjs"), String(port)], { stdio: "ignore" });
  base = `http://localhost:${port}/PersonalWebsite/`;
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) break; } catch {} await wait(100); }
}
if (shots) fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ ...EDGE, headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const R = []; let dev = "";
const ok = (name, pass, info = "") => { R.push({ dev, name, pass }); console.log((pass ? "PASS " : "FAIL ") + `[${dev}] ` + name + (info !== "" && !pass ? "  " + JSON.stringify(info).slice(0, 300) : "")); };

async function run(name) {
  dev = name;
  const D = DEVICES[name], ctx = await browser.newContext({ ...D }), p = await ctx.newPage(), touch = !!D.hasTouch;
  const problems = [];
  p.on("console", m => { if ((m.type() === "error" || m.type() === "warning") && !/favicon/.test(m.text())) problems.push(m.type() + ": " + m.text().slice(0, 160)); });
  p.on("pageerror", e => problems.push("pageerror: " + String(e).slice(0, 160)));
  p.on("requestfailed", r => { if (!/favicon|goatcounter|gc\.zgo/.test(r.url())) problems.push("failed: " + r.url().slice(-80) + " " + (r.failure() || {}).errorText); });
  p.on("response", r => { if (r.status() >= 400 && !/favicon|\/nope-/.test(r.url())) problems.push("http " + r.status() + ": " + r.url().slice(-80)); });
  const ev = (f, a) => p.evaluate(f, a), shot = async n => { if (shots) await p.screenshot({ path: path.join(shots, `${name}-${n}.png`) }); };
  const tap = async (x, y) => { if (touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); };
  const toStop = n => ev(n => { const max = document.getElementById("film").offsetHeight - innerHeight; scrollTo(0, Room.stops[n] * max); }, n);
  const project = k => ev(k => { const v = __room.uses[k].center.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; }, k);
  const walkTo = async (k, R = [1.2, 1.0, .85, .7]) => {   // stand about a metre from a thing, looking at it (the free spot nearest the room's middle)
    await ev(([k, R]) => { const c = __room.uses[k].center; let best = null;
      for (const r of R) { for (let a = 0; a < 6.28; a += .1) { const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, q = __room.collide(x, z); if (Math.hypot(q[0] - x, q[2] - z) < 1e-6) { const d = Math.hypot(x - 3.4, z - 2.9); if (!best || d < best[2]) best = [x, z, d]; } } if (best) break; }
      const dx = c.x - best[0], dz = c.z - best[1], d = Math.hypot(dx, dz); __room.place(best[0], best[1], Math.atan2(dx, -dz), -Math.atan2(1.6 - c.y, d)); }, [k, R]);
    await wait(1600);
  };

  await p.goto(base + "?debug", { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), null, { timeout: 240000 });
  await wait(1500); await shot("landing");

  // the tour
  for (let n = 0; n < 5; n++) { await toStop(n); await wait(1700); await shot("stop-" + n); }
  ok("the tour reaches the bed (last stop)", (await ev(() => Room.progress())) > .9);
  await ev(() => scrollTo(0, 0)); await wait(1200);

  // all hotspots
  const total = await ev(() => +document.getElementById("foundT").textContent);
  ok("19 things to find", total === 19, total);
  const keys = await ev(() => [...document.querySelectorAll(".spot")].map(s => s.getAttribute("data-spot")).filter(k => k !== "frames"));
  const homes = await ev(keys => Object.fromEntries(keys.map(k => [k, Room.home(k)])), keys);
  let opened = 0; const bad = [];
  for (const k of keys) {
    await toStop(homes[k]); await wait(1300);
    await ev(k => document.querySelector('.spot[data-spot="' + k + '"]').click(), k); await wait(900);
    const d = await ev(() => ({ open: !document.getElementById("drawer").hidden, title: document.getElementById("drawerTitle").textContent }));
    if (d.open && d.title) opened++; else bad.push(k);
    if (k === keys[0]) await shot("drawer");
    if (await ev(() => !document.getElementById("drawer").hidden)) { await ev(() => document.getElementById("drawerClose").click()); await wait(450); }
  }
  ok(`every hotspot opens its drawer (${opened} of ${keys.length})`, opened === keys.length, bad);
  const found = await ev(() => document.getElementById("foundN").textContent);
  ok("found counter reaches 19", found === "19", found);
  const rw = await ev(() => { const r = document.getElementById("reward"); return { shown: !r.hidden, links: [...r.querySelectorAll("a[href]")].map(a => a.getAttribute("href")), play: !!document.getElementById("rewardPlay") }; });
  ok("the reward card shows, with LinkedIn, GitHub, email and the bonus song", rw.shown && rw.links.some(h => /linkedin/.test(h)) && rw.links.some(h => /github/.test(h)) && rw.links.some(h => /^mailto:/.test(h)) && rw.play, rw);
  await shot("reward");
  if (rw.shown) { await ev(() => document.getElementById("rewardClose").click()); await wait(500); }

  // walk mode
  await ev(() => scrollTo(0, 0)); await wait(1000);
  await ev(() => document.querySelector("[data-explore]").click()); await wait(1500);
  const w0 = await ev(() => __room.walker());
  ok("Walk button enters walk mode", w0.free);
  if (touch) { await ev(() => Room.move(0, 1)); await wait(1200); await ev(() => Room.move(0, 0)); } else { await p.keyboard.down("KeyW"); await wait(1200); await p.keyboard.up("KeyW"); }
  await wait(400); const w1 = await ev(() => __room.walker());
  ok("you can walk", Math.hypot(w1.pos[0] - w0.pos[0], w1.pos[2] - w0.pos[2]) > .2);
  await shot("walk");

  // closet doors (point at them and click / tap)
  await walkTo("doorL", [2.2, 1.9, 1.6]); await wait(300);   // far enough back that both doors are on a phone screen
  for (const k of ["doorL", "doorR"]) { const at = await project(k); await tap(at[0], at[1]); await wait(1800); }
  const doors = await ev(() => ({ L: __room.uses.doorL.open, R: __room.uses.doorR.open, lazy: __room.lazy() }));
  ok("both closet doors open, and the closet's light has loaded", doors.L && doors.R && doors.lazy.done, doors);
  await shot("closet");
  for (const k of ["doorL", "doorR"]) { const at = await project(k); await tap(at[0], at[1]); await wait(1500); }

  // the Rubik's cube
  await walkTo("cube"); { const at = await project("cube"); await tap(at[0], at[1]); } await wait(2500);
  const cs = await ev(() => window.__mrPlay && __mrPlay.cube && __mrPlay.cube.debug());
  ok("tapping the cube opens the game", !!cs && cs.active, cs && { active: cs.active });
  if (await ev(() => { const c = document.querySelector(".cubeui [data-intro]"); return !!c && !c.hidden; })) { await shot("cube-how"); await ev(() => document.querySelector('.cubeui [data-intro] [data-act="play"]').click()); await wait(500); }
  await p.keyboard.press("r"); await p.waitForFunction(() => !__mrPlay.cube.debug().busy, null, { timeout: 15000 }); await wait(200);
  ok("a key turns the cube", (await ev(() => __mrPlay.cube.debug().moves)) >= 1);
  await shot("cube");
  await p.keyboard.press("Escape"); await wait(2200);
  ok("Esc puts the cube back", !(await ev(() => Room.playing())));

  // the guitar
  await walkTo("guitar"); { const at = await project("guitar"); await tap(at[0], at[1]); } await wait(3000);
  ok("tapping the guitar opens How to play", (await ev(() => document.querySelector(".gtrui") && document.querySelector(".gtrui").getAttribute("data-s"))) === "how");
  await shot("guitar-how");
  await ev(() => document.querySelector('.gtrui [data-a="play"]').click()); await wait(600);
  ok("Play shows the song menu (six songs, seven once everything is found)", (await ev(() => document.querySelectorAll(".gtrui [data-song]").length)) >= 6);
  await shot("guitar-menu");
  const hasSet = await ev(() => !!document.querySelector('.gtrui [data-a="settings"]'));
  if (hasSet) { await ev(() => document.querySelector('.gtrui [data-a="settings"]').click()); await wait(500); await shot("guitar-settings");
    ok("Settings opens", (await ev(() => document.querySelector(".gtrui").getAttribute("data-s"))) === "settings");
    await ev(() => { const b = document.querySelector('.gtrui [data-a="back"]') || document.querySelector('.gtrui [data-a="close"]'); if (b) b.click(); }); await wait(500); }
  else ok("Settings button is there", false);
  await ev(() => { __mrPlay.guitar.debug.bot(true); __mrPlay.guitar.debug.start(0, "normal"); }); await wait(6000);
  const gs = await ev(() => __mrPlay.guitar.debug.state());
  ok("a song plays (the bot hits notes, the sound is on)", gs.hits.length > 3 && (await ev(() => __room.sound().on)), { hits: gs.hits.length });
  await shot("guitar-song");
  await p.keyboard.press("Escape"); await wait(2500);
  ok("Esc leaves the guitar, all audio stops", !(await ev(() => Room.playing())) && (await ev(() => __mrPlay.guitar.debug.live())) === 0);
  await ev(() => document.getElementById("exploreExit").click()); await wait(1200);

  // the sound button
  const s0 = await ev(() => Room.sound()); await ev(() => document.getElementById("soundBtn").click()); await wait(300);
  const s1 = await ev(() => ({ on: Room.sound(), pressed: document.getElementById("soundBtn").getAttribute("aria-pressed") }));
  ok("the sound button switches sound and says so", s1.on !== s0 && s1.pressed === String(s1.on), { s0, s1 });
  if (s1.on) await ev(() => document.getElementById("soundBtn").click());

  // the résumé
  await ev(() => document.querySelector("[data-resume]").click()); await wait(900);
  const rs = await ev(() => { const d = document.getElementById("resume"); return { open: d.open, src: (d.querySelector("iframe") || {}).src || "", pdf: [...d.querySelectorAll("a[href$='.pdf']")].map(a => a.href) }; });
  ok("Résumé opens its viewer with the PDF", rs.open && /\.pdf/.test(rs.src), rs);
  const pdfOk = rs.pdf.length ? (await p.request.get(rs.pdf[0])).ok() : false;
  ok("the PDF downloads (200)", pdfOk);
  await shot("resume");
  await p.keyboard.press("Escape"); await wait(600);
  ok("Esc closes the résumé", await ev(() => !document.getElementById("resume").open));

  // contact links: present and pointing at real places (not followed: they leave the site)
  const links = await ev(() => [...document.querySelectorAll("#contact a[href], .rail a[href], footer a[href]")].map(a => a.getAttribute("href")));
  ok("contact links: email, LinkedIn and GitHub", links.some(h => /^mailto:.+@/.test(h)) && links.some(h => /^https:\/\/(www\.)?linkedin\.com\//.test(h)) && links.some(h => /^https:\/\/github\.com\//.test(h)), links);
  const anchors = await ev(() => [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute("href")).filter(h => h.length > 1 && !document.getElementById(h.slice(1))));
  ok("every in-page link has its target", anchors.length === 0, anchors);

  // 404 and the old page addresses
  const r404 = await p.request.get(base + "nope-" + Date.now() + ".html");
  ok("an unknown address gets the 404 page (status 404)", r404.status() === 404 && /<title>[^<]+<\/title>/.test(await r404.text()));
  const p404 = await ctx.newPage(); await p404.goto(base + "nope-page.html"); await wait(800);
  ok("the 404 page has a way home", await p404.evaluate(() => [...document.querySelectorAll("a[href]")].some(a => /PersonalWebsite\/?$|index\.html|^\.\/?$|^\/PersonalWebsite/.test(a.getAttribute("href")) || a.getAttribute("href") === "./")));
  if (shots) await p404.screenshot({ path: path.join(shots, `${name}-404.png`) }); await p404.close();
  const STUBS = { about: "about", blog: "top", contact: "contact", experience: "work", projects: "projects", resume: "resume", skills: "skills" };
  for (const [f, id] of Object.entries(STUBS)) {
    const q = await ctx.newPage();
    await q.goto(base + f + ".html", { waitUntil: "domcontentloaded" });
    const got = await q.waitForFunction(id => location.pathname.endsWith("/index.html") && location.hash === "#" + id, id, { timeout: 60000 }).then(() => true, () => false);
    ok(`${f}.html sends you to #${id}`, got, await q.evaluate(() => location.href));
    await q.close();
  }
  ok("no console errors or warnings, no failed requests", problems.length === 0, problems.slice(0, 8));
  await ctx.close();
}

for (const d of devs) { try { await run(d); } catch (e) { ok("run finished", false, String(e).slice(0, 300)); } }
await browser.close(); if (server) server.kill();
const fail = R.filter(r => !r.pass);
console.log(`\n${R.length - fail.length} of ${R.length} checks passed` + (fail.length ? "\nFAILED:\n" + fail.map(r => `  [${r.dev}] ${r.name}`).join("\n") : ""));
process.exit(fail.length ? 1 : 0);
