  // room/frame.js: state, camera movement, resolution, layout reads, the landing page and the frame loop. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ state + frame */
  var film = $('#film'), p = 0, pShown = 0, time = 0, last = 0, raf = null, visible = true, tier = 0, applied = 0, fast = 0, upNeed = 120, upAt = -1e9, wantSharp = false, slow = 0, ema = .0167, turned = 0, lastLook = [0, 0, 0],   // turned: how far the look point moved this frame (turning counts as moving)
      retier = false, idle = true, dirty = true, moved = 0;
  var intro = calm ? 1 : 0, introT = 0, lampOn = true, on = [0, 0, 0, 0, 0], px = 0, py = 0, sx = 0, sy = 0, dayIn = 0;   // dayIn: the daylight layer has arrived (fades in)
  var cur = null, tgt = null, focus = null, fAmt = 0, walk = 0, FOLLOW = 6;   // FOLLOW: how quickly the camera catches up (higher = snappier)
  var pVel = 0, P_SMOOTH = .085, TOUR_FOLLOW = 22, travelling = false;   // room v4: tour moves follow the scroll closely (the glide already eases them)
  // free walking: WALK_SPEED in metres a second, TURN_SPEED in radians a second (keys), BODY is how close you can get to furniture
  var free = false, fpos = [0, 0, 0], yaw = 0, pitch = 0, keys = {}, joy = [0, 0], vel = [0, 0], par = 1, WALK_SPEED = 1.9, TURN_SPEED = 1.9, PITCH_SPEED = 1.1, PITCH_MAX = .9, BODY = .28, EYE = 1.6;
  var eye = new Vector3(), look = new Vector3(), tmp = new Vector3();
  function collide(q) { // keep the walker inside the walls and out of the furniture
    q[0] = clamp(q[0], BODY + .05, W - BODY - .05); q[2] = clamp(q[2], BODY + .05, D - BODY - .05);
    for (var i = 0; i < SOLID.length; i++) {
      var b = SOLID[i], nx = clamp(q[0], b[0], b[2]), nz = clamp(q[2], b[1], b[3]), dx = q[0] - nx, dz = q[2] - nz, d2 = dx * dx + dz * dz;
      if (d2 >= BODY * BODY) continue;
      if (d2 > 1e-8) { var d = Math.sqrt(d2); q[0] = nx + dx / d * BODY; q[2] = nz + dz / d * BODY; }
      else { var l = q[0] - b[0], r = b[2] - q[0], n = q[2] - b[1], f2 = b[3] - q[2], m = Math.min(l, r, n, f2); if (m === l) q[0] = b[0] - BODY; else if (m === r) q[0] = b[2] + BODY; else if (m === n) q[2] = b[1] - BODY; else q[2] = b[3] + BODY; }
    }
    doorCollide(q);
    return q;
  }
  function blocked(o, d, maxT, target) { // does any furniture box sit between the eye and a dot? Boxes holding the dot itself do not count.
    for (var i = 0; i < OCC.length; i++) {
      var b = OCC[i], m = .06;
      if (target[0] > b[0] - m && target[0] < b[3] + m && target[1] > b[1] - m && target[1] < b[4] + m && target[2] > b[2] - m && target[2] < b[5] + m) continue;
      var t0 = 0, t1 = maxT, ok = true;
      for (var a = 0; a < 3 && ok; a++) {
        if (Math.abs(d[a]) < 1e-9) { if (o[a] < b[a] || o[a] > b[a + 3]) ok = false; continue; }
        var u = (b[a] - o[a]) / d[a], v = (b[a + 3] - o[a]) / d[a]; if (u > v) { var s = u; u = v; v = s; }
        t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) ok = false;
      }
      if (ok) return true;
    }
    return false;
  }
  function aimFromCamera() { var dx = tgt[0] - cur[0], dy = tgt[1] - cur[1], dz = tgt[2] - cur[2]; yaw = Math.atan2(dx, -dz); pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.9, .9); fpos[0] = cur[0]; fpos[1] = cur[1]; fpos[2] = cur[2]; }
  function setFree(v, quiet) {
    if (v === free || !cur) return; free = v; vel[0] = vel[1] = 0;
    root.classList.toggle('is-touring', !v);   // the labels, chips and pet tag hide at once (site.css)
    if (v) { focus = null; aimFromCamera(); } else { setHover(null); closePlay(); shutDoors(); }   // what you were playing with closes with walk mode
    if (!quiet) document.dispatchEvent(new CustomEvent('room:explore', { detail: { on: v } })); kick();
  }
  /* resolution. While the view moves, a weak GPU draws at most 1 canvas pixel per CSS pixel (and fewer if it falls behind: the tiers).
     The frame you stop on is drawn again sharp: at the screen's own resolution or a little above it (supersampled, the browser
     scales it down), so it is never a soft upscale. One frame costs ~2.5x a moving one, and it is drawn only when nothing moves. */
  var DPR = function () { return window.devicePixelRatio || 1; };
  var SHARP = !/[?&]sharp=0/.test(q);
  function resize() {
    var cap = LOWGPU ? (MOBILE ? 1.5 : 1) : MOBILE ? 1.5 : 2, dpr = applied < 0 ? Math.min(2, DPR() * (LOWGPU && !MOBILE ? 1.5 : 1))
      : applied === 4 ? Math.min(2, DPR())   // dawn/dusk while you stand still: the screen's own resolution, never a drop
      : Math.max(.6, Math.min(cap, DPR()) * [1, .85, .72, .62][applied]);
    if (Math.abs(renderer.getPixelRatio() - dpr) > .001 || dirtySize) { renderer.setPixelRatio(dpr); renderer.setSize(window.innerWidth, window.innerHeight, false); dirtySize = false; }
  }
  var dirtySize = true;
  /* reading the page's layout (sizes, positions, what is under the pointer) makes the browser lay the page out again if anything
     changed since. A frame used to read, write, read again and so on: 3-4 full layouts a frame, measured at 12-15 ms of a phone
     frame. Now every frame reads everything it needs here, once, at its start, and after that only writes. */
  var VW = window.innerWidth, VH = window.innerHeight, filmH = 0, scrollTop = 0, cover = [], needPick = false;
  var COVER = '.fx.is-live .note__card, .fx.is-live.note, .fx.is-live.layer__copy, #steps, #chev, #dock > *, .rail a, .hud:not([hidden]), .stick:not([hidden])';
  /* every element COVER could ever match (the same selector without its state parts), found once and again only after the
     page's elements change. Querying the whole page for COVER every frame was ~18% of the main thread while walking on a
     phone profile (CPU profile, threejs-performance skill). Each frame still checks the live state with matches(COVER), in
     the same document order, so the boxes are exactly what the full query gave. */
  var COVER_ANY = '.fx .note__card, .fx.note, .fx.layer__copy, #steps, #chev, #dock > *, .rail a, .hud, .stick', coverList = null;
  var coverMO = window.MutationObserver ? new MutationObserver(function () { coverList = null; }) : null;
  if (coverMO) coverMO.observe(document.body, { childList: true, subtree: true });
  function coverEls() { if (!coverList || !coverMO) coverList = $$(COVER_ANY); return coverList; }
  function readDom() {
    VW = window.innerWidth; VH = window.innerHeight; filmH = film ? film.offsetHeight : 0; scrollTop = window.pageYOffset;
    cover.length = 0;   // the paper notes, hero cards and on-screen controls: dots never sit on top of them (a dot under the page dots could not be clicked)
    // walking hides the tour's notes, page dots and arrow (site.css, .exploring): their boxes stay in the layout but cover nothing
    // (they hid the dots of whatever sat behind the last stop's note, such as half of the pinboard's pins)
    if (ready) coverEls().forEach(function (el) { if (!el.matches(COVER) || (free && el.closest('.layers, #steps, #chev'))) return; var b = el.getBoundingClientRect(); if (b.width && b.height) cover.push(b); });
    tagBox = null; if (tryEls.length && !landing) { if (!petTagEl) petTagEl = document.querySelector('.pettag'); if (petTagEl && petTagEl.classList.contains('is-on')) tagBox = tagRect(petTagEl); }   // the "Try me" labels keep off the pet's name tag
    dnDrawer = null; if (focus === 'window') { var wEl = document.getElementById('drawer'); if (wEl && !wEl.hidden) dnDrawer = wEl.getBoundingClientRect(); }
    drawerBox = null; if (boardOpen) { var dEl = document.getElementById('drawer'); if (dEl && !dEl.hidden) drawerBox = dEl.getBoundingClientRect(); }   // the cards never sit under the drawer
    if (needPick) { needPick = false; repick(); }   // what is under the pointer, now that the camera has moved (elementFromPoint is a read too)
  }
  /* the landing page: the first view (tour stop 0, the hero) before the first scroll moves the camera, and not walking. Nothing in
     the room can be pointed at, clicked or reached with Tab there: no dots, chips, pet tag, cards or "Try me" (canUse is false,
     the dots and labels hide). Scrolling or walking in ends it; scrolling back to the very top brings it back. One place decides
     it (setLanding), and html.is-landing and Room.landing() give everyone the same answer; 'room:landing' says when it changes. */
  var landing = false; root.classList.toggle('is-touring', !free);
  function setLanding() {
    var v = !free && !focus && !playing && scrollTop < 1 && pShown < .01;
    if (v === landing) return;
    landing = v; root.classList.toggle('is-landing', v);
    if (v) { setHover(null); if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.spot, .playchip, .pettag, .boardcard')) document.activeElement.blur(); }
    for (var i = 0; i < spots.length; i++) { if (v) spots[i].el.setAttribute('aria-hidden', 'true'); else spots[i].el.removeAttribute('aria-hidden'); }
    document.dispatchEvent(new CustomEvent('room:landing', { detail: { on: v } })); dirty = true; kick();
  }
  function progress() { return film ? clamp(scrollTop / Math.max(1, filmH - VH), 0, 1) : 0; }
  // the lights: moon (room light), monitor, desk lamp, floor lamp, LED strip -> layer weights, glows and exposure
  var flick = 1;
  // by day the lamps and the string lights fade back (they are still on, but daylight swamps them): the 'practical' layer at
  // DAY_PRACTICAL less. ?dayp=0 keeps them at full strength.
  var DAY_PRACTICAL = +((q.match(/[?&]dayp=([\d.]+)/) || [0, .55])[1]);
  function refreshLights() {
    var base = on[0], d = dayAmt * dayIn;
    uW.value.set(base, on[3] * .62 + on[4] * .38, on[2], d); uDP.value = DAY_PRACTICAL;   // the lamps' fade by day is applied in the shader (uDP), so daylight never makes a pre-mix stale
    uAmb.value.setRGB(.004 + .3 * d, .004 + .3 * d, .006 + .3 * d).multiplyScalar(base);
    renderer.toneMappingExposure = lerp(2.07, 1.0, d);
    for (var i = 0; i < GLOWS.length; i++) {
      var g = GLOWS[i], k = g.src === 'monitor' ? on[1] * flick : g.src === 'desk' ? on[2] : g.src === 'floor' ? on[3] : g.src === 'led' ? on[4] : g.src === 'string' ? on[3] * (1 - .8 * d) : g.src === 'moon' ? 1 - d : base;
      g.m.emissiveIntensity = g.base * k;
    }
    for (i = 0; i < moons.length; i++) moons[i].visible = d < .98;
  }
  function skyLive() { return !calm && todFixed === null && visible && ready && dayAmt > .0005 && dayAmt < .9995 && !document.body.classList.contains('dim'); }
  var skyStill = false;
  var skyTick = 0; setInterval(function () { if (!calm && todFixed === null && visible && ready && !document.body.classList.contains('dim') && (applied >= 0 || ++skyTick % 4 === 0)) { dirty = true; kick(); } }, 250);   // the sky keeps moving while you stand still (once a second when the still frame is the sharp one)
  var lastClock = -1;
  function tickClock() {
    if (!clockHands) return false;
    var d = new Date(), s = d.getSeconds(); if (s === lastClock) return false; lastClock = s;
    var hh = d.getHours() % 12 + d.getMinutes() / 60, mm = d.getMinutes() + s / 60, A = [hh / 12, mm / 60, s / 60];
    clockHands.forEach(function (c) { c.piv.rotation.z = (Math.PI / 2 - A[c.i] * Math.PI * 2) - c.a0; });
    return true;
  }
  setInterval(function () { if (visible && ready && tickClock()) { dirty = true; kick(); } }, 1000);
  var frames = [], bench = null, hiShown = null;

  function frame(now) {
    raf = null; readDom(); setLanding();
    // a scroll that does not move the camera (down in the detail sections, where the tour has ended): nothing to draw
    if (scrollOnly && idle && !dirty && ready && intro >= 1 && progress() === pShown && document.body.classList.contains('dim')) { scrollOnly = false; return; }
    scrollOnly = false;
    var dt = idle ? .016 : Math.min(.12, (now - last) / 1000 || .016), i; last = now; idle = false;   // real elapsed time, so a slow machine keeps up with the scroll instead of playing in slow motion
    // dynamic resolution: a slow GPU draws fewer pixels only while the view moves; the frame you stop on is drawn sharp
    var tt = wantSharp ? (SHARP ? -1 : 0) : skyStill ? 4 : tier; if (retier || tt !== applied) { retier = false; applied = tt; resize(); }   // dawn/dusk while you stand still: the screen's own resolution, never a dynamic drop (supersampling every frame was measured: 120-190 late frames on Iris Xe)
    if (!ready) { if (!model) renderer.render(scene, camera); return; }   // while the room's shaders compile, drawing it would wait for them
    if (!calm) time += dt;
    p = progress();
    if (calm) { pShown = p; pVel = 0; } else {   // critically damped spring towards p (time-based: the same motion at 30 or 144 fps)
      var om = 2 / P_SMOOTH, xx = om * dt, ex = 1 / (1 + xx + .48 * xx * xx + .235 * xx * xx * xx), ch = pShown - p, tmpv = (pVel + om * ch) * dt;
      pVel = (pVel - om * tmpv) * ex; pShown = p + (ch + tmpv) * ex;
      if (Math.abs(p - pShown) < 1e-5 && Math.abs(pVel) < 1e-4) { pShown = p; pVel = 0; }
    }
    if (intro < 1) { introT += dt * (p > .015 ? 4 : 1); intro = Math.min(1, introT / 2.6); if (intro > .8) settle(); } else settle();
    // the lights come on one after another: moon, monitor, desk lamp, floor lamp + string lights, LED strip. The light switch
    // (lampOn) turns off every lamp: desk lamp, floor lamp, LED strip and string lights. The moon and the screens stay.
    var want = [intro > .02 ? 1 : 0, intro > .3 ? 1 : 0, (intro > .5 && lampOn && layerReady(2)) ? 1 : 0, (intro > .82 && lampOn && layerReady(1)) ? 1 : 0, (intro > .66 && lampOn && layerReady(1)) ? 1 : 0], k = 1 - Math.pow(.004, dt);
    for (i = 0; i < 5; i++) on[i] += (want[i] - on[i]) * (calm ? 1 : k);
    var dayWant = layerReady(3) ? 1 : 0; dayIn += (dayWant - dayIn) * (calm ? 1 : k); if (Math.abs(dayWant - dayIn) < .004) dayIn = dayWant;
    flick = (intro > .3 && intro < .42) ? (Math.sin(time * 70) > 0 ? 1 : .25) : 1;
    sx += (px - sx) * .07; sy += (py - sy) * .07;
    var dnMoving = dnStep(now); setDay(); refreshLights(); if (updateMix(dt, false, travelling)) dirty = true;
    var doorsMoving = doorStep(dt), playBusy = false; for (var hk in hooks) if (hooks[hk] && hooks[hk](dt)) playBusy = true;
    playDim += (playDimTo - playDim) * (calm ? 1 : 1 - Math.exp(-dt * 6)); if (Math.abs(playDim - playDimTo) < .002) playDim = playDimTo;
    dimMat.uniforms.uA.value = playDim; dimQuad.visible = playDim > .002;
    playCam += ((playView ? 1 : 0) - playCam) * (calm ? 1 : 1 - Math.exp(-dt * 4.5)); if (Math.abs(playCam - (playView ? 1 : 0)) < .002) playCam = playView ? 1 : 0;

    // where the camera wants to be: the scroll position, or right in front of the thing you clicked
    var aspect = VW / Math.max(1, VH), c = camAt(pShown), want2 = focus ? focusPose(focus) : c, e = want2[0], t = want2[1], walking = free && !focus && cur, mx = 0, mz = 0;
    if (walking) { // you are steering: keys, the on-screen stick, and drag to look
      if (!playing) {   // a game has every walking control: you stand still until you leave it
        mx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy[0]; mz = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + joy[1]; var ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
        yaw += ((keys.e ? 1 : 0) - (keys.q ? 1 : 0)) * TURN_SPEED * dt;
        pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch + ((keys.lu ? 1 : 0) - (keys.ld ? 1 : 0)) * PITCH_SPEED * dt));   // up / down arrows: look up and down, smoothly like turning
      }
      var ease = 1 - Math.exp(-dt * 9); vel[0] += (mx * WALK_SPEED - vel[0]) * ease; vel[1] += (mz * WALK_SPEED - vel[1]) * ease;
      var sy2 = Math.sin(yaw), cy2 = Math.cos(yaw), cp = Math.cos(pitch);
      fpos[0] += (cy2 * vel[0] + sy2 * vel[1]) * dt; fpos[2] += (sy2 * vel[0] - cy2 * vel[1]) * dt; fpos[1] += (EYE - fpos[1]) * ease * .5; collide(fpos);
      e = fpos; t = [fpos[0] + sy2 * cp * 2, fpos[1] + Math.sin(pitch) * 2, fpos[2] - cy2 * cp * 2];
    }
    if (playView) { e = playView.e; t = playView.t; }   // a game's own view (the guitar): the camera glides there and back; your walking spot is kept
    if (window.__cam) { e = window.__cam[0]; t = window.__cam[1]; }   // debugging: look from anywhere
    if (aspect < .9 && !focus && !free) { var back = 1 + (1 - aspect) * .55 * (pShown > .12 ? 1 : .2); e = inRoom([t[0] + (e[0] - t[0]) * back, e[1], t[2] + (e[2] - t[2]) * back]); }   // phones step back, but never through a wall
    if (!cur) { cur = [e[0], e[1], e[2]]; tgt = [t[0], t[1], t[2]]; if (!calm && intro < 1) { cur[0] += .35; cur[2] += .3; } }
    var easing = focus || Math.abs(fAmt - (focus ? 1 : 0)) > .01 || Math.abs(par - (free ? 0 : 1)) > .01;   // walking up to an object, or in/out of walk mode
    var f = calm ? 1 : 1 - Math.exp(-dt * (playView || playMoving() ? 4.5 : walking ? 16 : easing || free ? FOLLOW : TOUR_FOLLOW)), dd; moved = 0;
    par += ((free ? 0 : 1) - par) * (calm ? 1 : 1 - Math.exp(-dt * 5));
    for (i = 0; i < 3; i++) { dd = (e[i] - cur[i]) * f; cur[i] += dd; moved += Math.abs(dd); tgt[i] += (t[i] - tgt[i]) * f; }
    fAmt += ((focus ? 1 : 0) - fAmt) * f; walk += moved;
    var bob = calm ? 0 : Math.sin(walk * 9) * Math.min(.012, moved * .6);                             // a hint of footsteps while you move
    eye.set(cur[0], cur[1] + bob, cur[2]);
    // looking around: the view turns a little towards the pointer
    var lx = tgt[0] - eye.x, ly = tgt[1] - eye.y, lz = tgt[2] - eye.z, ll = Math.hypot(lx, ly, lz), rx = -lz, rz = lx, rl = Math.hypot(rx, rz) || 1, lk = (1 - fAmt * .6) * par;
    look.set(tgt[0] + rx / rl * sx * ll * .62 * lk, tgt[1] - sy * ll * .34 * lk, tgt[2] + rz / rl * sx * ll * .62 * lk);
    turned = Math.abs(look.x - lastLook[0]) + Math.abs(look.y - lastLook[1]) + Math.abs(look.z - lastLook[2]); lastLook[0] = look.x; lastLook[1] = look.y; lastLook[2] = look.z;
    camera.position.copy(eye); camera.lookAt(look);
    camera.fov = aspect < .9 ? 74 : aspect < 1.3 ? 62 : 52; camera.aspect = aspect; camera.updateProjectionMatrix();
    var kx = aspect > 1.15 ? -.24 * fAmt : 0, ky = aspect < .9 ? (focus === 'projects' && boardOpen ? .44 : .3) * (pShown > .12 || focus ? 1 : .5) * Math.max(par, fAmt) : 0;   // the board on a phone sits higher, above the shorter drawer   // slide the picture on screen to leave room for the copy
    if (kx || ky) { camera.projectionMatrix.elements[8] -= kx; camera.projectionMatrix.elements[9] -= ky; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
    camera.updateMatrixWorld();
    shadeMat.uniforms.uMob.value = VW <= 980 ? 1 : 0; shadeMat.uniforms.uScrim.value = par;
    if (hi !== hiShown) { if (hiShown && hiMats[hiShown]) hiMats[hiShown].forEach(function (m) { m.userData.uHi.value = hoverU && hoverU.mats.indexOf(m) >= 0 ? -2.2 : 0; }); if (hi && hiMats[hi]) hiMats[hi].forEach(function (m) { m.userData.uHi.value = 1; }); hiShown = hi; }

    if (detTick(dt)) dirty = true;
    renderer.render(scene, camera);

    // hotspots follow their objects
    var stop = 0, best = 9; STOPS.forEach(function (s, n) { var d2 = Math.abs(pShown - s); if (d2 < best) { best = d2; stop = n; } });
    var moving = !free && moved > dt * 1.8, dim = document.body.classList.contains('dim') || !!playing, vw = VW, vh = VH;   // cover: read in readDom()
    todPause(dim || document.hidden);
    for (i = 0; i < spots.length; i++) {
      // the board's dot has a few places on the frame (ALT): the first one on screen and clear of the notes is used (the last
      // one used is tried first, so it does not hop about), so the board keeps its one dot when half of it is in view
      var s = spots[i], cand = s.key === 'projects' ? [s.p].concat(BOARD_ALT) : null, ci = 0, nC = cand ? cand.length : 1, P, ox, oy, oz, od, qv, show;
      for (var tries = 0; tries < nC; tries++) {
        ci = cand ? (tries === 0 ? (s.ai || 0) : (tries <= (s.ai || 0) ? tries - 1 : tries)) : 0; P = cand ? cand[ci] : s.p;
        ox = P[0] - eye.x; oy = P[1] - eye.y; oz = P[2] - eye.z; od = Math.hypot(ox, oy, oz);
        tmp.set(P[0], P[1], P[2]).project(camera);
        qv = tmp.z < 1 && tmp.z > -1 ? [(tmp.x * .5 + .5) * vw, (1 - (tmp.y * .5 + .5)) * vh] : null;
        // every dot you could see is offered, wherever you are: near ones big, far ones small. Only furniture in the way hides one.
        var seen = qv && od < 7 && (od < .5 || !blocked([eye.x, eye.y, eye.z], [ox / od, oy / od, oz / od], od - .4, P));
        show = settled && !dim && !landing && !moving && seen && !(boardOpen && s.key === 'projects') &&   // the board's dot steps aside while its cards are the targets
          qv[0] > 24 && qv[0] < vw - 24 && qv[1] > 76 && qv[1] < vh * (aspect < .9 && stop > 0 && !focus && !free ? .6 : 1) - 44;
        for (var cc = 0; show && cc < cover.length; cc++) { var cb = cover[cc]; if (qv[0] > cb.left - 16 && qv[0] < cb.right + 16 && qv[1] > cb.top - 16 && qv[1] < cb.bottom + 16) show = false; }
        if (show) { if (cand) s.ai = ci; break; }
      }
      // a dot is moved and sized only while it shows or fades out (~0.4 s), and only when that changes: writing all twenty every
      // frame made the browser restyle them (and restart their size transition) on every frame
      s.fade = show ? 26 : Math.max(0, (s.fade || 0) - 1);
      if (qv && s.fade) {
        var tf = 'translate3d(' + qv[0].toFixed(1) + 'px,' + qv[1].toFixed(1) + 'px,0)'; if (s.tf !== tf) { s.tf = tf; s.el.style.transform = tf; }
        var kk = Math.round(clamp(1.95 - od * .2, .72, 1.6) * 20) / 20;   // dot size: about 10 px across the room, about 22 px up close
        if (s.k !== kk) { s.k = kk; s.el.style.setProperty('--k', kk); }
      }
      s.want = show; s.qv = qv; s.od = od;
    }
    // the wall: one dot from afar, one per frame once you are close (2.8 m) or the five frames sit clearly apart on screen (a phone's view stands further back)
    var fr = [], fw = null, fmin = 99, sep = 999;
    for (i = 0; i < spots.length; i++) { s = spots[i]; if (s.key === 'frames') fw = s; else if (/^f\d$/.test(s.key) && s.want) { fr.push(s); fmin = Math.min(fmin, s.od); } }
    for (i = 0; i < fr.length; i++) for (var j2 = i + 1; j2 < fr.length; j2++) sep = Math.min(sep, Math.hypot(fr[i].qv[0] - fr[j2].qv[0], fr[i].qv[1] - fr[j2].qv[1]));
    var split = fr.length > 0 && (fmin <= 2.8 || (fmin <= 4.2 && sep >= 44));
    if (split) { if (fw) fw.want = false; } else fr.forEach(function (x) { x.want = false; });
    // two dots on top of each other cannot both be tapped: show the nearer one; the other appears once you are close enough for them to separate
    for (i = 0; i < spots.length; i++) {
      var A = spots[i]; if (!A.want) continue;
      for (var j = 0; j < spots.length; j++) { var B = spots[j]; if (j !== i && B.want && B.od < A.od && Math.hypot(A.qv[0] - B.qv[0], A.qv[1] - B.qv[1]) < 34) { A.want = false; break; } }
    }
    for (i = 0; i < spots.length; i++) { s = spots[i]; if (s.shown !== s.want) { s.shown = s.want; s.el.classList.toggle('is-on', !!s.want); s.el.tabIndex = s.want ? 0 : -1; } }
    placeChips(); placeTry(); placeDN(); placeCards(); if (petPlace) petPlace(); if (shoePlace) shoePlace();
    // frame timing: struggling? draw fewer pixels. Room.bench() reads the same numbers.
    frames.push(dt * 1000); if (frames.length > (bench ? 4000 : 240)) frames.shift();
    // only while the camera moves: a changing sky alone (dawn, dusk) never lowers the resolution
    var camMoved = moved > .0006 || turned > .0015 || Math.abs(p - pShown) > .0004 || (walking && (Math.abs(vel[0]) + Math.abs(vel[1]) > .002 || keys.q || keys.e || keys.lu || keys.ld)) || playMoving();
    if (camMoved && ptr && now - lastPick > 150) { lastPick = now; needPick = true; }   // what is under the pointer changes as you move (at most every 150 ms; read at the start of the next frame)
    if (!lazyP && free && camMoved && uses.doorL && Math.hypot(fpos[0] - uses.doorL.hinge[0], fpos[2] - uses.doorL.hinge[1]) < 3) loadLazy();   // walking up to the closet
    if (!calm && intro >= 1 && !bench && applied >= 0 && camMoved) {
      // averaged, because with vsync a device managing 50 fps alternates 16.7 and 33 ms frames: counting only long frames never trips
      ema += (Math.min(dt, .05) - ema) * .08;
      slow = ema > .0178 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && tier < 3) { tier++; slow = 0; fast = 0; ema = .0167; retier = true; dirty = true; if (now - upAt < 5000) upNeed *= 3; }
      // 2 s of keeping up: try one step sharper. If that step falls behind again soon after, wait 3x longer before the next try (no pumping)
      fast = dt < .0185 ? fast + 1 : 0; if (fast > upNeed && tier > 0) { tier--; fast = 0; ema = .0167; upAt = now; retier = true; dirty = true; }
    }
    travelling = Math.abs(p - pShown) > .0004 || moved > .0006 || Math.abs(pVel) > .002;
    var busy = bench || dnMoving || doorsMoving || playBusy || playDim !== playDimTo || playMoving() || (walking && (Math.abs(vel[0]) + Math.abs(vel[1]) > .002 || mx || mz || keys.q || keys.e || keys.lu || keys.ld)) || Math.abs(par - (free ? 0 : 1)) > .003 || intro < 1 || Math.abs(p - pShown) > .0004 || Math.abs(pVel) > .002 || moved > .0006 || turned > .0015 || Math.abs(fAmt - (focus ? 1 : 0)) > .002 || Math.abs(px - sx) + Math.abs(py - sy) > .002 || on.some(function (v, n) { return Math.abs(v - want[n]) > .004; }) || dayIn !== dayWant;
    // dawn and dusk: the light changes a little every frame, so frames keep coming (at full resolution if you stand still);
    // once the sky settles the room goes back to drawing only on demand, with one sharp frame.
    var sky = skyLive(); skyStill = !busy && sky;
    if (busy || sky) wantSharp = false;
    // the sky alone changes so slowly (a whole dawn takes ~30 s) that 10 frames a second look the same as 60 and cost a sixth
    if (busy) { dirty = false; kick(); } else if (sky) { dirty = false; if (!skyT) skyT = setTimeout(function () { skyT = 0; dirty = true; kick(); }, 100); } else if (applied >= 0 && (SHARP || applied > 0)) { wantSharp = true; dirty = false; kick(); } else if (dirty) { dirty = false; kick(); } else idle = true;
  }
  var scrollOnly = false, skyT = 0;   // the next frame was asked for by a scroll alone (any other kick clears it); the next dawn/dusk frame
  function kick() { scrollOnly = false; if (!raf && visible) raf = requestAnimationFrame(frame); }
  window.addEventListener('scroll', function () { var had = !!raf; kick(); if (!had && raf) scrollOnly = true; }, { passive: true });
  window.addEventListener('resize', function () { dirtySize = true; dirty = true; resize(); if (raf) cancelAnimationFrame(raf); raf = null; frame(performance.now()); });
  window.addEventListener('pageshow', function () { dirty = true; kick(); });
  window.addEventListener('pointermove', function (e) { if (calm || e.pointerType === 'touch') return; px = e.clientX / VW - .5; py = e.clientY / VH - .5; kick(); }, { passive: true });
  // keyboard: W A S D (or the arrow keys once you are walking) to move, Q and E to turn
  var KEYMAP = { w: 'w', a: 'a', s: 's', d: 'd', q: 'q', e: 'e', arrowup: 'lu', arrowdown: 'ld', arrowleft: 'q', arrowright: 'e' };   // W/S walk; the up/down arrows look up and down
  function typing(el) { return el && (/^(input|textarea|select)$/i.test(el.tagName) || el.isContentEditable); }
  window.addEventListener('keydown', function (ev) {
    if (playing) return;   // the game has the keyboard (its own keys, Esc to leave)
    if (ev.key === 'Enter' && !ev.repeat && !typing(ev.target) && !(ev.target && ev.target.closest && ev.target.closest('a, button, [role="button"], summary, [tabindex]')) && !document.querySelector('dialog[open]') && !document.body.classList.contains('dim')) {
      var U = hoverU || pickAt(window.innerWidth / 2, window.innerHeight / 2); if (U && use(U)) ev.preventDefault(); return;   // Enter uses what you point at (or what is in the middle of the view)
    }
    var k = KEYMAP[(ev.key || '').toLowerCase()]; if (!k || ev.ctrlKey || ev.metaKey || ev.altKey || typing(ev.target) || document.querySelector('dialog[open]') || document.body.classList.contains('dim')) return;
    if (ev.repeat && !keys[k]) return;   // a key still held from a game is not a new step
    var arrow = ev.key.length > 1; if (arrow && (!free || document.documentElement.classList.contains('drawer-open'))) return;   // arrows scroll the page (or an open drawer) as usual until you are walking
    if (!free) setFree(true); if (arrow) ev.preventDefault(); keys[k] = 1; kick();
  });
  window.addEventListener('keyup', function (ev) { var k = KEYMAP[(ev.key || '').toLowerCase()]; if (k) { keys[k] = 0; kick(); } });
  window.addEventListener('blur', function () { keys = {}; joy[0] = joy[1] = 0; });
  new MutationObserver(function () { todPause(document.hidden || document.body.classList.contains('dim') || !!playing); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // the moment a game or dialog dims the room
  document.addEventListener('visibilitychange', function () { visible = !document.hidden; todPause(!visible || document.body.classList.contains('dim')); if (visible) { last = performance.now(); kick(); } });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); giveUp('WebGL context lost'); });

