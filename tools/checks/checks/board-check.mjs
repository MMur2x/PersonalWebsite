// The Projects pinboard in a real browser: one object with one dot until its drawer is open, then four cards you can pick.
//   node checks/board-check.mjs <url> [shotsDir] [--phone]
// Closed: one dot, no card targets, the found total is 19. Clicking the board itself opens the overview; the four cards are on
// (with a grey glow on hover) only while the drawer is open; a card opens its own project; the overview tags read projects
// "Viewed"; Tab reaches the cards from the drawer and Enter opens one; Esc hides them again and the board counts once.
// Walk mode too. No console errors.
import { launch, device, catchErrors, openRoom, checks, driver, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args[0], shots = args[1] && !args[1].startsWith("--") ? args[1] : null, phone = args.includes("--phone");
if (!url) { console.error("usage: node checks/board-check.mjs <url> [shotsDir] [--phone]"); process.exit(1); }
const b = await launch({ window: phone ? "430,900" : "1536,900", at00: true, gpu: true, awake: true, defaultViewport: null, protocolTimeout: 600000 });
const p = (await b.pages())[0]; await p.bringToFront();
if (phone) await device(p, "phone", { dpr: 3 }); else await device(p, "desk");
const errs = catchErrors(p, { failed: true });
await openRoom(p, url, { revealed: true, settle: 3000 });
const { ok, summary } = checks(), { tap, ev } = driver(p, { touch: phone });
const shot = async n => { if (shots) await p.screenshot({ path: shots + "/" + (phone ? "phone-" : "desk-") + n + ".png" }); };
const scr = (x, y, z) => ev((x, y, z) => { const c = __room.camera, v = c.position.clone().set(x, y, z).project(c); return [(v.x * .5 + .5) * innerWidth, (1 - (v.y * .5 + .5)) * innerHeight]; }, x, y, z);
const state = () => ev(() => ({
  dots: [...document.querySelectorAll(".spot.is-on")].map(s => s.dataset.spot),
  pinDots: document.querySelectorAll('.spot[data-spot^="pin"]').length,
  cardsOn: __room.cards().filter(c => c.on).length, cards: __room.cards(),
  drawer: !document.getElementById("drawer").hidden, title: document.getElementById("drawerTitle").textContent,
  kicker: document.getElementById("drawerKicker").textContent, found: document.getElementById("foundN").textContent + " of " + document.getElementById("foundT").textContent,
  seen: [...document.querySelectorAll(".pinlist__item")].map(x => !!x.querySelector(".pinlist__seen")), active: document.activeElement && (document.activeElement.className || document.activeElement.id)
}));
const settleCam = () => wait(1800);

ok("found counter: 0 of 19 (the board counts once, its cards are not spots)", (await state()).found === "0 of 19", (await state()).found);
ok("no per-pin dots on the page", (await state()).pinDots === 0);

/* ---- the tour, at the shelf stop: the board faces you */
await ev(() => Room.goTo(2)); await wait(2600);
const { until } = driver(p); await until(() => [...document.querySelectorAll(".spot.is-on")].some(x => x.dataset.spot === "projects"), 8000);
let s = await state();
ok("closed: the board shows one dot (Projects), no card targets", s.dots.includes("projects") && s.cardsOn === 0, { dots: s.dots, cardsOn: s.cardsOn });
await shot("1-closed");
// hover the board itself: grey glow like the toys
// the board's top left (its middle is under the shelf stop's note card; its dot can sit at the very corner, so aim just inside). The view turns a little towards the pointer, so aim,
// move, let the view settle and aim again until the pointer stays on the same spot of the board
let bc = await scr(.03, 1.72, 1.34);
if (!phone) for (let i = 0; i < 4; i++) { await p.mouse.move(bc[0], bc[1]); await wait(900); bc = await scr(.03, 1.72, 1.34); }
if (!phone) { await p.mouse.move(bc[0], bc[1]); await p.mouse.move(bc[0] + 1, bc[1] + 1); await wait(300); ok("pointing at the board glows it (grey, like the toys)", (await ev(() => __room.hover())) === "board", await ev(() => __room.hover())); }
// click the board itself (not its dot)
await tap(bc[0] + 1, bc[1] + 1); await settleCam();
s = await state();
ok("clicking the board opens the Projects overview", s.drawer && s.title === "Projects" && s.seen.length === 4, { title: s.title, list: s.seen.length });
ok("open: the four cards are selectable", s.cardsOn === 4, s.cards);
ok("open: the board's dot steps aside", !s.dots.includes("projects"), s.dots);
ok("each card's target is at least 44 x 44 px", s.cards.every(c => !c.on || (c.w >= 44 && c.h >= 44)), s.cards.map(c => [Math.round(c.w), Math.round(c.h)]));
ok("found: the board counts once", s.found === "1 of 19", s.found);
await shot("2-open-overview");
// hover a card: grey glow on it only
if (!phone) {
  const c0 = s.cards[0]; await p.mouse.move(c0.x, c0.y); await p.mouse.move(c0.x + 1, c0.y + 1); await wait(250);
  const g = await state(); ok("hovering a card glows that card only, pointer cursor", g.cards[0].glow && g.cards.filter(c => c.glow).length === 1 && (await ev(() => getComputedStyle(document.querySelector(".boardcard")).cursor)) === "pointer", g.cards.map(c => c.glow));
  await shot("3-card-hover");
}
// click card 2 (the blue Crypto card): its page
const c1 = (await state()).cards[1]; await tap(c1.x, c1.y); await wait(500);
s = await state();
ok("clicking a card jumps to its project (card 2 -> 2 of 4)", /2 of 4/.test(s.kicker) && /Crypto/.test(s.title), { kicker: s.kicker, title: s.title });
ok("cards stay selectable on a project page", s.cardsOn === 4);
await shot("4-card-page");
// back to the overview: Previous twice (2 -> 1 -> overview); 1 and 2 are tagged Viewed
for (let i = 0; i < 2; i++) { await ev(() => [...document.querySelectorAll("#drawerKeys button")].find(x => x.textContent === "Previous").click()); await wait(150); }
s = await state();
ok("the overview tags the projects you read: Viewed on 1 and 2 only", JSON.stringify(s.seen) === "[true,true,false,false]", s.seen);
await shot("5-overview-viewed");
// keyboard: from the drawer's last button, Tab reaches the first card; Enter opens it
await ev(() => { const k = [...document.querySelectorAll("#drawerKeys button, #drawerKeys a")]; (k[k.length - 1] || document.getElementById("drawerClose")).focus(); });
let reached = null;
for (let i = 0; i < 3 && !reached; i++) { await p.keyboard.press("Tab"); await wait(80); reached = await ev(() => document.activeElement && document.activeElement.classList.contains("boardcard") ? document.activeElement.dataset.card : null); }
ok("Tab goes from the drawer to the cards", reached !== null, { reached });
const glowKb = await ev(() => __room.cards().map(c => c.glow));
ok("a focused card glows", glowKb.filter(Boolean).length === 1, glowKb);
await shot("6-card-focus");
await p.keyboard.press("Enter"); await wait(400);
s = await state();
ok("Enter on a card opens its project", new RegExp((+reached + 1) + " of 4").test(s.kicker), { kicker: s.kicker, reached });
// Esc: drawer shut, cards hidden, the board back to one dot
await p.keyboard.press("Escape"); await wait(2600);
s = await state();
ok("Esc closes the drawer and the cards stop being targets", !s.drawer && s.cardsOn === 0 && !(await ev(() => __room.boardOpen())), { drawer: s.drawer, cardsOn: s.cardsOn });
ok("closed again: one dot on the board", s.dots.includes("projects"), s.dots);
ok("still 1 of 19 found", s.found === "1 of 19", s.found);
await shot("7-closed-again");

/* ---- walking up to the board */
await ev(() => Room.explore(true)); await wait(1200);
await ev(() => __room.place(1.25, 1.35, -Math.PI / 2 - .2, .05)); await wait(1600);
s = await state();
ok("walking: one dot on the board, no card targets", s.dots.includes("projects") && s.cardsOn === 0, { dots: s.dots, cardsOn: s.cardsOn });
await shot("8-walk-closed");
await ev(() => document.querySelector('.spot[data-spot="projects"]').click()); await settleCam();
s = await state();
ok("walking: the dot opens the overview and the cards come on", s.drawer && s.title === "Projects" && s.cardsOn === 4, { title: s.title, cardsOn: s.cardsOn });
await shot("9-walk-open");
const c3 = s.cards[3]; await tap(c3.x, c3.y); await wait(400);
s = await state();
ok("walking: a card opens its project (card 4 -> 4 of 4)", /4 of 4/.test(s.kicker), s.kicker);
await ev(() => document.getElementById("drawerClose").click()); await wait(1800);
s = await state();
ok("walking: closing hides the cards again", s.cardsOn === 0 && !s.drawer);
ok("no console errors", errs.length === 0, errs.slice(0, 5));
const f = summary(phone ? "phone" : "desktop");
await b.close(); process.exit(f ? 1 : 0);
