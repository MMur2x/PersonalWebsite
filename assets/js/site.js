/* Mayne Murray — interactions. Vanilla JS, no dependencies (found.js, built from tools/room-site/lib/core.js, loads first).
   The room's overlays, hotspots and drawer, the found counter and its reward, the sound button, 3D tilt, the turning
   project stage, the skill cloud, the leadership deck, the résumé sheet, privacy-friendly counting and small conveniences. */
(function () {
  'use strict';
  var root = document.documentElement;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ------------------------------------------------------------ counting visits: GoatCounter (no cookies, no personal data).
     OFF while GOATCOUNTER is blank. To switch it on, put your GoatCounter code here, e.g. 'maynemurray' for
     https://maynemurray.goatcounter.com. Never counts localhost, ?debug or visitors who ask not to be tracked (Do Not Track). */
  var GOATCOUNTER = '';
  var gcOn = !!GOATCOUNTER && !/^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname) && !/[?&]debug/.test(location.search) &&
    !(navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.msDoNotTrack === '1'), gcQueue = [];
  if (gcOn) {
    var gs = document.createElement('script'); gs.async = true; gs.src = 'https://gc.zgo.at/count.js';
    gs.setAttribute('data-goatcounter', 'https://' + GOATCOUNTER + '.goatcounter.com/count');
    gs.onload = function () { while (gcQueue.length) track.apply(null, gcQueue.shift()); };
    document.head.appendChild(gs);
  }
  function track(name, title) {   // an event: shows in GoatCounter as its own "page" (name), with a readable title
    if (!gcOn) return;
    if (!window.goatcounter || !window.goatcounter.count) { if (gcQueue.length < 40) gcQueue.push([name, title]); return; }
    try { window.goatcounter.count({ path: name, title: title || name, event: true }); } catch (e) {}
  }
  window.__track = track;
  document.addEventListener('click', function (e) {   // contact links and the résumé download
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return; var h = a.getAttribute('href');
    if (/^mailto:/.test(h)) track('click-email', 'Email link');
    else if (/linkedin\.com/.test(h)) track('click-linkedin', 'LinkedIn link');
    else if (/github\.com/.test(h)) track('click-github', 'GitHub link');
    else if (/\.pdf/.test(h) && a.hasAttribute('download')) track('resume-download', 'Résumé PDF downloaded');
    else if (/\.pdf/.test(h)) track('resume-tab', 'Résumé PDF opened in a tab');
  }, true);
  document.addEventListener('room:song', function (e) { track('guitar-song', 'Guitar song started: ' + ((e.detail && e.detail.title) || '')); });
  document.addEventListener('room:record', function (e) { if (e.detail && e.detail.started && e.detail.title) track('record-played', 'Record played: ' + e.detail.title); });
  document.addEventListener('room:pet', function (e) { var k = e.detail && e.detail.species; if (/^(cat|dog|chameleon|snake|hamster)$/.test(k || '')) track('pet-changed', 'Pet changed: ' + k); });   // the species only, never the name

  /* ------------------------------------------------------------ ready: the one signal every informational overlay waits on.
     The page is ready once the "Switching on the lights" bar has finished and the room's first view is on screen (room.js
     fires room:settled then), or at once when there is no 3D room to wait for: no WebGL, or held on the still picture
     (Save-Data or a very slow connection), where the still is the view. Pressing "Load the 3D room" on the still makes the
     page not ready again until that load has finished. Until then nothing informational shows: the intro copy, the dock and
     the walk buttons (they appear with is-revealed), the first-walk note and toasts. whenReady(f) runs f now or once ready.
     (This replaces a timer that revealed the page after at most ~27 s even while the room was still loading, which on a slow
     phone let the note appear over the unfinished room.) If the loading bar stops moving for 30 s the load has stalled, and
     the page is shown anyway rather than left blank. */
  var isReady = false, readyQ = [];
  function whenReady(f) { if (isReady) f(); else readyQ.push(f); }
  function setReady(on) {
    isReady = on; root.classList.toggle('is-ready', on);
    if (!on) { root.classList.remove('is-revealed'); return; }
    reveal(); var q = readyQ; readyQ = []; q.forEach(function (f) { f(); });
    document.dispatchEvent(new CustomEvent('site:ready'));
  }
  $$('.hi').forEach(function (el, i) { el.style.setProperty('--i', i); });   // the hero copy staggers in when the page is ready
  function reveal() { root.classList.add('is-revealed'); }
  document.addEventListener('room:settled', function () { setReady(true); });
  document.addEventListener('room:load', function () { setReady(false); watchLoad(); });   // "Load the 3D room" on the held still
  function watchLoad() {   // the stall guard: progress is the loading bar's aria-valuenow
    var bar = $('#loader'), last = -1, still = 0;
    (function tick() { setTimeout(function () {
      if (isReady) return; var v = bar ? bar.getAttribute('aria-valuenow') : null;
      if (v !== last) { last = v; still = 0; } else still += 5;
      if (still >= 30) setReady(true); else tick();
    }, 5000); })();
  }
  if (!window.Room || !root.classList.contains('room-loading')) setReady(true);   // already settled: no WebGL, or held on the still
  else watchLoad();

  /* ------------------------------------------------------------ toast: a short status line. Never before the page is ready
     (it would sit over the loading bar); the control it answers already shows its own state. */
  var toast = $('#toast'), toastT = null;
  function say(msg) { if (!toast || !isReady) return; toast.textContent = msg; toast.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(function () { toast.classList.remove('is-on'); }, 1900); }

  /* ------------------------------------------------------------ ONE TIMELINE: p is scroll progress through #film.
     Every .fx fades in at data-in and out at data-out; FADE is how long (in p) each fade takes. */
  var FADE = .024, film = $('#film'), after = $('#after'), chev = $('#chev');
  var fx = $$('.fx').map(function (el) { return { el: el, a: parseFloat(el.getAttribute('data-in')), b: parseFloat(el.getAttribute('data-out')), o: -1 }; });
  var STOPS = (window.Room && window.Room.stops) || [0, .25, .47, .69, .93];
  var stepBtns = $$('#steps button'), stopLinks = $$('.nav__links a[data-stop]'), curStop = -1, navStop = null, ticking = false, inAfter = false;
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function filmMax() { return Math.max(1, film.offsetHeight - window.innerHeight); }
  // glide: a short, even scroll to a point (the browser's own smooth scroll is slow over long distances). Any wheel, touch or key stops it.
  // Room v4: one stop takes ~450 ms and the longest jump 600 ms (was up to 900), on a smooth ease-in-out (no overshoot). Its timing
  // comes from the clock, not from counting frames, so a slow frame never stretches the move; room.js follows it closely.
  var glideRaf = null;
  function stopGlide() { if (glideRaf) { cancelAnimationFrame(glideRaf); glideRaf = null; root.style.scrollBehavior = ''; } }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function glide(top, moving) {   // moving: the page is already on its way (a swipe), so carry on and slow down instead of starting from rest
    stopGlide(); var from = window.pageYOffset, dist = top - from, fn = moving ? easeOut : ease;
    root.style.scrollBehavior = 'auto';   // let each step land exactly where it is put
    if (calm || Math.abs(dist) < 2) { window.scrollTo(0, top); root.style.scrollBehavior = ''; return; }
    var ms = moving ? 420 : Math.min(600, 400 + Math.abs(dist) / window.innerHeight * 30), t0 = performance.now();
    (function step(now) {
      var t = Math.min(1, (now - t0) / ms);
      window.scrollTo(0, from + dist * fn(t));
      glideRaf = t < 1 ? requestAnimationFrame(step) : null; if (!glideRaf) root.style.scrollBehavior = '';
    })(t0);
  }
  ['wheel', 'touchstart', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function (e) { if (e.key !== 'Escape') stopGlide(); }, { passive: true }); });   // Esc never scrolls (and closing a drawer with it glides back)
  function goStop(n) { if (window.Room && window.Room.exploring && window.Room.exploring()) window.Room.explore(false); closeDrawer(); glide(STOPS[n] * filmMax()); }
  // the page's layout is read in the scroll event (when it is still clean) and the update below only writes: reading it after
  // writing made the browser lay the page out again in the middle of every scrolled frame
  var sc = { y: 0, max: 1, filmH: 0, afterTop: 0, vh: 0 };
  function readScroll() { if (!film) return; sc.filmH = film.offsetHeight; sc.y = window.pageYOffset; sc.vh = window.innerHeight; sc.max = Math.max(1, sc.filmH - sc.vh); sc.afterTop = after.getBoundingClientRect().top; }
  function onScroll() {
    ticking = false; if (!film || !sc.filmH) return;
    var y = sc.y, p = clamp01(y / sc.max), i, f, o;
    root.classList.toggle('has-scrolled', y > 12);   // the "scroll down to walk in" note fades once you start
    for (i = 0; i < fx.length; i++) {
      f = fx[i]; o = clamp01((p - f.a) / FADE) * clamp01((f.b - p) / FADE); o = Math.round(o * 100) / 100;
      if (o !== f.o) { f.o = o; f.el.style.setProperty('--o', o); f.el.classList.toggle('is-live', o > .5); if (o > .5) f.el.removeAttribute('inert'); else f.el.setAttribute('inert', ''); }
    }
    var stop = 0, best = 9; for (i = 0; i < STOPS.length; i++) if (Math.abs(p - STOPS[i]) < best) { best = Math.abs(p - STOPS[i]); stop = i; }
    var dim = sc.afterTop < sc.vh * .62;
    if (dim !== inAfter) { inAfter = dim; document.body.classList.toggle('dim', dim); chev.classList.toggle('is-end', dim); chev.setAttribute('aria-label', dim ? 'Back to the doorway' : 'Go to the next part of the room'); if (dim) closeDrawer(); }
    if (focusStop >= 0 && stop !== focusStop && Date.now() - focusAt > 1600) closeDrawer(true);   // you walked away from what you were looking at
    if (stop !== curStop) {
      curStop = stop;
      stepBtns.forEach(function (b, n) { b.setAttribute('aria-current', n === stop ? 'true' : 'false'); });
    }
    var nav = dim ? -1 : stop;   // the menu's current link: written only when it changes (it was rewritten on every scroll frame, repainting the bar)
    if (nav !== navStop) { navStop = nav; stopLinks.forEach(function (a) { a.setAttribute('aria-current', +a.getAttribute('data-stop') === nav ? 'true' : 'false'); }); }
  }
  function queue() { readScroll(); if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  window.addEventListener('scroll', queue, { passive: true }); window.addEventListener('resize', queue);
  window.addEventListener('load', queue); window.addEventListener('pageshow', queue);   // the browser may restore a scroll position after this script has run
  // the chevron steps to the next stop, then into the details, then turns round and takes you back to the top
  if (chev) chev.addEventListener('click', function () {
    if (inAfter) { glide(0); return; }
    var p = clamp01(window.pageYOffset / filmMax()), n = -1;
    for (var i = 0; i < STOPS.length; i++) if (STOPS[i] > p + .03) { n = i; break; }
    if (n < 0) glide($('#work').getBoundingClientRect().top + window.pageYOffset - 70); else goStop(n);
  });
  // touch: a swipe in the tour goes on to the next stop that way (a small nudge settles back). The stop is picked the moment the
  // finger lifts and the page carries on to it, slowing down as it arrives, so it never runs past and comes back.
  var touching = false, touchEnd = 0, touchFrom = 0, snapT = null;
  function nearestStop(p) { var n = 0; for (var i = 1; i < STOPS.length; i++) if (Math.abs(p - STOPS[i]) < Math.abs(p - STOPS[n])) n = i; return n; }
  function snap(moving) {
    snapT = null; if (touching || (glideRaf && !moving) || inAfter || exploring || (drawer && !drawer.hidden) || root.classList.contains('no-webgl')) return;
    var max = filmMax(), p = window.pageYOffset / max, last = STOPS[STOPS.length - 1], d = p - STOPS[touchFrom];
    if (p > last + .015 || (touchFrom === STOPS.length - 1 && d > .008)) return;   // on the way past the last stop, to the details
    var n = nearestStop(p);
    if (Math.abs(d) > .008) {   // a real swipe: the next stop that way (or further, if the finger already went past it)
      n = touchFrom + (d > 0 ? 1 : -1);
      while (n > 0 && n < STOPS.length - 1 && (d > 0 ? p > STOPS[n] + .01 : p < STOPS[n] - .01)) n += d > 0 ? 1 : -1;
      n = Math.max(0, Math.min(STOPS.length - 1, n));
    }
    if (Math.abs(STOPS[n] * max - window.pageYOffset) > 2) glide(STOPS[n] * max, moving);
  }
  window.addEventListener('touchstart', function () { touching = true; clearTimeout(snapT); touchFrom = nearestStop(clamp01(window.pageYOffset / filmMax())); }, { passive: true });
  function touchUp() { touching = false; touchEnd = Date.now(); clearTimeout(snapT); snap(true); }
  window.addEventListener('touchend', touchUp, { passive: true }); window.addEventListener('touchcancel', touchUp, { passive: true });
  window.addEventListener('scroll', function () { if (!touching && !glideRaf && Date.now() - touchEnd < 3000) { clearTimeout(snapT); snapT = setTimeout(snap, 160); } }, { passive: true });   // if momentum won over the glide, settle once it ends
  document.addEventListener('click', function (e) {
    var g = e.target.closest && e.target.closest('[data-go], [data-stop]'); if (!g) return;
    if (root.classList.contains('no-webgl')) { if (g.hasAttribute('data-stop')) { e.preventDefault(); $('#work').scrollIntoView(); } return; }
    e.preventDefault(); e.stopPropagation(); goStop(+(g.getAttribute('data-go') || g.getAttribute('data-stop')));
  }, true);

  /* ------------------------------------------------------------ the light switch: desk lamp, floor lamp, LED strip and string lights */
  var lampBtn = $('#lampBtn');
  function toggleLamp() {
    if (!window.Room) return; var on = window.Room.lamp();
    lampBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); lampBtn.setAttribute('aria-label', on ? 'Lights: on. Switch them off' : 'Lights: off. Switch them on');
    say(on ? 'Lights on' : 'Lights off');
  }
  if (lampBtn) lampBtn.addEventListener('click', toggleLamp);

  /* ------------------------------------------------------------ the drawer: what each object in the room tells you.
     Text is lifted from the detail sections further down the page, so there is one place to edit it. */
  function from(sel) { var el = $(sel); return el ? el.innerHTML : ''; }
  function job(id) { return function () { return '<ul>' + from(id + ' .points') + '</ul><ul class="stack">' + from(id + ' .stack') + '</ul>'; }; }
  function proj(n) { return function () { var el = $('#pp-' + n); if (!el) return ''; var out = ''; $$('p, ul', el).forEach(function (x, i) { if (i < 4 && !x.closest('.pp__links')) out += x.outerHTML; }); return out; }; }
  function card(n) { return function () { var c = $$('.deck__card')[n]; if (!c) return ''; var out = ''; $$('p:not(.card__org), ul', c).forEach(function (x) { out += x.outerHTML; }); return out; }; }
  var K = {
    work: function (sel) { return { label: 'See all experience', href: sel }; },
    show: function (n) { return { label: 'See the project', href: '#projects', show: n }; }
  };
  var DETAIL = {
    monitor: { kicker: 'On the monitor · Jun – Aug 2026', title: 'Software Engineer Intern', org: 'Fidelity Investments · Merrimack, NH', body: job('#exp-fidelity'), keys: [K.work('#exp-fidelity')] },
    laptop: { kicker: 'On the laptop · Jun – Aug 2025', title: 'Information Technology Intern', org: 'RSM US LLP · Minneapolis, MN', body: job('#exp-rsm'), keys: [K.work('#exp-rsm')] },
    paper: { kicker: 'On the desk', title: 'The résumé', org: 'One page, kept current', body: '<p>Everything in this room, on one sheet of paper. Read it here or take the PDF with you.</p>', keys: [{ label: 'Read it', resume: true, ink: true }, { label: 'Download PDF', href: 'assets/docs/mayne-murray-resume.pdf', download: true }] },
    lamp: { kicker: 'Desk lamp', title: 'How I like to work', org: 'It really does switch off', body: '<p>My interests sit where backend development meets infrastructure: automation, systems integration, and building tools that make complicated systems easier to understand.</p><p>The lamp is wired up, by the way.</p>', keys: [{ label: 'Flip the switch', lamp: true, ink: true }] },
    calendar: { kicker: 'On the wall · Project', title: 'Homework Tracker Extension', org: 'Chrome extension · 2026', body: proj(0), keys: [K.show(0)] },
    qr: { kicker: 'On the wall · Project', title: 'QR Code Generator', org: 'Python · 2024', body: function () { return proj(3)() + '<p>The poster is a real code. Point a phone camera at it and it opens this site.</p>'; }, keys: [K.show(3)] },
    phone: { kicker: 'On the nightstand · Project', title: 'Cryptocurrency Investment App', org: 'Flutter · 2025', body: proj(1), keys: [K.show(1)] },
    books: { kicker: 'On the shelf', title: 'Languages and tools', org: 'What I reach for', body: '<p><b>Languages</b></p><ul class="stack"><li>C</li><li>C++</li><li>Python</li><li>JavaScript</li><li>TypeScript</li><li>SQL</li></ul><p><b>Frameworks and libraries</b></p><ul class="stack"><li>React</li><li>Grafana Scenes</li><li>Flutter</li><li>Pandas</li><li>Matplotlib</li></ul><p><b>Cloud and infrastructure</b></p><ul class="stack"><li>Kubernetes</li><li>Docker</li><li>AWS EKS</li><li>OpenTelemetry</li></ul>', keys: [{ label: 'Spin the skill cloud', href: '#skills' }] },
    diploma: { kicker: 'On the shelf · Education', title: 'B.S. Computer Science', org: 'University of Massachusetts Lowell · May 2027', body: '<p>Honors College. Coursework so far includes:</p><ul class="stack"><li>Software Engineering I</li><li>Operating Systems</li><li>Organization of Programming Languages</li></ul>', keys: [{ label: 'Education and experience', href: '#work' }] },
    cap: { kicker: 'On top of the shelf', title: 'Class of 2027', org: 'Honors College · RSM Excellence Academy Scholar', body: '<p>The cap is ready early. I graduate from UMass Lowell in May 2027 as part of the Honors College, and I’m an RSM Excellence Academy Scholar.</p>', keys: [{ label: 'About me', href: '#about' }] },
    frames: { kicker: 'On the wall', title: 'Five frames, five programs', org: 'Leadership and fellowships', body: '<p>NSBE, MLT Career Prep, Juniper Scholars, SEO Career and Grow with Google. Walk over to the wall and click each frame.</p>', keys: [{ label: 'Take a closer look', go: 3, ink: true }], skip: true },
    f0: { kicker: 'Frame 1 · Oct 2023 to present', title: 'National Society of Black Engineers', org: 'Executive Board Senator', body: card(0), keys: [{ label: 'Leadership in full', href: '#about' }] },
    f1: { kicker: 'Frame 2 · Aug 2025 to present', title: 'MLT Career Prep ’27 Fellow', org: 'Management Leadership for Tomorrow', body: card(1), keys: [{ label: 'Leadership in full', href: '#about' }] },
    f2: { kicker: 'Frame 3 · Sep 2024 to present', title: 'Juniper Scholars Fellow', org: 'Juniper Networks', body: card(2), keys: [{ label: 'Leadership in full', href: '#about' }] },
    f3: { kicker: 'Frame 4 · Jul 2024 to Jun 2025', title: 'SEO Career, Technology Track', org: 'Sponsors for Educational Opportunity', body: card(3), keys: [{ label: 'Leadership in full', href: '#about' }] },
    f4: { kicker: 'Frame 5 · Jul 2025', title: 'Grow with Google Scholar', org: 'Google · Coursera', body: card(4), keys: [{ label: 'Leadership in full', href: '#about' }] },
    portrait: { kicker: 'On the nightstand', title: 'Mayne Murray', org: 'Software Engineer · Framingham, MA', body: function () { return from('.about__me > p') ? '<p>' + from('.about__me > p') + '</p>' : ''; }, keys: [{ label: 'About me', href: '#about' }, { label: 'Say hello', href: '#contact', ink: true }] },
    window: { kicker: 'Out the window', title: 'Thanks for stopping by.', org: 'Framingham, Massachusetts', body: '<p>You’ve made it through the whole room, and I’m grateful you took the time. If something here sparked a question, an idea or just a hello, I’d be glad to hear from you.</p><p>For my latest updates, see LinkedIn.</p>', keys: [{ label: 'Email me', href: 'mailto:maynemurray@gmail.com', ink: true }, { label: 'LinkedIn', href: 'https://www.linkedin.com/in/mayne-murray/', ext: true }, { label: 'GitHub', href: 'https://github.com/MMur2x', ext: true }] },
    /* the pinboard: it opens on an overview (what the four have in common, and each one by name), then one project per page.
       Previous and Next go round overview, 1, 2, 3, 4; the count ("2 of 4") is of the projects, so the overview has none.
       The board is one object with one dot. While its drawer is open (and only then) its four pinned cards are buttons in the
       room (.boardcard, placed by room.js): each jumps straight to its project. The overview tags each project you have read
       "Viewed" (this visit only); the board itself is the one spot that counts towards "found". */
    projects: { kicker: 'On the pinboard', title: 'Projects', overview: true, pages: function () { return $$('.tab').length || 4; }, page: function (n) {
      var t = $$('.tab')[n], b = t && $('b', t), m = t && $('.mono', t);
      return { title: b ? b.textContent : 'Project ' + (n + 1), org: m ? m.textContent : '', body: proj(n)(), show: n };
    }, intro: '<p>These are my personal projects, and in each one I chose the whole stack myself. There’s one of each kind: a browser extension, a mobile app, this 3D site and a command-line tool.</p><p>Pick one to read about it, or go through them with Next.</p>' },
    bag: { kicker: 'Packed for campus · Spring 2025', title: 'Data Management Intern', org: 'University of Massachusetts Lowell · Lowell, MA', body: function () { return job('#exp-uml')() + '<p><b>Also on campus</b></p>' + card(5)(); }, keys: [K.work('#exp-uml')] }
  };
  var drawer = $('#drawer'), dKick = $('#drawerKicker'), dTitle = $('#drawerTitle'), dOrg = $('#drawerOrg'), dBody = $('#drawerBody'), dKeys = $('#drawerKeys'), lastSpot = null, hideT = null;
  // what you have looked at lives in memory only: every visit (reload, new tab, coming back later) starts at 0
  // the total is the number of spots on the page that count (the wall's far-off dot only points at the five frames), so a new
  // spot raises it by itself. Found.js holds the count.
  var spotKeys = $$('.spot').map(function (s) { return s.getAttribute('data-spot'); }).filter(function (k) { return DETAIL[k] && !DETAIL[k].skip; });
  var found = (window.MRFound || function (keys) {   // found.js missing: the same thing, simply
    var seen = {}, done = false; return { get total() { return keys.length; }, get count() { return Object.keys(seen).length; }, has: function (k) { return !!seen[k]; },
      missing: function () { return keys.filter(function (k) { return !seen[k]; }); }, reset: function () { seen = {}; done = false; },
      mark: function (k) { if (keys.indexOf(k) < 0 || seen[k]) return { newly: false, complete: false }; seen[k] = 1; var c = !done && Object.keys(seen).length === keys.length; if (c) done = true; return { newly: true, complete: c }; } };
  })(spotKeys), total = found.total;
  try { localStorage.removeItem('mr-found'); } catch (e) {}   // older versions saved it; clear what they left behind
  var foundN = $('#foundN'), foundT = $('#foundT'), foundArc = $('#foundArc'), foundBtn = $('#foundBtn');
  function paintFound(bump) {
    var n = found.count; if (foundN) foundN.textContent = n; if (foundT) foundT.textContent = total;
    if (foundArc) foundArc.style.strokeDashoffset = 100 - n / total * 100;
    var wall = ['f0', 'f1', 'f2', 'f3', 'f4'].every(function (k) { return found.has(k); });   // the wall's single far-off dot reads Viewed once all five frames are
    $$('.spot').forEach(function (s) { var k = s.getAttribute('data-spot'); s.classList.toggle('is-found', found.has(k) || (k === 'frames' && wall)); });
    if (bump && foundBtn) { foundBtn.classList.remove('is-bump'); void foundBtn.offsetWidth; foundBtn.classList.add('is-bump'); }
  }
  paintFound();
  // back/forward can restore this page from memory with the old progress still in it: start over then too
  window.addEventListener('pageshow', function (e) { if (e.persisted) { found.reset(); projSeen = {}; paintFound(); hideReward(true); } });
  if (foundBtn) foundBtn.addEventListener('click', function () {
    var n = found.count;
    if (n >= total) { showReward(); return; }
    var miss = found.missing()[0], el = $('.spot[data-spot="' + miss + '"] span');
    say((total - n) + ' left. Try the ' + (el ? el.textContent.toLowerCase() : 'next corner'));
  });

  /* ------------------------------------------------------------ the reward: everything found. A small card that slides in beside
     the room (never over it, never taking focus), read out by screen readers, closed with its button or Esc. */
  var reward = $('#reward'), rewardLive = $('#rewardLive'), rewardT = null;
  function showReward() {
    if (!reward) return; clearTimeout(rewardT);
    var count = $('#rewardCount'); if (count) count.textContent = total + ' of ' + total + ' found';
    var canPlay = !!(window.Room && window.Room.playBonus && !root.classList.contains('no-webgl') && window.Room.ready && window.Room.ready());
    $('#rewardPlay').hidden = !canPlay;
    $('#rewardBonus').textContent = canPlay ? 'You’ve unlocked a bonus song on the guitar (Jingle Bells) and a bonus record for the record player (The Entertainer).' : 'In the 3D room, this unlocks a bonus song on the guitar and a bonus record for the record player.';
    reward.hidden = false; void reward.offsetWidth; reward.classList.add('is-on');
    if (rewardLive) { rewardLive.textContent = ''; setTimeout(function () { rewardLive.textContent = 'You found everything in the room. Thanks for looking around.' + (canPlay ? ' A bonus song is unlocked on the guitar, and a bonus record on the record player.' : ''); }, 60); }
  }
  function hideReward(now) {
    if (!reward || reward.hidden) return; reward.classList.remove('is-on');
    clearTimeout(rewardT); rewardT = setTimeout(function () { reward.hidden = true; }, calm || now ? 0 : 400);
  }
  if (reward) {
    $('#rewardClose').addEventListener('click', function () { hideReward(); if (foundBtn) foundBtn.focus({ preventScroll: true }); });
    $('#rewardPlay').addEventListener('click', function () { hideReward(); closeDrawer(true); if (window.Room && window.Room.playBonus) window.Room.playBonus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !reward.hidden && (!drawer || drawer.hidden) && !inGame() && !document.querySelector('dialog[open]') && Date.now() - dialogShut > 300) hideReward(); });
  }
  function foundAll() {
    if (window.Room && window.Room.unlock) window.Room.unlock();
    track('found-everything', 'Found everything in the room');
    showReward();
  }
  /* Closing a drawer puts you back where you opened it. from (taken in the hotspot's click, before the page glides over to the
     object): { walk: true } when walking, { y: scroll offset } on the tour. The first drawer of a run keeps it, so going from one
     hotspot to the next and then closing still returns to where the first was opened. dismissDrawer() (the close button, Esc,
     a click outside the drawer) restores it; closing because you scrolled away, followed a link in the drawer or left walk mode
     does not. Walking: room.js keeps your place and heading while the camera is at the object (Room.blur puts you back). */
  var drawerFrom = null, drawerKey = null, projSeen = {};   // projSeen: the projects read on the pinboard this visit (memory only)
  function openDrawer(key, src, from) {
    var d = DETAIL[key]; if (!d || !drawer) return;
    drawerKey = key; if (window.Room && window.Room.board) window.Room.board(key === 'projects');   // the board's cards are targets only while its own drawer is open
    drawer.classList.toggle('is-board', key === 'projects');   // on a phone its sheet is shorter, so the board shows above it
    if (drawer.hidden || !drawerFrom) drawerFrom = from || null;
    clearTimeout(hideT); lastSpot = src || lastSpot || null;
    if (d.pages) fillPage(d, d.overview ? -1 : 0); else fill(d.kicker, d.title, d.org, typeof d.body === 'function' ? d.body() : d.body, d.keys);
    drawer.hidden = false; void drawer.offsetWidth; drawer.classList.add('is-open'); drawer.scrollTop = 0; root.classList.add('drawer-open');
    $('#drawerClose').focus({ preventScroll: true });
    if (!d.skip) { var r = found.mark(key); if (r.newly) { paintFound(true); if (r.complete) foundAll(); } }
    document.dispatchEvent(new CustomEvent('site:drawer', { detail: { open: true } }));
  }
  function fillPage(d, n) {   // the pinboard: n is a project (0-based), or -1 for the overview
    var len = d.pages(), first = d.overview ? -1 : 0, span = len - first, i = ((n - first) % span + span) % span + first;
    function go(k) { fillPage(d, k.page); var b = $$('button', dKeys).filter(function (x) { return x.textContent === k.label; })[0]; if (b) b.focus({ preventScroll: true }); drawer.scrollTop = 0; }
    var turn = [{ label: 'Previous', page: i - 1 }, { label: 'Next', page: i + 1, ink: true }];
    if (i < 0) {
      fill(d.kicker, d.title, len + ' projects', d.intro, turn, go);
      var list = document.createElement('ul'); list.className = 'pinlist';
      for (var j = 0; j < len; j++) (function (j) {
        var t = $$('.tab')[j], b = t && $('b', t), m = t && $('.mono', t), li = document.createElement('li'), btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'pinlist__item';
        btn.innerHTML = '<span class="pinlist__n" aria-hidden="true">' + (j + 1) + '</span><span class="pinlist__txt"><b></b><small></small></span>' + (projSeen[j] ? '<span class="pinlist__seen">Viewed</span>' : '');
        $('b', btn).textContent = b ? b.textContent : 'Project ' + (j + 1); $('small', btn).textContent = m ? m.textContent : '';
        if (projSeen[j]) btn.setAttribute('aria-label', (j + 1) + '. ' + btn.querySelector('b').textContent + ', ' + btn.querySelector('small').textContent + ', viewed');
        btn.addEventListener('click', function () { fillPage(d, j); var f = $('button', dKeys); if (f) f.focus({ preventScroll: true }); drawer.scrollTop = 0; });
        li.appendChild(btn); list.appendChild(li);
      })(j);
      dBody.appendChild(list);
      return;
    }
    var pg = d.page(i); if (d === DETAIL.projects) projSeen[i] = 1;
    fill(d.kicker + ' · ' + (i + 1) + ' of ' + len, pg.title, pg.org, pg.body, turn.concat([K.show(pg.show)]), go);
  }
  function fill(kicker, title, org, body, keys, onPage) {
    dKick.innerHTML = '<span class="eyebrow__dot"></span>' + kicker; dTitle.textContent = title; dOrg.textContent = org || '';
    dBody.innerHTML = body; $$('[id]', dBody).forEach(function (x) { x.removeAttribute('id'); }); $$('button, [data-tilt]', dBody).forEach(function (x) { if (x.tagName === 'BUTTON') x.remove(); });
    dKeys.innerHTML = '';
    keys.forEach(function (k) {
      var el = document.createElement(k.href ? 'a' : 'button'); el.className = 'key key--sm' + (k.ink ? ' key--ink' : ''); el.textContent = k.label;
      if (k.href) { el.href = k.href; if (k.ext) { el.target = '_blank'; el.rel = 'noopener'; } if (k.download) el.setAttribute('download', ''); } else el.type = 'button';
      el.addEventListener('click', function () {
        if (k.page !== undefined) { onPage(k); return; }
        if (k.lamp) { toggleLamp(); return; }
        if (k.resume) { openResume(); return; }
        if (k.go !== undefined) { goStop(k.go); return; }
        if (k.show !== undefined && window.__showGo) window.__showGo(k.show);
        if (k.href && k.href.charAt(0) === '#') closeDrawer(true);
      });
      dKeys.appendChild(el);
    });
  }
  function closeDrawer(quiet) {
    if (window.Room && window.Room.blur) window.Room.blur(); focusStop = -1;
    if (window.Room && window.Room.board) window.Room.board(false); drawerKey = null;
    if (!drawer || drawer.hidden) return; drawer.classList.remove('is-open'); root.classList.remove('drawer-open');
    hideT = setTimeout(function () { drawer.hidden = true; }, calm ? 0 : 420);
    if (!quiet && lastSpot && lastSpot.classList.contains('is-on')) lastSpot.focus({ preventScroll: true }); lastSpot = null;
    drawerFrom = null; document.dispatchEvent(new CustomEvent('site:drawer', { detail: { open: false } }));
  }
  function dismissDrawer() {   // the close button, Esc, a click outside: back to where the drawer was opened, focus on its hotspot
    if (!drawer || drawer.hidden) return;
    var from = drawerFrom, spot = lastSpot, back = from && !from.walk && !exploring && typeof from.y === 'number' && Math.abs(window.pageYOffset - from.y) > 2;
    closeDrawer(true);
    if (back) { focusStop = -1; glide(from.y); }
    if (spot && document.contains(spot)) setTimeout(function () { spot.focus({ preventScroll: true }); }, back && !calm ? 640 : 0);   // after the glide, when its dot is back on screen
  }
  // clicking an object walks you over to it, then tells you about it
  var focusStop = -1, focusAt = 0;
  $$('.spot').forEach(function (s) { s.addEventListener('click', function () {
    var key = s.getAttribute('data-spot'), from = exploring ? { walk: true } : { y: window.pageYOffset };
    if (window.Room && window.Room.focus && DETAIL[key] && !DETAIL[key].skip) {
      focusStop = exploring ? -1 : window.Room.home(key); focusAt = Date.now();
      if (!exploring && focusStop !== curStop) glide(STOPS[focusStop] * filmMax());
      window.Room.focus(key);
    }
    openDrawer(key, s, from);
  }); });
  // the pinboard's cards (only on screen while the Projects drawer is open): straight to that project's page
  $$('.boardcard').forEach(function (b) { b.addEventListener('click', function (e) {
    e.stopPropagation(); if (!drawer || drawer.hidden || drawerKey !== 'projects') return;
    fillPage(DETAIL.projects, +b.getAttribute('data-card')); drawer.scrollTop = 0;
    var f = $('button', dKeys); if (f) f.focus({ preventScroll: true });
  }); });
  if (drawer) {
    $('#drawerClose').addEventListener('click', dismissDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawer.hidden && !document.querySelector('dialog[open]')) dismissDrawer(); });
    // a click outside the drawer (on the room, not on a control, a panel or another hotspot) closes it like the close button.
    // A drag or a scroll is not a click: the press has to stay within 8 px and 600 ms. A click that opened a closet door or a
    // toy is that object's, not a close.
    var downAt = null, OUTSIDE_SKIP = 'a, button, input, select, textarea, label, summary, [role="button"], [tabindex], dialog, .drawer, .nav, .dock, .hud, .stick, .steps, .rail, .chev, .reward, .nowpill, .walktip, .toast, .after, .note, .tabs, .gtrui, .cubeui, .recui';
    document.addEventListener('pointerdown', function (e) { downAt = drawer.hidden ? null : { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
    document.addEventListener('click', function (e) {
      var d = downAt; downAt = null;
      if (drawer.hidden || !d || Date.now() - d.t > 600 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || inGame()) return;
      if (e.target.closest && e.target.closest(OUTSIDE_SKIP)) return;
      setTimeout(function () { if (!e.defaultPrevented && !inGame()) dismissDrawer(); }, 0);   // room.js marks a click that opened a door or a toy
    });
  }

  /* ------------------------------------------------------------ free walking: the Walk button, the heads-up bar, drag-to-look and the touch stick */
  var hud = $('#hud'), stick = $('#stick'), knob = $('#stickKnob'), pad = $('#lookpad'), exploring = false, exploreY = 0;
  var LOOK_MOUSE = .0042, LOOK_TOUCH = .0058;   // radians turned per pixel dragged
  function paintExplore(on) {
    exploring = on; root.classList.toggle('exploring', on); exploreY = window.pageYOffset;
    if (on) root.classList.add('walked');   // the walk buttons stop calling for attention once you have tried it
    if (hud) hud.hidden = !on; if (stick) stick.hidden = !on;
    $$('.dock__walk').forEach(function (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); var t = $('.walklabel', b); if (t) t.textContent = on ? 'Walking' : 'Walk around'; });
    if (!on) closeDrawer(true);
  }
  function setExplore(on) {
    if (!window.Room || !window.Room.explore || root.classList.contains('no-webgl')) return;
    if (on && inAfter) window.scrollTo({ top: STOPS[STOPS.length - 1] * filmMax(), behavior: 'auto' });
    if (on) closeDrawer(true); window.Room.explore(on);
  }
  document.addEventListener('room:explore', function (e) { paintExplore(!!e.detail.on); if (e.detail.on) track('walk-mode', 'Walk mode entered'); });
  document.addEventListener('room:load', function () { queue(); });   // a slow connection asked for the room after all

  /* ------------------------------------------------------------ the menu on narrow screens (980 px and below): one button opens
     the section links in a panel under the bar (a disclosure: aria-expanded, focus on the first link when it opens). Esc, the
     button again, a tap outside or moving focus out of the panel closes it; Esc and the button hand focus back to the button.
     Following a link closes it; Résumé leaves it open behind the résumé, so focus comes back to it when that closes. It closes
     too when walking starts, a drawer opens or a game starts (the button steps aside then, see site.css). */
  var navEl = $('#nav'), navBtn = $('#navMenu'), navPanel = $('#navLinks'), hereBtn = $('#navHere'), opener = null;
  function menuOpen() { return !!navEl && navEl.classList.contains('is-menu'); }
  function menuItems() { return $$('a, button', navPanel).filter(function (x) { return x.getClientRects().length; }); }
  // open: focus goes to the first link and stays in the panel (Tab and Shift+Tab go round it and the button that opened it);
  // the page behind does not scroll. Closed with Esc or that button: focus goes back to the button.
  function setMenu(open, back, from) {
    if (!navBtn || open === menuOpen()) return;
    if (open) opener = from || navBtn;
    navEl.classList.toggle('is-menu', open); root.classList.toggle('menu-open', open);
    [navBtn, hereBtn].forEach(function (b) { if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
    navBtn.setAttribute('aria-label', open ? 'Close the menu' : 'Menu: places in the room');
    if (open) { var first = menuItems()[0]; if (first) first.focus({ preventScroll: true }); }
    else if (back) (opener && opener.getClientRects().length ? opener : navBtn).focus({ preventScroll: true });
  }
  if (navBtn && navPanel) {
    navBtn.addEventListener('click', function () { setMenu(!menuOpen(), true, navBtn); });
    if (hereBtn) hereBtn.addEventListener('click', function () { setMenu(!menuOpen(), true, hereBtn); });
    document.addEventListener('keydown', function (e) {   // the focus trap
      if (e.key !== 'Tab' || !menuOpen() || document.querySelector('dialog[open]')) return;
      var ring = menuItems().concat([opener && opener.getClientRects().length ? opener : navBtn]), i = ring.indexOf(document.activeElement);
      e.preventDefault(); ring[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + ring.length) % ring.length].focus();
    }, true);
    // a project's or a card's sub-link: that project or card first, then the page goes to it (the smooth-anchor handler below)
    navPanel.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-proj], [data-card]'); if (!a) return;
      if (a.hasAttribute('data-proj') && window.__showGo) window.__showGo(+a.getAttribute('data-proj'));
      if (a.hasAttribute('data-card') && window.__deckGo) window.__deckGo(+a.getAttribute('data-card'));
    });
    // on the document, capturing: the section links' own handler (above) stops the click before it reaches the panel
    document.addEventListener('click', function (e) { var t = e.target.closest && e.target.closest('a, button'); if (t && menuOpen() && navPanel.contains(t) && !t.hasAttribute('data-resume')) setMenu(false); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menuOpen() && !document.querySelector('dialog[open]')) { e.stopImmediatePropagation(); setMenu(false, true); } }, true);
    document.addEventListener('pointerdown', function (e) { if (menuOpen() && !navEl.contains(e.target) && !(e.target.closest && e.target.closest('dialog'))) setMenu(false); }, true);
    ['room:explore', 'room:play', 'site:drawer'].forEach(function (t) { document.addEventListener(t, function (e) { if (e.detail && (e.detail.on || e.detail.open)) setMenu(false); }); });
    window.matchMedia('(max-width: 980px)').addEventListener('change', function (m) { if (!m.matches) setMenu(false); });
  }

  /* ------------------------------------------------------------ "you are here" (phones, on the detail pages): the section in the
     middle of the screen, and the role, project or card in it ("Projects · This Portfolio"), in a button in the nav that opens
     the menu; the menu marks that section's link as current. IntersectionObserver only (no scroll handler). */
  var hereTxt = $('#navHereTxt'), hereSec = null, hereJob = null, hereLead = false, hereIn = false;
  var SECS = { work: 'Experience', projects: 'Projects', skills: 'Skills', about: 'About & leadership', contact: 'Contact' };
  var JOBS = { 'exp-leap': 'LEAP Program', 'exp-fidelity': 'Fidelity', 'exp-rsm': 'RSM', 'exp-uml': 'UMass Lowell', 'exp-edu': 'Education' };
  function paintHere() {
    if (!hereBtn) return;
    var on = inAfter && !!hereSec, sub = '', t;
    if (hereSec === 'work' && hereJob) sub = JOBS[hereJob];
    if (hereSec === 'projects') { t = $('.tab[aria-selected="true"] b'); sub = t ? t.textContent : ''; }
    if (hereSec === 'about' && hereLead) { t = $('.lead__tab[aria-current="true"] .lead__name'); sub = t ? t.textContent : ''; }
    var label = (SECS[hereSec] || '') + (sub ? ' · ' + sub : '');
    if (hereTxt.textContent !== label) { hereTxt.textContent = label; hereBtn.setAttribute('aria-label', label + ': you are here. Open the menu'); }
    if (hereBtn.hidden === on) { hereBtn.hidden = !on; root.classList.toggle('has-here', on); }
    if (on !== hereIn || on) {   // the menu's current link on the detail pages (the tour sets its own when you are in the room)
      hereIn = on;
      if (!on) { $$('.nav__links a[href="#contact"]').forEach(function (a) { a.removeAttribute('aria-current'); }); return; }
      var cur = hereSec === 'work' ? 1 : hereSec === 'projects' ? 2 : hereSec === 'about' ? (hereLead ? 3 : 4) : 0;
      stopLinks.forEach(function (a) { a.setAttribute('aria-current', +a.getAttribute('data-stop') === cur ? 'true' : 'false'); });
      $$('.nav__links a[href="#contact"]').forEach(function (a) { if (hereSec === 'contact') a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    }
  }
  if (hereBtn && 'IntersectionObserver' in window) {
    var line = { rootMargin: '-42% 0px -52% 0px' };   // a band across the middle of the screen
    var secIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) hereSec = e.target.id; else if (hereSec === e.target.id) hereSec = null; }); paintHere(); }, line);
    Object.keys(SECS).forEach(function (id) { var s = document.getElementById(id); if (s) secIO.observe(s); });
    var jobIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) hereJob = e.target.id; }); paintHere(); }, line);
    $$('.job').forEach(function (j) { jobIO.observe(j); });
    var dwrap = $('.deck-wrap'); if (dwrap) new IntersectionObserver(function (es) { hereLead = es[0].isIntersecting; paintHere(); }, line).observe(dwrap);
    document.addEventListener('site:here', paintHere);   // the project or the card changed
    new MutationObserver(paintHere).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // in and out of the details (body.dim)
  }

  // wide screens: the list of roles beside the Experience cards marks the one in the middle of the screen
  var roleLinks = $$('.jobs__index a');
  if (roleLinks.length && 'IntersectionObserver' in window) {
    var roleIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) roleLinks.forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + e.target.id ? 'true' : 'false'); }); });
    }, { rootMargin: '-42% 0px -52% 0px' });
    $$('.job').forEach(function (j) { roleIO.observe(j); });
  }

  /* ------------------------------------------------------------ the speaker: one switch for every sound (room.js keeps the master
     volume). Off until you press it or start a guitar song; this visit only. */
  var soundBtn = $('#soundBtn');
  function paintSound(on) { if (!soundBtn) return; soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); soundBtn.title = on ? 'Sound is on' : 'Sound is off'; }
  if (soundBtn) soundBtn.addEventListener('click', function () { if (!window.Room || !window.Room.sound) return; var on = window.Room.sound(!window.Room.sound()); paintSound(on); say(on ? 'Sound on' : 'Sound off'); });
  document.addEventListener('room:sound', function (e) { paintSound(!!e.detail.on); });
  $$('[data-explore]').forEach(function (b) { b.addEventListener('click', function () { setExplore(!exploring); }); });
  /* ------------------------------------------------------------ the invitation to walk, on the landing page: the second sticky note,
     its drawn arrow, and the paper tag that stands in for both where there is no room. The styles are in site.css. */
  (function () {
    var btn = $('.dock__walk'), note = $('#walkInvite'), tag = $('#walkTag'), svg = $('#invitePath'), man = btn && $('.walkman', btn), T = 0;
    if (!btn) return;
    [note, tag].forEach(function (b) { if (b) b.addEventListener('click', function () { setExplore(true); var s = $('.dock__walk'); if (s && s.offsetParent) s.focus({ preventScroll: true }); }); });
    // pointing at the key, or focus on it: the figure steps along faster (same animation, so it never jumps)
    function pace(k) { if (man && man.getAnimations) man.getAnimations({ subtree: true }).forEach(function (a) { if (a.updatePlaybackRate) a.updatePlaybackRate(k); }); }
    ['pointerenter', 'focus'].forEach(function (e) { btn.addEventListener(e, function () { pace(1.8); }); });
    ['pointerleave', 'blur'].forEach(function (e) { btn.addEventListener(e, function () { pace(1); }); });
    // one quick ring as the walk begins. It is drawn on the page, not in the key: on a phone the key is put away at once
    document.addEventListener('room:explore', function (e) {
      if (!e.detail.on || calm || !seat || inAfter) return;
      var b = document.createElement('span'); b.className = 'walkburst'; b.style.cssText = 'left:' + seat.left + 'px;top:' + seat.top + 'px;width:' + seat.width + 'px;height:' + seat.height + 'px';
      b.addEventListener('animationend', function () { b.remove(); }); document.body.appendChild(b); setTimeout(function () { b.remove(); }, 900);
    });
    var seat = null;
    btn.addEventListener('click', function () { seat = btn.getBoundingClientRect(); }, true);
    if (!note || !svg) return;
    [note, tag].forEach(function (b) { if (b) b.addEventListener('click', function () { seat = btn.getBoundingClientRect(); }, true); });
    // an element's box as laid out (offsets), so its tilt and its drop do not count
    function slide(el) { var m = getComputedStyle(el).transform; return m && m !== 'none' ? new DOMMatrix(m).m42 : 0; }   // how far it still has to slide
    function box(el) { var r = el.parentNode.getBoundingClientRect(), x = r.left + el.offsetLeft, y = r.top + el.offsetTop - slide(el.parentNode); return { l: x, t: y, r: x + el.offsetWidth, b: y + el.offsetHeight }; }   // both notes' offsetParent is .hero__note, which is still sliding in at first
    function place() {
      if (root.classList.contains('has-scrolled') || root.classList.contains('exploring')) { late = true; return; }
      late = false; root.classList.add('walk-measure');   // lays the note out to be measured, unseen, without taking the tag away: taking it away would start its drop again
      var n = box(note), d = btn.getBoundingClientRect(), first = box(note.previousElementSibling), W = window.innerWidth, bad = [].some.call(document.querySelectorAll('#chev, #steps, #dock, .layer--hero h1, .layer--hero .lede'), function (e) { var q = e.getBoundingClientRect(), dy = slide(e); return q.width && q.left < n.r + 8 && q.right > n.l - 8 && q.top - dy < n.b + 6 && q.bottom - dy > n.t - 10; });
      root.classList.remove('walk-measure'); var tagged = n.r > W - 14 || n.l < first.r + 4 || bad || d.top - n.b < 16; root.classList.toggle('walk-tagged', tagged);
      if (tagged) {
        svg.classList.remove('is-on');
        // the tag hangs over the key by the string at its right end, and stops short of the round arrow button
        var c = $('#chev').getBoundingClientRect(), t = tag.offsetWidth, x = d.left + d.width * .72 - t + 12, dock = tag.parentNode.getBoundingClientRect(); if (c.width && c.top < d.top) x = Math.min(x, c.left - 10 - t);
        tag.style.setProperty('--tx', (Math.max(8, x) - dock.left).toFixed(0) + 'px'); return;
      }
      // the arrow: from under the note, a lazy curve down and to the left, ending just above the key's right half
      var o = note.parentNode.getBoundingClientRect(), x0 = n.l + Math.min(118, (n.r - n.l) * .46) - o.left, y0 = n.b + 5 - o.top, x1 = d.right - 26 - o.left, y1 = d.top - 9 - o.top, h = y1 - y0;
      if (x0 - x1 < 30) x0 = x1 + 30; var w = x0 - x1, f = function (v) { return v.toFixed(1); };
      $('.invitepath__line', svg).setAttribute('d', 'M' + f(x0) + ' ' + f(y0) + 'C' + f(x0 + 5) + ' ' + f(y0 + h * .62) + ' ' + f(x1 + w * .52) + ' ' + f(y0 + h * .34) + ' ' + f(x1 + w * .3) + ' ' + f(y0 + h * .4) + 'S' + f(x1 + 1) + ' ' + f(y0 + h * .55) + ' ' + f(x1) + ' ' + f(y1));
      $('.invitepath__head', svg).setAttribute('d', 'M' + f(x1 - 6.5) + ' ' + f(y1 - 8.5) + 'L' + f(x1) + ' ' + f(y1) + 'L' + f(x1 + 8) + ' ' + f(y1 - 7));
    }
    var late = false;   // the page changed size while you were further down or walking: look again when you are back
    function again() { (calm || root.classList.contains('invite-in') ? arrow : place)(); }
    window.addEventListener('resize', function () { clearTimeout(T); T = setTimeout(again, 150); });
    window.addEventListener('scroll', function () { if (late && !root.classList.contains('has-scrolled')) again(); }, { passive: true });
    // the arrow is drawn once the note has landed. They drop in once (invite-in): back at the top they only fade in
    function arrow() { place(); if (!root.classList.contains('walk-tagged')) svg.classList.add('is-on'); }
    [note, tag].forEach(function (b) { if (b) b.addEventListener('animationend', function (e) { if (/Drop$/.test(e.animationName)) { root.classList.add('invite-in'); arrow(); } }); });
    whenReady(function () { again(); setTimeout(again, 1500); setTimeout(again, 3000); });   // and once more when the heading has slid in
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
  })();
  if ($('#exploreExit')) $('#exploreExit').addEventListener('click', function () { setExplore(false); });
  function inGame() { return !!(window.Room && window.Room.playing && window.Room.playing()); }   // the cube or the guitar is open: Esc and scrolling belong to it
  var dialogShut = 0;   // the browser closes a dialog on Esc before the page hears the key: that Esc was the dialog's, not a step back out of walking
  ['cancel', 'close'].forEach(function (t) { document.addEventListener(t, function (e) { if (e.target && e.target.tagName === 'DIALOG') dialogShut = Date.now(); }, true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && exploring && !inGame() && (!drawer || drawer.hidden) && !document.querySelector('dialog[open]') && Date.now() - dialogShut > 300) setExplore(false); });

  /* ------------------------------------------------------------ the record that keeps playing after the record player is put back:
     a "Now playing" pill beside the speaker (pause / play, stop; the name opens the record player again). It hides when the music stops. */
  var pill = $('#nowPill');
  if (pill) {
    var nowTitle = $('#nowTitle'), nowOpen = $('#nowOpen'), nowToggle = $('#nowToggle');
    document.addEventListener('room:record', function (e) {
      var d = e.detail || {}, show = !!d.id && !d.open && !!d.live;
      if (show) {
        nowTitle.textContent = d.title; pill.classList.toggle('is-paused', !d.playing);
        nowOpen.setAttribute('aria-label', 'Now playing: ' + d.title + (d.composer ? ', ' + d.composer : '') + (d.playing ? '' : ' (paused)') + '. Open the record player');
        nowToggle.setAttribute('aria-label', d.playing ? 'Pause the record' : 'Play the record');
      }
      if (pill.hidden === show) { var had = pill.contains(document.activeElement); pill.hidden = !show; if (had && !show && soundBtn) soundBtn.focus({ preventScroll: true }); }
    });
    nowOpen.addEventListener('click', function () { if (window.Room && window.Room.record) { closeDrawer(true); window.Room.record('open'); } });
    nowToggle.addEventListener('click', function () { if (window.Room && window.Room.record) window.Room.record('toggle'); });
    $('#nowStop').addEventListener('click', function () { if (window.Room && window.Room.record) { window.Room.record('stop'); say('Record stopped'); } });
  }

  /* ------------------------------------------------------------ "?" (or the ? in the walk bar): every control on one card. Esc, the
     close button or a click outside closes it. Not while a game is open (each game has its own How to card) or you are typing. */
  var controls = $('#controls'), controlsFrom = null;
  function openControls() {
    if (!controls || controls.open || typeof controls.showModal !== 'function' || inGame()) return;
    controlsFrom = document.activeElement; controls.showModal();
  }
  if (controls) {
    $('#controlsBtn').addEventListener('click', openControls);
    $('#controlsClose').addEventListener('click', function () { controls.close(); });
    controls.addEventListener('click', function (e) { if (e.target === controls) controls.close(); });   // the backdrop
    controls.addEventListener('close', function () { if (controlsFrom && controlsFrom.focus && document.contains(controlsFrom)) controlsFrom.focus({ preventScroll: true }); controlsFrom = null; });
    document.addEventListener('keydown', function (e) {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || inGame() || root.classList.contains('no-webgl')) return;
      var t = e.target; if (t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable)) return;
      e.preventDefault(); if (controls.open) controls.close(); else openControls();
    });
  }

  /* ------------------------------------------------------------ the first time you walk in: a sticky note with the things to play with.
     Once per visit, and only once the page is ready (whenReady). It closes for good when you press its close button, when
     25 seconds have passed with it on screen, when you go back to the tour or when you open one of the toys. Opening a drawer
     while walking only puts it aside: the note hides and its 25 seconds stop, and when the drawer closes back to walking the
     note returns with the time it had left. The seconds also stop while the tab is in the background. If the note had the
     keyboard focus when it closes, focus goes to the walk bar's ? button. */
  var tip = $('#walkTip'), TIP_MS = 25000, tipState = 'new', tipLeft = TIP_MS, tipT = null, tipAt = 0;   // new | on | held (a drawer is open) | done
  function tipClock(run) {
    if (tipT) { clearTimeout(tipT); tipT = null; tipLeft -= Date.now() - tipAt; }
    if (run && tipState === 'on' && !document.hidden) { tipAt = Date.now(); tipT = setTimeout(function () { tipT = null; hideTip(); }, Math.max(0, tipLeft)); }
  }
  function hideTip() {
    tipClock(false);
    if (tip && !tip.hidden) { var had = tip.contains(document.activeElement); tip.hidden = true; if (had) { var h = $('#controlsBtn'); if (h) h.focus({ preventScroll: true }); } }
    tipState = 'done';
  }
  if (tip) {
    document.addEventListener('room:explore', function (e) {
      if (!e.detail.on) { if (tipState !== 'new') hideTip(); return; }
      if (tipState === 'new') whenReady(function () { if (tipState !== 'new' || !exploring) return; tipState = 'on'; tip.hidden = false; tipClock(true); });
    });
    document.addEventListener('room:play', function (e) { if (e.detail.on) hideTip(); });   // as before: a toy opened from the tour also means no note later
    document.addEventListener('site:drawer', function (e) {
      if (e.detail.open && tipState === 'on') { tipClock(false); tip.hidden = true; tipState = 'held'; }
      else if (!e.detail.open && tipState === 'held') { if (exploring && !inGame()) { tipState = 'on'; tip.hidden = false; tipClock(true); } else hideTip(); }
    });
    document.addEventListener('visibilitychange', function () { tipClock(!document.hidden); });
    $('#walkTipClose').addEventListener('click', hideTip);
  }
  /* the toys, the closet and the pet answer in walk mode only: the first time the tour leaves the landing page, a short line by the
     Walk around button says so. Once per visit, for 9 seconds, or until you walk in. */
  var hint = $('#playHint'), hintSeen = false;
  function endHint() { if (hint) hint.hidden = true; }
  if (hint) {
    document.addEventListener('room:landing', function (e) {
      if (e.detail.on || hintSeen) return;
      whenReady(function () { if (hintSeen || exploring || inGame()) return; hintSeen = true; hint.hidden = false; hint.textContent = 'Enter walk mode to play with things in the room'; setTimeout(endHint, 9000); });
    });
    document.addEventListener('room:explore', function (e) { if (e.detail.on) { hintSeen = true; endHint(); } });
  }
  // the back/forward cache brings a page back exactly as it was left: never come back mid-walk with the stick showing
  window.addEventListener('pagehide', function () { if (exploring && window.Room && window.Room.explore) window.Room.explore(false); });
  window.addEventListener('pageshow', function (e) { if (e.persisted && (exploring || root.classList.contains('exploring'))) { if (window.Room && window.Room.explore) window.Room.explore(false); paintExplore(false); } });
  window.addEventListener('scroll', function () { if (exploring && !inGame() && Math.abs(window.pageYOffset - exploreY) > 60) setExplore(false); }, { passive: true });   // scrolling picks the tour back up
  if (pad) {
    var lastX = 0, lastY = 0, dragId = null;
    pad.addEventListener('pointerdown', function (e) { dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; pad.classList.add('is-drag'); try { pad.setPointerCapture(e.pointerId); } catch (err) {} });
    pad.addEventListener('pointermove', function (e) {
      if (e.pointerId !== dragId) return; var k = e.pointerType === 'touch' ? LOOK_TOUCH : LOOK_MOUSE;
      // touch: the view follows your finger (drag right to look right, up to look up). Mouse: drag the world (pull left to look right), as before
      var sgn = e.pointerType === 'touch' ? 1 : -1;
      window.Room.look((e.clientX - lastX) * k * sgn, (e.clientY - lastY) * k * sgn); lastX = e.clientX; lastY = e.clientY;
    });
    var endDrag = function (e) { if (e.pointerId === dragId) { dragId = null; pad.classList.remove('is-drag'); } };
    pad.addEventListener('pointerup', endDrag); pad.addEventListener('pointercancel', endDrag);
  }
  if (stick && knob) {
    var sid = null, R0 = 38;
    var steer = function (e) {
      var r = stick.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2), l = Math.hypot(x, y) || 1, m = Math.min(l, R0);
      x = x / l * m; y = y / l * m; knob.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'; window.Room.move(x / R0, -y / R0);
    };
    stick.addEventListener('pointerdown', function (e) { sid = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (err) {} steer(e); e.preventDefault(); });
    stick.addEventListener('pointermove', function (e) { if (e.pointerId === sid) steer(e); });
    var letGo = function (e) { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ''; window.Room.move(0, 0); };
    stick.addEventListener('pointerup', letGo); stick.addEventListener('pointercancel', letGo);
  }
  queue();

  /* ------------------------------------------------------------ smooth anchors (and remembering where a link landed) */
  function flash(el) { if (!el) return; el.classList.remove('is-hit'); void el.offsetWidth; el.classList.add('is-hit'); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
    var id = a.getAttribute('href').slice(1); if (!id) return;
    var t = document.getElementById(id); if (!t) return;
    e.preventDefault();
    var isJob = t.classList.contains('job');
    t.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: isJob ? 'center' : 'start' });
    if (history.replaceState) history.replaceState(null, '', '#' + id);
    if (isJob) setTimeout(function () { flash(t); }, calm ? 0 : 650);   // the card you came for lights up briefly
  });

  /* ------------------------------------------------------------ reveal on scroll */
  var groups = {};
  $$('[data-reveal]').forEach(function (el) {
    var key = el.parentNode; var n = (groups.__k = groups.__k || new Map()).get(key) || 0;
    el.style.setProperty('--i', n); groups.__k.set(key, n + 1);
  });
  if ('IntersectionObserver' in window && !calm) {
    var rio = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting || en.boundingClientRect.top < window.innerHeight) { en.target.classList.add('is-in'); rio.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0 });
    $$('[data-reveal]').forEach(function (el) { rio.observe(el); });
  } else $$('[data-reveal]').forEach(function (el) { el.classList.add('is-in'); });

  /* ------------------------------------------------------------ 3D tilt with glare */
  if (fine && !calm) {
    $$('[data-tilt]').forEach(function (el) {
      var max = parseFloat(el.getAttribute('data-tilt')) || 6, raf = null, ev = null;
      function apply() {
        raf = null; if (!ev) return;
        var b = el.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width, y = (ev.clientY - b.top) / b.height;
        el.style.setProperty('--ry', ((x - .5) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((.5 - y) * max * 2).toFixed(2) + 'deg');
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        el.style.setProperty('--glare', '1');
      }
      el.addEventListener('pointerenter', function () { el.classList.add('is-tilting'); });
      el.addEventListener('pointermove', function (e) { ev = e; if (!raf) raf = requestAnimationFrame(apply); });
      el.addEventListener('pointerleave', function () { ev = null; el.classList.remove('is-tilting'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.style.setProperty('--glare', '0'); });
    });
  }

  /* ------------------------------------------------------------ "More details" (a project's points, a role's other points and
     tools): closed on phones (980 px and below), where its summary opens it; open on wider screens, where the summary is not
     shown. Without JavaScript it stays open, as written in the page. */
  var phoneMq = window.matchMedia('(max-width: 980px)');
  function setMore() { $$('details.more').forEach(function (d) { d.open = !phoneMq.matches; }); }
  setMore(); if (phoneMq.addEventListener) phoneMq.addEventListener('change', setMore);

  /* ------------------------------------------------------------ project stage: a four-sided ring that turns */
  (function show() {
    var ring = $('#ring'); if (!ring) return;
    var tabs = $$('.tab'), faces = $$('.face', ring), panels = $$('.pp'), countEl = $('#showCount');
    var idx = 0, turn = 0;
    // the one screenshot control under the photo: it shows the screenshots of the project on show (each project remembers the
    // one it was on). Arrows, the dots and the thumbnails pick one; Left and Right do too while focus is in the control; the
    // photo itself steps on when clicked. A screen reader hears "Screenshot 2 of 5: <caption>". The QR code has no screenshots:
    // the control shows its one line instead.
    var shots = $('#shots'), sRow = shots && $('.shots__row', shots), sDots = $('#shotDots'), sCap = $('#shotCap'), sThumbs = $('#shotThumbs'), sLive = $('#shotLive');
    var at = faces.map(function () { return 0; }), built = -1;
    function imgsOf(f) { return f.hasAttribute('data-screens') ? $$('.device__screen img', f) : []; }
    function build() {
      built = idx; sDots.textContent = ''; sThumbs.textContent = '';
      imgsOf(faces[idx]).forEach(function (im, k) {
        var d = document.createElement('span'); d.className = 'shots__dot'; d.addEventListener('click', function () { pick(k, true); }); sDots.appendChild(d);
        var b = document.createElement('button'), t = document.createElement('img');
        b.type = 'button'; b.className = 'shots__thumb'; b.setAttribute('aria-label', im.alt);
        t.alt = ''; t.loading = 'lazy'; t.decoding = 'async'; t.width = +im.getAttribute('width'); t.height = +im.getAttribute('height'); t.src = im.getAttribute('src');
        b.appendChild(t); b.addEventListener('click', function () { pick(k, true); }); sThumbs.appendChild(b);
      });
    }
    function pick(k, user) {
      if (!shots) return;
      if (built !== idx) build();
      var imgs = imgsOf(faces[idx]), none = !imgs.length;
      shots.classList.toggle('shots--note', none); sRow.hidden = none; sThumbs.hidden = none;
      if (none) { sCap.textContent = faces[idx].getAttribute('data-note') || ''; return; }
      var i = at[idx] = (k + imgs.length) % imgs.length;
      imgs.forEach(function (im, j) { im.classList.toggle('is-on', j === i); if (j === i) im.loading = 'eager'; });
      $$('.shots__dot', sDots).forEach(function (d, j) { d.classList.toggle('is-on', j === i); });
      $$('.shots__thumb', sThumbs).forEach(function (b, j) { b.setAttribute('aria-current', j === i ? 'true' : 'false'); });
      var cap = imgs[i].getAttribute('data-cap') || ''; sCap.textContent = cap;
      if (user) sLive.textContent = 'Screenshot ' + (i + 1) + ' of ' + imgs.length + ': ' + cap;
      var cur = sThumbs.children[i];   // keep the current thumbnail in view in its row (the row scrolls, never the page)
      if (cur && sThumbs.scrollWidth > sThumbs.clientWidth + 2) sThumbs.scrollTo({ left: cur.offsetLeft - (sThumbs.clientWidth - cur.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
    }
    if (shots) {
      $('#shotPrev').addEventListener('click', function () { pick(at[idx] - 1, true); });
      $('#shotNext').addEventListener('click', function () { pick(at[idx] + 1, true); });
      shots.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault(); var onThumb = e.target.classList.contains('shots__thumb');
        pick(at[idx] + (e.key === 'ArrowRight' ? 1 : -1), true);
        if (onThumb && sThumbs.children[at[idx]]) sThumbs.children[at[idx]].focus();
      });
      faces.forEach(function (f, n) { f.addEventListener('click', function () { if (n === idx) pick(at[idx] + 1, true); }); });
    }
    function go(n, focus) {
      var len = tabs.length, to = (n + len) % len, d = to - idx;
      if (d > len / 2) d -= len; if (d < -len / 2) d += len;       // always take the short way round
      turn -= d * 90; idx = to;
      ring.style.setProperty('--turn', turn + 'deg');
      tabs.forEach(function (t, i) { t.setAttribute('aria-selected', i === idx ? 'true' : 'false'); t.tabIndex = i === idx ? 0 : -1; });
      faces.forEach(function (f, i) { f.classList.toggle('is-front', i === idx); });
      panels.forEach(function (p, i) { p.hidden = i !== idx; p.classList.toggle('is-on', i === idx); });
      if (countEl) countEl.textContent = (idx + 1) + ' / ' + len;
      pick(at[idx], false); document.dispatchEvent(new Event('site:here'));
      var row = tabs[idx].parentNode;   // phones: the chooser is a row of chips; keep the current one in view (the row scrolls, never the page)
      if (row.scrollWidth > row.clientWidth + 2) row.scrollTo({ left: Math.max(0, tabs[idx].offsetLeft - 16), behavior: calm ? 'auto' : 'smooth' });
      if (focus) tabs[idx].focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { go(i); toTop(); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1, true); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1, true); }
      });
    });
    var prev = $('#showPrev'), next = $('#showNext');
    if (prev) prev.addEventListener('click', function () { go(idx - 1); toTop(); });
    if (next) next.addEventListener('click', function () { go(idx + 1); toTop(); });
    // phones: changing project from further down brings you back to the top of it (the chooser and the photo)
    var showTop = $('#show');
    function toTop() {
      if (!phoneMq.matches || !showTop) return; var r = showTop.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight * .6) showTop.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    }
    // phones: Previous / Next Project in a bar at the bottom while Projects fills the middle of the screen (not while the page's
    // own Previous / Next are on screen, nor while walking, in a drawer or a game: site.css). The dock steps aside meanwhile.
    var bar = $('#projbar'), barSeen = false, navSeen = false;
    function paintBar() { var on = phoneMq.matches && barSeen && !navSeen; bar.hidden = !on; root.classList.toggle('projbar-on', on); }
    if (bar && showTop && 'IntersectionObserver' in window) {
      $$('[data-proj-step]', bar).forEach(function (b) { b.addEventListener('click', function () { go(idx + (+b.getAttribute('data-proj-step'))); toTop(); }); });
      new IntersectionObserver(function (es) { barSeen = es[0].isIntersecting; paintBar(); }, { rootMargin: '-35% 0px -35% 0px' }).observe(showTop);
      if (next) new IntersectionObserver(function (es) { navSeen = es[0].isIntersecting; paintBar(); }).observe(next);
      if (phoneMq.addEventListener) phoneMq.addEventListener('change', paintBar);
    }
    var stage = $('.show__stage'), sx = null;
    stage.addEventListener('pointerdown', function (e) { sx = e.clientX; });
    stage.addEventListener('pointerup', function (e) { if (sx === null) return; var dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 46) go(idx + (dx < 0 ? 1 : -1)); });
    function fit() { ring.style.setProperty('--rad', Math.round(Math.min(stage.clientWidth, 620) / 2) + 'px'); }
    fit(); window.addEventListener('resize', fit);
    // wide screens: Previous / Next stick just under the photo's column (site.css), which changes height with the project
    var showEl = $('#show'), mid = $('.show__mid'), snav = $('.show__nav');
    if (showEl && mid && snav && 'ResizeObserver' in window) new ResizeObserver(function () {
      showEl.style.setProperty('--mid-h', mid.offsetHeight + 'px'); showEl.style.setProperty('--snav-h', snav.offsetHeight + 'px');
    }).observe(mid);
    go(0);
    window.__showGo = go;

  })();

  /* ------------------------------------------------------------ skill cloud: tags on a sphere you can turn */
  (function cloud() {
    var box = $('#orbit'); if (!box) return;
    var tags = $$('.tag', box), n = tags.length, pts = [];
    for (var i = 0; i < n; i++) { // even spread over a sphere
      var y = 1 - (i + .5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996323;
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    var yaw = 0, pitch = -.25, vy = calm ? 0 : .0035, vp = 0, drag = false, lx = 0, ly = 0, moved = 0, on = false, raf = null, R = 200;
    function size() { R = Math.min(box.clientWidth * .43, box.clientHeight * .44); }
    // on phones the tags are too small and too close together to tap on a turning sphere: there they sit in a plain list
    var listMq = window.matchMedia ? matchMedia('(pointer: coarse) and (max-width: 640px)') : null, list = false;
    function setList() {
      list = !!(listMq && listMq.matches); box.classList.toggle('orbit--list', list);
      if (list) tags.forEach(function (el) { el.style.transform = el.style.opacity = el.style.zIndex = ''; }); else kick();
    }
    function draw() {
      raf = null; if (list) return;
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      for (var i = 0; i < n; i++) {
        var p = pts[i], x = p[0] * cy + p[2] * sy, z = -p[0] * sy + p[2] * cy, y2 = p[1] * cp - z * sp, z2 = p[1] * sp + z * cp;
        var s = .72 + (z2 + 1) * .2, el = tags[i];
        el.style.transform = 'translate3d(' + (x * R).toFixed(1) + 'px,' + (y2 * R * .92).toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + s.toFixed(3) + ')';
        el.style.opacity = (.34 + (z2 + 1) * .33).toFixed(2);
        el.style.zIndex = Math.round((z2 + 1) * 50);
      }
      if (!drag) { yaw += vy; pitch += vp; vp *= .94; vy += ((calm ? 0 : .0035) - vy) * .02; }
      if (on && (!calm || drag || Math.abs(vy) > .0002)) raf = requestAnimationFrame(draw);
    }
    function kick() { if (!raf) raf = requestAnimationFrame(draw); }
    size(); setList(); draw();
    if (listMq) { if (listMq.addEventListener) listMq.addEventListener('change', setList); else if (listMq.addListener) listMq.addListener(setList); }
    window.addEventListener('resize', function () { size(); kick(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { on = es[0].isIntersecting; if (on) kick(); }).observe(box); else { on = true; kick(); }
    box.addEventListener('pointerdown', function (e) { if (list) { moved = 0; return; } drag = true; moved = 0; lx = e.clientX; ly = e.clientY; root.classList.add('is-grabbing'); });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return; var dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      yaw += dx * .006; pitch = Math.max(-1.1, Math.min(1.1, pitch + dy * .004)); vy = dx * .006; kick();
    }, { passive: true });
    window.addEventListener('pointerup', function () { if (drag) { drag = false; root.classList.remove('is-grabbing'); kick(); } });

    var ro = $('#readout'), roGroup = $('#roGroup'), roName = $('#roName'), roNote = $('#roNote'), roLink = $('#roLink');
    var NAMES = { lang: 'Language', frame: 'Framework or library', cloud: 'Cloud and infrastructure' };
    tags.forEach(function (t) {
      t.addEventListener('click', function () {
        if (moved > 8) return; // that was a drag, not a press
        tags.forEach(function (o) { o.classList.toggle('is-picked', o === t); });
        roGroup.textContent = NAMES[t.getAttribute('data-g')] + ' · used at ' + t.getAttribute('data-where');
        roName.textContent = t.textContent; roNote.textContent = t.getAttribute('data-note') || '';
        var link = t.getAttribute('data-link');
        roLink.hidden = !link;
        if (link) { roLink.setAttribute('href', link); roLink.textContent = link === '#projects' ? 'Open the project' : 'See the experience'; roLink.onclick = function () { var pj = t.getAttribute('data-proj'); if (pj !== null && window.__showGo) window.__showGo(+pj); }; }
        ro.classList.remove('is-swap'); void ro.offsetWidth; ro.classList.add('is-swap');
      });
    });
    $$('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-filter');
        $$('[data-filter]').forEach(function (o) { o.classList.toggle('is-on', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        tags.forEach(function (t) { t.classList.toggle('is-dim', f !== 'all' && t.getAttribute('data-g') !== f); });
      });
    });
  })();

  /* ------------------------------------------------------------ leadership deck */
  (function deck() {
    var d = $('#deck'); if (!d) return;
    var cards = $$('.deck__card', d), order = cards.map(function (_, i) { return i; }), countEl = $('#deckCount'), top = 0, tabsI = $$('.lead__tab');
    function lay() {
      order.forEach(function (ci, k) {
        var c = cards[ci]; c.style.setProperty('--k', Math.min(k, 4)); c.style.zIndex = 20 - k;
        c.setAttribute('aria-hidden', k === 0 ? 'false' : 'true'); c.inert = k !== 0;
        c.style.visibility = k > 4 ? 'hidden' : 'visible';
      });
      if (countEl) countEl.textContent = (order[0] + 1) + ' / ' + cards.length;
      tabsI.forEach(function (b, i) { if (i === order[0]) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      document.dispatchEvent(new Event('site:here'));
      var cur = tabsI[order[0]], row = cur && cur.closest('.lead-index');   // a row of chips: keep the current one in view (the row scrolls, never the page)
      if (row && row.scrollWidth > row.clientWidth + 2) row.scrollTo({ left: cur.parentNode.offsetLeft - 12, behavior: calm ? 'auto' : 'smooth' });
    }
    function goTo(i) { if (i < 0 || i >= cards.length || order[0] === i) return; while (order[0] !== i) order.push(order.shift()); lay(); }
    function next() {
      var c = cards[order[0]]; c.classList.add('is-leaving');
      setTimeout(function () { c.classList.remove('is-leaving'); order.push(order.shift()); lay(); }, calm ? 0 : 330);
    }
    function prev() {
      var ci = order.pop(); order.unshift(ci); var c = cards[ci];
      c.classList.add('is-entering'); lay(); void c.offsetWidth; c.classList.remove('is-entering');
    }
    lay();
    $('#deckNext').addEventListener('click', next); $('#deckPrev').addEventListener('click', prev);
    var swiped = 0, sx = null, sy = 0;
    d.addEventListener('click', function (e) { if (Date.now() - swiped > 400 && !e.target.closest('a,button')) next(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); });
    // a sideways swipe on the card: the next card (to the left) or the one before (to the right); scrolling up and down is left to the page
    d.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
    d.addEventListener('pointercancel', function () { sx = null; });
    d.addEventListener('pointerup', function (e) {
      if (sx === null) return; var dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped = Date.now(); if (dx < 0) next(); else prev(); }
    });
    // the index: a press brings that card to the top; the arrow keys move along the list and bring each card up as they go
    tabsI.forEach(function (b, i) {
      b.addEventListener('click', function () { goTo(i); });
      b.addEventListener('keydown', function (e) {
        var k = e.key, n = k === 'ArrowDown' || k === 'ArrowRight' ? i + 1 : k === 'ArrowUp' || k === 'ArrowLeft' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? tabsI.length - 1 : null;
        if (n === null) return; e.preventDefault(); n = (n + tabsI.length) % tabsI.length; goTo(n); tabsI[n].focus();
      });
    });
    window.__deckGo = goTo;
  })();

  /* ------------------------------------------------------------ résumé sheet */
  var sheet = $('#resume');
  function openResume() {
    if (!sheet) return;
    var f = $('iframe', sheet); if (f && !f.getAttribute('src')) f.setAttribute('src', f.getAttribute('data-src'));
    track('resume-open', 'Résumé opened');
    if (typeof sheet.showModal === 'function') sheet.showModal(); else window.open('assets/docs/mayne-murray-resume.pdf', '_blank');
  }
  $$('[data-resume]').forEach(function (b) { b.addEventListener('click', openResume); });
  if (sheet) {
    $$('[data-close]', sheet).forEach(function (b) { b.addEventListener('click', function () { sheet.close(); }); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
  }
  if (location.hash === '#resume') openResume();

  /* ------------------------------------------------------------ copy buttons */
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var text = b.getAttribute('data-copy'), ok = function () { say(b.getAttribute('data-done') || 'Copied'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { say('Copy failed. Select the text instead.'); });
      else say('Copy failed. Select the text instead.');
    });
  });

  /* ------------------------------------------------------------ keyboard feel: Enter and Space press keys visibly */
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('key')) e.target.classList.add('is-down'); });
  document.addEventListener('keyup', function (e) { if (e.target.classList) e.target.classList.remove('is-down'); });

  /* ------------------------------------------------------------ the service worker (sw.js): keeps the room's big files for
     the next visit. Not on ?debug pages; ?sw=0 removes it. Where it is not available (plain http) nothing happens. */
  if ('serviceWorker' in navigator) {
    if (/[?&]sw=0/.test(location.search)) navigator.serviceWorker.getRegistrations().then(function (r) { r.forEach(function (x) { x.unregister(); }); }, function () {});
    else if (!/[?&]debug/.test(location.search)) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

})();
