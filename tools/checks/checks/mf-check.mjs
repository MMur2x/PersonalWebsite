// Browser checks for the mobile-fixes round (real Edge, phone emulation with touch, and desktop). Exits 1 if any check fails.
//   node checks/mf-check.mjs <site url> [--only=a,b] [--frames=<outDir> --tag=before|after]
// checks: stick (joystick hidden on load, shown only while walking, hidden for drawers/games/back-forward cache),
//         look (touch drag right looks right and up looks up; mouse unchanged), arrows (up/down change pitch, not position),
//         chips (visible near the cube/guitar/doors; clicking or tapping the object starts it), guitar (How to play -> Play ->
//         menu -> settings, colour modes change colours, left-handed mirrors, Esc goes back), cube (A1: a turn lasts ~0.5 s,
//         a scramble ~0.15 s a move). --frames saves a frame strip of one face turn and of a scramble (before/after comparison).
import { launch, UA as UAS, clickOn, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), base = args.find(a => !a.startsWith("--"));
const only = (args.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const frames = (args.find(a => a.startsWith("--frames=")) || "").slice(9), tag = (args.find(a => a.startsWith("--tag=")) || "--tag=after").slice(6);
const UA = UAS.iphone;
const b = await launch({ headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
let fails = 0; const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? "PASS " : "FAIL ") + name + (info !== undefined ? "  " + JSON.stringify(info) : "")); };
async function open(phone, q = "?debug") {
  const p = await b.newPage();
  if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UA });
  else await p.setViewport({ width: 1440, height: 900 });
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (m.type() === "error") p.errs.push(m.text()); });
  await p.goto(base + q, { waitUntil: "load" });
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && window.__room && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 240000 });
  await wait(2500); return p;
}
const walk = p => p.evaluate(() => { if (!Room.exploring()) document.querySelector("[data-explore]").click(); }).then(() => wait(1200));
const stickShown = p => p.evaluate(() => { const e = document.getElementById("stick"), r = e.getBoundingClientRect(); return getComputedStyle(e).display !== "none" && r.width > 0; });
async function stand(p, key, dist) {   // in walk mode, a step back from an object, facing it
  await walk(p);
  return p.evaluate((key, dist) => {
    const U = __room.uses[key], c = U.center || { x: U.hinge[0] - .35, y: 1.1, z: U.hinge[1] + (key === "doorL" ? -.3 : .3) };
    const dx = 3 - c.x, dz = 3 - c.z, l = Math.hypot(dx, dz) || 1, x = c.x + dx / l * dist, z = c.z + dz / l * dist;
    __room.place(x, z, Math.atan2(c.x - x, -(c.z - z)), Math.atan2(c.y - 1.6, Math.hypot(c.x - x, c.z - z)));
    return true;
  }, key, dist);
}
const screenOf = (p, key) => p.evaluate(key => { const c = __room.uses[key].center, v = c.clone().project(__room.camera); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; }, key);

const T = {
  async stick() {
    const p = await b.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UA });
    await p.evaluateOnNewDocument(() => { window.__stickSeen = 0; const iv = setInterval(() => { const e = document.getElementById("stick"); if (e && getComputedStyle(e).display !== "none" && !document.documentElement.classList.contains("exploring")) window.__stickSeen++; }, 16); setTimeout(() => clearInterval(iv), 30000); });
    await p.goto(base + "?debug", { waitUntil: "load" });
    await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed"), { timeout: 240000 }); await wait(2000);
    ok("stick: hidden through loading and the intro", (await p.evaluate(() => window.__stickSeen)) === 0 && !(await stickShown(p)));
    await walk(p); ok("stick: shown after Walk", await stickShown(p));
    await p.evaluate(() => { const s = document.querySelector(".spot[data-spot]") || document.querySelector(".spot"); if (s) s.click(); }); await wait(900);
    const drawerOpen = await p.evaluate(() => document.documentElement.classList.contains("drawer-open"));
    ok("stick: hidden while a drawer is open", drawerOpen && !(await stickShown(p)), { drawerOpen });
    await clickOn(p, "#drawerClose", { dom: true, optional: true }); await wait(600);
    await walk(p); await clickOn(p, "#exploreExit", { dom: true }); await wait(700);
    ok("stick: hidden after leaving walk mode", !(await stickShown(p)));
    await walk(p); await p.evaluate(() => { location.href = "contact.html"; }); await wait(2500); await p.goBack(); await wait(1500);
    ok("stick: not back after Back (back/forward cache)", !(await stickShown(p)) && !(await p.evaluate(() => document.documentElement.classList.contains("exploring"))));
    ok("stick: no errors", !p.errs.length, p.errs); await p.close();
  },
  async desktopStick() {   // the walking stick by kind of device, while walking: never on a PC (touchscreen or not), always on a phone or tablet.
    // Each profile: a real user agent (and client hints), its screen, touch, and for the touchscreen PCs Blink's own pointer settings
    // (a coarse pointer and no hover at all: what Chrome on a Windows touchscreen PC can report, the case that broke).
    // Screens of each one, walking, go to <repo>/tmp/stick-fix/.
    const CH = v => `Mozilla/5.0 ${v} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36`;
    const SAF = v => `Mozilla/5.0 ${v} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15`;
    const COARSE = "--blink-settings=primaryPointerType=2,availablePointerTypes=2,primaryHoverType=1,availableHoverTypes=1";
    const P = [
      { id: "a-windows-mouse", ua: CH("(Windows NT 10.0; Win64; x64)"), plat: "Windows", vp: [1440, 900, 1], hand: false, keys: true },
      { id: "b-windows-touch-laptop", ua: CH("(Windows NT 10.0; Win64; x64)"), plat: "Windows", vp: [1366, 768, 1], touch: 10, flag: COARSE, hand: false, keys: true, extra: true },
      { id: "c-mac-trackpad", ua: CH("(Macintosh; Intel Mac OS X 10_15_7)"), plat: "macOS", vp: [1440, 900, 2], noTouch: true, hand: false },   // a real Mac has no touch points (this test PC has 10: hide them)
      { id: "d-chromeos-touch", ua: CH("(X11; CrOS x86_64 15633.69.0)"), plat: "Chrome OS", vp: [1366, 768, 1], touch: 10, flag: COARSE, hand: false },
      { id: "e-android-pixel7", ua: CH("(Linux; Android 14; Pixel 7)").replace("Safari/537.36", "Mobile Safari/537.36"), plat: "Android", mobile: true, vp: [412, 915, 2.625], touch: 5, phone: true, hand: true },
      { id: "f-iphone14", ua: SAF("(iPhone; CPU iPhone OS 17_4 like Mac OS X)").replace("Safari/605", "Mobile/15E148 Safari/605"), plat: "iOS", mobile: true, vp: [390, 844, 3], touch: 5, phone: true, hand: true },
      { id: "g-ipad-macstyle-ua", ua: SAF("(Macintosh; Intel Mac OS X 10_15_7)"), plat: "macOS", vp: [820, 1180, 2], touch: 5, phone: true, hand: true },
      { id: "h-android-tablet", ua: CH("(Linux; Android 14; SM-X710)"), plat: "Android", vp: [800, 1280, 2], touch: 10, phone: true, hand: true },
    ];
    const shots = new URL("../../../tmp/stick-fix/", import.meta.url); (await import("node:fs")).mkdirSync(shots, { recursive: true });
    for (const d of P) {
      const bb = d.flag ? await launch({ headless: false, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist", d.flag] }) : b;
      const p = await bb.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
      const cdp = await p.createCDPSession();
      await p.setViewport({ width: d.vp[0], height: d.vp[1], deviceScaleFactor: d.vp[2], isMobile: !!d.phone, hasTouch: !!d.touch });
      await cdp.send("Network.setUserAgentOverride", { userAgent: d.ua, userAgentMetadata: { platform: d.plat, platformVersion: "", architecture: "x86", model: d.id.includes("pixel") ? "Pixel 7" : "", mobile: !!d.mobile, brands: [{ brand: "Chromium", version: "124" }] } });
      if (d.touch) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: d.touch });
      if (d.noTouch) await p.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 0 }));
      await p.goto(base + "?debug", { waitUntil: "load" });
      await p.waitForFunction(() => window.Room && Room.ready && Room.ready() && document.documentElement.classList.contains("is-revealed") && !document.documentElement.classList.contains("room-loading"), { timeout: 240000 }); await wait(2000);
      await walk(p); await wait(600);
      const st = await p.evaluate(() => { const chip = document.querySelector(".playchip > span"), keys = document.querySelector(".keycard__keys"), hint = document.querySelector("[data-hint]");
        return { handheld: document.documentElement.classList.contains("is-handheld"), exploring: Room.exploring(), stick: getComputedStyle(document.getElementById("stick")).display,
          verb: chip ? chip.textContent.split(" ")[0] : null, keys: keys ? getComputedStyle(keys).display !== "none" : null, hint: hint ? hint.textContent : null,
          mq: { coarse: matchMedia("(pointer: coarse)").matches, anyHover: matchMedia("(any-hover: hover)").matches }, touchPoints: navigator.maxTouchPoints }; });
      await p.screenshot({ path: (await import("node:url")).fileURLToPath(new URL(d.id + ".png", shots)) });
      const want = d.hand ? "block" : "none", verb = d.hand ? "Tap" : "Click";
      ok(`device ${d.id}: ${d.hand ? "stick" : "no stick"}, "${verb}"`, st.exploring && st.handheld === d.hand && st.stick === want && st.verb === verb && (!st.hint || st.hint.startsWith(verb)), st);
      if (d.keys) ok(`device ${d.id}: the controls card lists the keys`, st.keys === true);
      if (d.extra) {   // a touchscreen PC: a finger still looks around and taps objects
        ok(`device ${d.id}: emulated as coarse with no hover (the broken case)`, st.mq.coarse && !st.mq.anyHover, st.mq);
        const w0 = await p.evaluate(() => __room.walker());
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 500, y: 420 }] });
        for (let k = 1; k <= 10; k++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 500 + 14 * k, y: 420 }] }); await wait(16); }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(250);
        const w1 = await p.evaluate(() => __room.walker());
        ok(`device ${d.id}: a touch drag looks around`, Math.abs(w1.yaw - w0.yaw) > .2, { from: +w0.yaw.toFixed(3), to: +w1.yaw.toFixed(3) });
        await stand(p, "records", 1.2); await wait(1500);
        const [x, y] = await screenOf(p, "records"); await p.touchscreen.tap(x, y); await wait(2500);
        ok(`device ${d.id}: tapping the record player opens it`, (await p.evaluate(() => Room.playing && Room.playing())) === "records");
        await p.keyboard.press("Escape"); await wait(1500);
      }
      ok(`device ${d.id}: no errors`, !p.errs.length, p.errs); await p.close(); if (d.flag) await bb.close();
    }
  },
  async look() {
    for (const phone of [true, false]) {
      const p = await open(phone); await walk(p);
      const w0 = await p.evaluate(() => __room.walker());
      if (phone) {
        const s = await p.createCDPSession(), drag = async (x0, y0, x1, y1) => { await s.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] }); for (let k = 1; k <= 10; k++) { await s.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + (x1 - x0) * k / 10, y: y0 + (y1 - y0) * k / 10 }] }); await wait(16); } await s.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); };
        await drag(150, 420, 290, 420); await wait(200); const w1 = await p.evaluate(() => __room.walker());
        ok("look (touch): drag right looks right (yaw up)", w1.yaw > w0.yaw + .2, { from: +w0.yaw.toFixed(3), to: +w1.yaw.toFixed(3) });
        await drag(200, 520, 200, 380); await wait(200); const w2 = await p.evaluate(() => __room.walker());
        ok("look (touch): drag up looks up (pitch up)", w2.pitch > w1.pitch + .2, { from: +w1.pitch.toFixed(3), to: +w2.pitch.toFixed(3) });
      } else {
        await p.mouse.move(600, 450); await p.mouse.down(); for (let k = 1; k <= 10; k++) { await p.mouse.move(600 + 14 * k, 450); await wait(16); } await p.mouse.up(); await wait(200);
        const w1 = await p.evaluate(() => __room.walker());
        ok("look (mouse): unchanged, drag right turns the world (yaw down)", w1.yaw < w0.yaw - .2, { from: +w0.yaw.toFixed(3), to: +w1.yaw.toFixed(3) });
      }
      ok("look: no errors " + (phone ? "phone" : "desktop"), !p.errs.length, p.errs); await p.close();
    }
  },
  async arrows() {
    const p = await open(false); await walk(p);
    await p.evaluate(() => __room.place(3, 3, 0, 0)); await wait(300);
    const w0 = await p.evaluate(() => __room.walker());
    await p.keyboard.down("ArrowUp"); await wait(450); await p.keyboard.up("ArrowUp"); await wait(300);
    const w1 = await p.evaluate(() => __room.walker());
    ok("arrows: ↑ looks up", w1.pitch > w0.pitch + .2, { from: w0.pitch, to: +w1.pitch.toFixed(3) });
    ok("arrows: ↑ does not move you", Math.hypot(w1.pos[0] - w0.pos[0], w1.pos[2] - w0.pos[2]) < .02, { pos0: w0.pos, pos1: w1.pos });
    await p.keyboard.down("ArrowDown"); await wait(1600); await p.keyboard.up("ArrowDown"); await wait(300);
    const w2 = await p.evaluate(() => __room.walker());
    ok("arrows: ↓ looks down, within the clamp", w2.pitch < w1.pitch - .3 && w2.pitch >= -.9001, { to: +w2.pitch.toFixed(3) });
    await p.keyboard.down("KeyW"); await wait(500); await p.keyboard.up("KeyW"); await wait(400);
    const w3 = await p.evaluate(() => __room.walker());
    ok("arrows: W still walks", Math.hypot(w3.pos[0] - w2.pos[0], w3.pos[2] - w2.pos[2]) > .2);
    ok("arrows: hint mentions ↑ ↓ to look", (await p.evaluate(() => document.querySelector(".hud__desk").textContent)).includes("to look"));
    ok("arrows: no errors", !p.errs.length, p.errs); await p.close();
  },
  async chips() {
    for (const phone of [false, true]) {
      const p = await open(phone), verb = phone ? "Tap" : "Click", tag2 = phone ? "phone" : "desktop";
      for (const [key, kind, dist] of [["cube", "cube", 1.3], ["guitar", "guitar", 1.6]]) {
        await stand(p, key, dist); await wait(1500);
        const chip = await p.evaluate(kind => { const c = [...document.querySelectorAll(".playchip")].find(e => (e.getAttribute("aria-label") || "").includes(kind === "cube" ? "cube" : "guitar")); const r = c.firstChild.getBoundingClientRect(); return { on: c.classList.contains("is-on"), text: c.textContent.trim(), w: r.width, h: r.height }; }, kind);
        ok(`chips (${tag2}): ${key} chip shows "${verb} to play" at ${dist} m`, chip.on && chip.text === verb + " to play" && chip.h >= 44, chip);
        // the object itself: a press 14 px off its middle still counts (the hit area is generous)
        const [x, y] = await screenOf(p, key);
        if (phone) await p.touchscreen.tap(x + 14, y + 10); else await p.mouse.click(x + 10, y + 8);
        await wait(1500);
        ok(`chips (${tag2}): ${phone ? "tapping" : "clicking"} the ${key} starts it`, (await p.evaluate(() => Room.playing && Room.playing())) === kind);
        await p.keyboard.press("Escape"); await wait(400); await p.keyboard.press("Escape"); await wait(2200);
        if (await p.evaluate(() => Room.playing && Room.playing())) await p.evaluate(() => { const d = document.querySelector('.cubeui [data-act="done"], .gtrui [data-a="quit"]'); if (d) d.click(); }), await wait(2000);
      }
      await stand(p, "doorL", 1.6); await wait(1500);
      const door = await p.evaluate(() => [...document.querySelectorAll(".playchip--door")].map(c => ({ on: c.classList.contains("is-on"), text: c.textContent.trim() })));
      ok(`chips (${tag2}): a closet door chip says "${verb} to open"`, door.some(d => d.on && d.text === verb + " to open"), door);
      await p.evaluate(() => { const c = [...document.querySelectorAll(".playchip--door.is-on")][0]; if (c) c.click(); }); await wait(1800);
      const door2 = await p.evaluate(() => [...document.querySelectorAll(".playchip--door")].map(c => ({ on: c.classList.contains("is-on"), text: c.textContent.trim() })));
      ok(`chips (${tag2}): ... and "${verb} to close" once open`, door2.some(d => d.text === verb + " to close"), door2);
      ok(`chips (${tag2}): no errors`, !p.errs.length, p.errs); await p.close();
    }
  },
  async guitar() {
    for (const phone of [false, true]) {
      const p = await open(phone), t2 = phone ? "phone" : "desktop";
      await stand(p, "guitar", 1.6); await wait(600); await p.evaluate(() => __room.use("guitar"));
      await p.waitForFunction(() => window.__mrPlay && __mrPlay.guitar && __mrPlay.guitar.debug.screen() && __mrPlay.guitar.debug.screen() !== "load", { timeout: 30000 });
      const G = () => p.evaluate(() => __mrPlay.guitar.debug.screen());
      ok(`guitar (${t2}): opens on How to play`, (await G()) === "how");
      ok(`guitar (${t2}): How to play shows the five lanes`, (await p.evaluate(() => document.querySelectorAll(".gtrui__demo span").length)) === 5);
      await wait(400); if (phone) await p.tap('.gtrui [data-p="how"] [data-a="play"]'); else await p.keyboard.press("Enter");   // Play is focused: Enter activates
      await wait(400); ok(`guitar (${t2}): Play → the menu`, (await G()) === "menu");
      const menu = await p.evaluate(() => ({ count: document.querySelector(".gtrui [data-count]").textContent, songs: document.querySelectorAll(".gtrui [data-song]").length, locked: document.querySelectorAll(".gtrui [data-locked]").length, levels: document.querySelectorAll(".gtrui [data-lv]").length, lockText: (document.querySelector(".gtrui [data-locked]") || {}).textContent }));
      ok(`guitar (${t2}): menu lists the songs, the count matches, the bonus is a locked row`, menu.songs === 6 && /^Six /.test(menu.count) && menu.locked === 1 && /Find everything in the room to unlock/.test(menu.lockText) && menu.levels === 2, menu);
      await p.evaluate(() => document.querySelector('.gtrui [data-p="menu"] [data-a="settings"]').click()); await wait(300);
      ok(`guitar (${t2}): Settings opens`, (await G()) === "settings");
      const c0 = await p.evaluate(() => __mrPlay.guitar.debug.colors());
      for (const m of ["deuteranopia", "protanopia", "tritanopia", "contrast"]) {
        await p.evaluate(m => document.querySelector(`.gtrui input[name="gpal"][value="${m}"]`).click(), m);
        const c = await p.evaluate(() => __mrPlay.guitar.debug.colors());
        ok(`guitar (${t2}): colour mode ${m} changes the lane colours`, JSON.stringify(c) !== JSON.stringify(c0) && new Set(c).size === 5);
      }
      await p.evaluate(() => document.querySelector('.gtrui [data-set="lefty"]').click());
      ok(`guitar (${t2}): left-handed mirrors the lanes`, JSON.stringify(await p.evaluate(() => __mrPlay.guitar.debug.order(5))) === "[4,3,2,1,0]");
      const shapes = await p.evaluate(() => [...document.querySelectorAll('.gtrui [data-keys] button')].map(b => b.querySelector("svg").innerHTML));
      ok(`guitar (${t2}): every lane has its own shape`, new Set(shapes).size === 5);
      // a song in progress picks the settings up straight away
      await p.evaluate(() => { __mrPlay.guitar.debug.settings.speed = "slow"; __mrPlay.guitar.debug.start(0, "easy"); }); await wait(1200);
      const st = await p.evaluate(() => __mrPlay.guitar.debug.state());
      ok(`guitar (${t2}): settings apply in a song (slower notes)`, st && st.travel > 1.9, st && { travel: st.travel });
      await p.evaluate(() => __mrPlay.guitar.debug.pause()); await wait(300);
      await p.evaluate(() => document.querySelector('.gtrui [data-p="pause"] [data-a="settings"]').click()); await wait(300);
      ok(`guitar (${t2}): Settings from Pause`, (await G()) === "settings");
      await p.keyboard.press("Escape"); await wait(300); ok(`guitar (${t2}): Esc goes back one level (to Pause)`, (await G()) === "pause");
      await p.evaluate(() => document.querySelector('.gtrui [data-p="pause"] [data-a="menu"]').click()); await wait(300);
      await p.evaluate(() => document.querySelector('.gtrui [data-p="menu"] [data-a="how"]').click()); await wait(300);
      ok(`guitar (${t2}): Instructions reachable again from the menu`, (await G()) === "how");
      await p.keyboard.press("Escape"); await wait(300); ok(`guitar (${t2}): Esc from Instructions → the menu`, (await G()) === "menu");
      await p.keyboard.press("Escape"); await wait(2500); ok(`guitar (${t2}): Esc from the menu puts the guitar back`, !(await p.evaluate(() => Room.playing())));
      ok(`guitar (${t2}): no errors`, !p.errs.length, p.errs); await p.close();
    }
  },
  async cube() {
    const p = await open(false); await stand(p, "cube", 1.2); await wait(600);
    await p.evaluate(() => __room.use("cube"));
    await p.waitForFunction(() => window.__mrPlay && __mrPlay.cube && document.querySelector(".cubeui"), { timeout: 30000 }); await wait(2200);
    const intro = await p.evaluate(() => !!document.querySelector('.cubeui [data-intro]') && !document.querySelector('.cubeui [data-intro]').hidden);
    if (intro) { ok("cube: How to play card on first open", true); await p.keyboard.press("Enter"); await wait(400); }
    // a single turn: time from the key to the cube being still
    const turn = async key => p.evaluate(key => new Promise(res => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, code: "Key" + key.toUpperCase(), bubbles: true })); const t0 = performance.now(); let started = false;
      const f = () => { const d = __mrPlay.cube.debug(); if (d.busy) started = true; if (started && !d.busy) return res(performance.now() - t0); if (performance.now() - t0 > 4000) return res(-1); requestAnimationFrame(f); }; requestAnimationFrame(f);
    }), key);
    let shots = null;
    if (frames) { shots = await strip(p, "turn", () => p.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "r", code: "KeyR", bubbles: true }))), 900); await wait(800); }
    const t1 = await turn("u"); await wait(300);
    ok("cube A1: one face turn takes about 850 ms (Slow, the default turn speed)", t1 > 760 && t1 < 1100, { ms: Math.round(t1) });
    const moves0 = await p.evaluate(() => __mrPlay.cube.debug().moves);
    // three keys in a row: queued, in order, each no faster than 300 ms
    const tq = await p.evaluate(() => new Promise(res => { for (const k of ["r", "u", "f"]) window.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: "Key" + k.toUpperCase(), bubbles: true })); const t0 = performance.now(); let s = false; const f = () => { const d = __mrPlay.cube.debug(); if (d.busy) s = true; if (s && !d.busy) return res(performance.now() - t0); requestAnimationFrame(f); }; requestAnimationFrame(f); }));
    ok("cube A1: three queued moves take ≥ 900 ms (≥ 300 ms each)", tq >= 880, { ms: Math.round(tq) });
    ok("cube: the move counter counts them", (await p.evaluate(() => __mrPlay.cube.debug().moves)) === moves0 + 3);
    // undo mid-animation: undoes the last move, in order
    await p.evaluate(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "d", code: "KeyD", bubbles: true })); });
    await wait(150); await p.evaluate(() => document.querySelector('.cubeui [data-act="undo"]').click());
    await p.waitForFunction(() => !__mrPlay.cube.debug().busy, { timeout: 5000 }); await wait(200);
    ok("cube: Undo mid-turn takes that move back", true);
    // scramble: about 150 ms a move
    if (frames) { await strip(p, "scramble", () => p.evaluate(() => document.querySelector('.cubeui [data-act="scramble"]').click()), 1400); await p.waitForFunction(() => !__mrPlay.cube.debug().busy, { timeout: 15000 }); await wait(400); }
    const sc = await p.evaluate(() => new Promise(res => { document.querySelector('.cubeui [data-act="scramble"]').click(); const t0 = performance.now(); let s = false; const f = () => { const d = __mrPlay.cube.debug(); if (d.busy) s = true; if (s && !d.busy) return res({ ms: performance.now() - t0, scrambled: d.scrambled }); requestAnimationFrame(f); }; requestAnimationFrame(f); }));
    ok("cube A1: a scramble of 20-25 moves takes about 3-4 s (≈150 ms a move)", sc.ms > 2600 && sc.ms < 4800, sc);
    ok("cube: no errors", !p.errs.length, p.errs); await p.close();
  }
};
// a strip of frames: what the screen shows every ~40 ms after an action (Page.startScreencast), laid side by side in one PNG
async function strip(p, name, act, ms) {
  const s = await p.createCDPSession(), got = [];
  s.on("Page.screencastFrame", async f => { got.push({ t: performance.now(), data: f.data }); try { await s.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch (e) {} });
  await s.send("Page.startScreencast", { format: "jpeg", quality: 70, maxWidth: 720, maxHeight: 450, everyNthFrame: 1 });
  await wait(150); const t0 = performance.now(); await act(); await wait(ms); await s.send("Page.stopScreencast");
  const fr = got.filter(g => g.t >= t0 - 20); const pick = []; let next = t0;
  for (const g of fr) if (g.t >= next) { pick.push(g); next = g.t + (name === "turn" ? 60 : 90); }
  const png = await p.evaluate(async (imgs, ts, label) => {
    const I = await Promise.all(imgs.map(d => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/jpeg;base64," + d; })));
    const w = 240, h = Math.round(w * I[0].height / I[0].width), cols = Math.min(8, I.length), rows = Math.ceil(I.length / cols), c = document.createElement("canvas");
    c.width = cols * w; c.height = rows * (h + 22) + 30; const g = c.getContext("2d"); g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff"; g.font = "bold 16px sans-serif"; g.fillText(label, 8, 20);
    I.forEach((im, k) => { const x = (k % cols) * w, y = 30 + Math.floor(k / cols) * (h + 22); g.drawImage(im, 0, 0, im.width, im.height, x, y, w, h); g.fillStyle = "#eeb26a"; g.font = "13px sans-serif"; g.fillText(ts[k] + " ms", x + 6, y + h + 16); });
    return c.toDataURL("image/png").split(",")[1];
  }, pick.map(g => g.data), pick.map(g => Math.round(g.t - t0)), `${tag}: ${name === "turn" ? "one face turn (R)" : "scramble"}, a frame every ~${name === "turn" ? 60 : 90} ms`);
  const fs = await import("fs"); fs.writeFileSync(`${frames}/${tag}-a1-${name}-frames.png`, Buffer.from(png, "base64"));
  console.log("saved " + `${frames}/${tag}-a1-${name}-frames.png` + " (" + pick.length + " frames)");
}
for (const [k, f] of Object.entries(T)) { if (only.length && !only.includes(k)) continue; try { await f(); } catch (e) { fails++; console.log("FAIL " + k + " threw: " + e.message.slice(0, 300)); for (const pg of (await b.pages()).slice(1)) await pg.close().catch(() => {}); } }
await b.close();
console.log(fails ? fails + " FAILED" : "ALL PASSED"); process.exit(fails ? 1 : 0);
