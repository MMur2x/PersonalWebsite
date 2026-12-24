// Quick look at the record player while building it: walk up, open it, screenshot each screen.
//   node look/rec-look.mjs <url> <outDir> [--phone|--small|--land] [--calm]
import fs from "node:fs";
import { launch, device, catchErrors, openRoom, driver, wait } from "../lib/lib.mjs";
const args = process.argv.slice(2), url = args[0], out = args[1], phone = args.includes("--phone"), small = args.includes("--small"), land = args.includes("--land"), calmM = args.includes("--calm");
fs.mkdirSync(out, { recursive: true });
const b = await launch({ window: "1536,900", at00: true, gpu: true, autoplay: true, awake: true, defaultViewport: null, protocolTimeout: 600000 });
const p = (await b.pages())[0]; await p.bringToFront();
await device(p, phone ? "phone" : small ? "small" : land ? "land" : "desk", { ua: "android", reduce: calmM });
const errs = catchErrors(p);
await openRoom(p, url);
const { ev, click } = driver(p);
await ev(() => Room.explore(true)); await wait(1200);
await ev(() => __room.place(5.55, 1.25, .62, -.42)); await wait(1800);
await p.screenshot({ path: out + "/0-walk.png" });
const tag = phone ? "phone" : small ? "small" : land ? "land" : "desk";
console.log("uses", await ev(() => Object.keys(__room.uses).join()), "chips", await ev(() => [...document.querySelectorAll(".playchip.is-on")].map(c => c.getAttribute("aria-label") + "@" + c.style.transform).join(" | ")));
await ev(() => __room.use("records")); await wait(2500);
await p.screenshot({ path: out + "/1-how-" + tag + ".png" });
await click('.recui [data-a="go"]', { dom: true }); await wait(800);
await p.screenshot({ path: out + "/2-crate-" + tag + ".png" });
await click('.recui [data-rec="0"]', { dom: true }); await wait(3500);
await p.screenshot({ path: out + "/3-playing-" + tag + ".png" });
console.log("state", JSON.stringify(await ev(() => __mrPlay.records.debug.state())));
console.log("errors", errs.length, errs.slice(0, 8).join("\n"));
await b.close();
