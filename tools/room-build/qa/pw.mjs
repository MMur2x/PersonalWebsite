// Loads Playwright for the QA scripts in this folder without adding it to the repo's dependencies:
// first a normal install (if someone adds it later), then the user-level copy in ~/.claude/skill-repos/web-tools.
// The browser is the installed Microsoft Edge (channel "msedge"), so no browser download is needed.
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

let pw;
try { pw = await import("playwright"); }
catch { pw = createRequire(path.join(process.env.PW_HOME || path.join(os.homedir(), ".claude/skill-repos/web-tools"), "x.js"))("playwright"); }
export const chromium = pw.chromium;
export const EDGE = { channel: "msedge" };
// Chrome DevTools' "Fast 4G" preset (9 Mbit/s down, 1.5 Mbit/s up, 60 ms x 2.75 latency, each with DevTools' 0.9 factor) and a mid-range phone
export const FAST_4G = { offline: false, latency: 60 * 2.75, downloadThroughput: 9e6 / 8 * .9, uploadThroughput: 1.5e6 / 8 * .9 };
export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" };
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
export const wait = ms => new Promise(r => setTimeout(r, ms));
// throttle a page's network and CPU (Playwright has no built-in for either: use the DevTools protocol)
export async function throttle(page, { net, cpu } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  if (net) await cdp.send("Network.emulateNetworkConditions", net);
  if (cpu) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  return cdp;
}
