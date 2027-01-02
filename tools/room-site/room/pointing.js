  // room/pointing.js: what is under the pointer, within reach and not behind furniture. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* pointing: what is under the pointer (or the middle of the screen), within reach, and not behind furniture */
  /* the one rule for playing with things: only in walk mode. The cube, the guitar, the record player, the closet doors and the pet
     do nothing during the tour. The pinboard is not a toy: it is its hotspot's target (the same as its dot), so it answers in both.
     Everything asks canUse, and so this: a click, a tap, a press, Enter, the pointer's glow, the chips and the pet's tag. */
  function canInteract(U) { return free || (!!U && U.kind === 'board'); }
  function canUse(U) {
    if (!canInteract(U)) return false;
    if (!ready || playing || landing || document.body.classList.contains('dim') || document.querySelector('dialog[open]')) return false;
    if (U.kind === 'door') return !focus;
    if (U.kind === 'board') return !focus && !boardOpen;   // the pinboard: from the tour too, until its drawer is open (then its cards are the targets)
    if (U.kind === 'pets') return settled && !focus && !boardOpen && !!U.meshes.length;   // the pet on the bed
    return !focus;
  }
  function pickAt(x, y) {
    if (!useList.length || !cur) return null;
    var L = pickTry(x, y); if (L) return L;   // a "Try me" label is drawn on top of the room: a press on it is a press on its toy, from any distance
    ndc.set(x / VW * 2 - 1, -(y / VH) * 2 + 1); ray.setFromCamera(ndc, camera);
    var best = null;
    for (var i = 0; i < useList.length; i++) {
      var U = useList[i]; if (!canUse(U)) continue;
      var hit = ray.intersectObjects(U.meshes, false)[0]; if (hit && (!best || hit.distance < best.d)) best = { U: U, d: hit.distance, p: hit.point };
    }
    if (!best || best.d > (best.U.range || (free ? USE_RANGE : TOUR_RANGE))) return pickNear(x, y);
    var o = camera.position, dv = [best.p.x - o.x, best.p.y - o.y, best.p.z - o.z], l = Math.hypot(dv[0], dv[1], dv[2]) || 1;
    if (blocked([o.x, o.y, o.z], [dv[0] / l, dv[1] / l, dv[2] / l], l - .05, [best.p.x, best.p.y, best.p.z])) return pickNear(x, y);
    return best.U;
  }
  // the cube and the guitar are small on a phone: a press near one counts (a circle of HIT_PX around it, so at least 44 x 44 px for a finger)
  function pickNear(x, y, kind) {
    var rad = HIT_PX[kind || (touchNow ? 'touch' : 'mouse')], best = null, bd = rad, o = camera.position;
    for (var i = 0; i < useList.length; i++) {
      var U = useList[i]; if (U.kind === 'door' || U.kind === 'board' || !U.center || !canUse(U)) continue;
      tmp.copy(U.center).project(camera); if (tmp.z > 1 || tmp.z < -1) continue;
      var d = Math.hypot((tmp.x * .5 + .5) * VW - x, (1 - (tmp.y * .5 + .5)) * VH - y); if (d >= bd) continue;
      var dv = [U.center.x - o.x, U.center.y - o.y, U.center.z - o.z], l = Math.hypot(dv[0], dv[1], dv[2]) || 1;
      if (l > (U.range || (free ? USE_RANGE : TOUR_RANGE)) || (l > .5 && !inSight(o, U.center) && !inSight(o, U.top))) continue;
      best = U; bd = d;
    }
    return best;
  }
  function inSight(o, P) { if (!P) return false; var dx = P.x - o.x, dy = P.y - o.y, dz = P.z - o.z, l = Math.hypot(dx, dy, dz) || 1; return l < .5 || !blocked([o.x, o.y, o.z], [dx / l, dy / l, dz / l], l - .3, [P.x, P.y, P.z]); }
  var touchNow = false, pressT = 0;
  function setHover(U) {
    if (U === hoverU) return;
    if (hoverU) { hoverU.mats.forEach(function (m) { m.userData.uHi.value = 0; }); if (hoverU.onHover) hoverU.onHover(false); }
    if (U && U.kind === 'door') loadLazy();
    hoverU = U; if (U) { U.mats.forEach(function (m) { m.userData.uHi.value = -2.2; }); if (U.onHover) U.onHover(true); }   // a soft grey glow (the hotspots glow warm)
    if (chips) chips.forEach(function (c) { c.el.classList.toggle('is-hot', c.U === U); });
    root.classList.toggle('room-hover', !!U); kick();
  }
  function onRoom(el) {   // is the pointer over the room itself (not a button, card or panel)?
    return !!el && !(el.closest && el.closest('a, button, input, select, textarea, label, summary, dialog, [role="button"], [contenteditable], .drawer, .dock, .steps, .chev, .hud, .stick, .after, .nav, nav, header, footer, .toast, .playui, .playchip, .note__card, .layer__copy'));
  }
  function repick() { if (ptr) setHover(onRoom(document.elementFromPoint(ptr[0], ptr[1])) ? pickAt(ptr[0], ptr[1]) : null); }
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return; ptr = [e.clientX, e.clientY];
    if (!ptrDown || !e.buttons || Math.hypot(e.clientX - ptrDown[0], e.clientY - ptrDown[1]) < 6) setHover(onRoom(e.target) ? pickAt(e.clientX, e.clientY) : null); else setHover(null);
  }, { passive: true });   // a move with no button held is never a drag (ptrDown can outlive a press whose click a button stopped)
  window.addEventListener('pointerdown', function (e) {
    ptrDown = [e.clientX, e.clientY, performance.now()]; touchNow = e.pointerType === 'touch';
    if (touchNow) { clearTimeout(pressT); setHover(onRoom(e.target) ? pickAt(e.clientX, e.clientY) : null); }   // a finger on something you can use: it lights up while pressed
  }, { passive: true, capture: true });
  window.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch' && ptrDown && hoverU && Math.hypot(e.clientX - ptrDown[0], e.clientY - ptrDown[1]) > 8) setHover(null); }, { passive: true, capture: true });   // a drag to look: not a press
  var unpress = function (e) { if (e.pointerType === 'touch') { clearTimeout(pressT); pressT = setTimeout(function () { setHover(null); }, 260); } };
  window.addEventListener('pointerup', unpress, { passive: true, capture: true }); window.addEventListener('pointercancel', unpress, { passive: true, capture: true });
  document.addEventListener('click', function (e) {
    var d = ptrDown; ptrDown = null;
    if (!onRoom(e.target) || (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 8)) return;   // a drag to look around is not a click
    var U = pickAt(e.clientX, e.clientY); if (U) { use(U); e.preventDefault(); }
  });
  function use(U) {
    if (!U || !canUse(U)) return false;
    if (U.kind === 'door') return toggleDoor(U);
    if (U.kind === 'board') { var bs = $('.spot[data-spot="projects"]'); if (!bs) return false; setHover(null); bs.click(); return true; }   // site.js opens the Projects drawer, as from its dot
    startPlay(U); return true;
  }

