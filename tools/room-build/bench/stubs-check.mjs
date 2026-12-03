// The old page addresses (about.html, blog.html, ...) on a GitHub-Pages-like server: each has a real title, sends you to
// its section of the one page, and you land there both while the room is still loading and once it has loaded;
// resume.html opens the résumé dialog.   node bench/stubs-check.mjs <site root url> [--phone]
import puppeteer from "puppeteer-core";
const args = process.argv.slice(2), base = args[0], phone = args.includes("--phone");
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", wait = ms => new Promise(r => setTimeout(r, ms));
const STUBS = { about: ["About", "about"], blog: ["Blog", "top"], contact: ["Contact", "contact"], experience: ["Experience", "work"], projects: ["Projects", "projects"], resume: ["Résumé", "resume"], skills: ["Skills", "skills"] };
const b = await puppeteer.launch({ executablePath: EDGE, headless: false, defaultViewport: null, args: ["--window-size=1460,1000", "--ignore-gpu-blocklist"] });
const R = [], ok = (name, pass, info = "") => { R.push(pass); console.log((pass ? "PASS " : "FAIL ") + name + (info !== "" ? "  " + JSON.stringify(info) : "")); };
for (const [f, [title, id]] of Object.entries(STUBS)) {
  // the stub itself: title and canonical (fetched as a document, scripts off so it does not move on)
  const html = await (await fetch(base + f + '.html')).text(), m = re => (re.exec(html) || [])[1];
  const meta = { title: m(/<title>([^<]*)<\/title>/), canon: m(/rel="canonical" href="([^"]*)"/), refresh: m(/http-equiv="refresh" content="([^"]*)"/), replace: m(/location\.replace\('([^']*)'\)/), bg: m(/<body style="([^"]*)"/) };
  ok(`${f}.html: title "${title} — Mayne Murray", canonical is the site root, tan fallback`, meta.title === `${title} — Mayne Murray` && meta.canon === "https://mmur2x.github.io/PersonalWebsite/" && /#0e0c0a/i.test(meta.bg) && meta.refresh === "0; url=index.html#" + id && meta.replace === "index.html#" + id, meta);
  const p = (await b.pages())[0] || await b.newPage();
  if (phone) await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  else await p.setViewport({ width: 1440, height: 900 });
  const errs = []; const onErr = e => errs.push(e.message); p.on("pageerror", onErr);
  await p.goto(base + f + ".html", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(id => location.pathname.endsWith("/index.html") && location.hash === "#" + id && document.readyState === "complete", { timeout: 60000 }, id);
  await wait(300);
  const where = () => p.evaluate(id => {
    if (id === "resume") return { open: document.getElementById("resume").open };
    const el = document.getElementById(id), top = el.getBoundingClientRect().top;
    return { top: Math.round(top), y: Math.round(scrollY), loading: document.documentElement.classList.contains("room-loading"), ready: !!(window.Room && Room.ready && Room.ready()) };
  }, id);
  const early = await where();
  await p.waitForFunction(() => window.Room && Room.ready && Room.ready(), { timeout: 240000 }).catch(() => {});
  await wait(1500);
  const late = await where();
  const good = w => id === "resume" ? w.open : id === "top" ? w.y < 10 : Math.abs(w.top) < 140;
  ok(`${f}.html → index.html#${id}: lands there while the room loads and after`, good(early) && good(late) && !errs.length, { early, late, errs });
  p.off("pageerror", onErr);
}
// no internal links point at the stubs any more
const p = (await b.pages())[0]; await p.goto(base, { waitUntil: "domcontentloaded" });
const stubLinks = await p.evaluate(() => [...document.querySelectorAll("a[href]")].map(a => a.getAttribute("href")).filter(h => /^(about|blog|contact|experience|projects|resume|skills)\.html/.test(h)));
ok("no links on the page point at the old pages", stubLinks.length === 0, stubLinks);
await b.close();
const fail = R.filter(x => !x).length; console.log(`\n${R.length - fail} of ${R.length} checks passed`); process.exit(fail ? 1 : 0);
