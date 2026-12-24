  // room/chips.js: the "Click to play" labels on the toys. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* small labels on the objects, which are buttons (Tab reaches them): "Click to play" on the cube and the guitar when you are near
     (walking), "Click to open" / "Click to close" on the closet doors ("Tap" on a touch screen). Clicking the object itself does the same. */
  var chipBox = null, chips = [];
  function buildChips() {
    chipBox = document.createElement('div'); chipBox.className = 'plays';
    var hud = document.getElementById('hud');   // in the tab order straight after the walk bar ("Back to the tour"), not after the whole page
    if (hud && hud.parentNode) hud.parentNode.insertBefore(chipBox, hud.nextSibling); else document.body.appendChild(chipBox);
    var verb = window.__handheld ? 'Tap' : 'Click';   // by the kind of device (index.html): a touchscreen PC still says Click
    useList.forEach(function (U) {
      if (U.kind === 'board' || U.kind === 'pets') return;   // the board has its hotspot dot instead of a chip, the pet its name tag
      var b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1;
      if (U.kind === 'door') { b.className = 'playchip playchip--door'; b.innerHTML = '<span aria-hidden="true">' + verb + ' to open</span>'; b.setAttribute('aria-label', 'Open the closet, ' + (U.key === 'doorL' ? 'left' : 'right') + ' door'); b.verb = verb; }
      else { b.className = 'playchip'; b.innerHTML = '<span aria-hidden="true">' + verb + ' to play</span>'; b.setAttribute('aria-label', U.kind === 'cube' ? 'Play with the Rubik’s cube' : U.kind === 'records' ? 'Play the record player' : 'Play the guitar'); }
      b.addEventListener('click', function (e) { e.stopPropagation(); use(U); });
      b.addEventListener('focus', function () { setHover(U); }); b.addEventListener('blur', function () { if (hoverU === U) setHover(null); });
      chipBox.appendChild(b); chips.push({ U: U, el: b, shown: false });
    });
  }
  function placeChips() {
    if (!chips.length) return;
    var vw = VW, vh = VH;
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i], U = c.U, show = false, P = U.kind === 'door' ? doorMid(U) : U.center;
      if (canUse(U) && settled) {
        tmp.copy(P).project(camera);
        var on = tmp.z < 1 && tmp.z > -1 && Math.abs(tmp.x) < .92 && Math.abs(tmp.y) < .9, dx = P.x - eye.x, dy = P.y - eye.y, dz = P.z - eye.z, od = Math.hypot(dx, dy, dz);
        show = on && od < (free ? USE_RANGE + .15 : TOUR_RANGE) && (od < .5 || inSight(eye, P) || (U.top && inSight(eye, U.top)));   // its middle or its top in view (the guitar's middle hides behind the bed from some places)
        if (U.kind !== 'door' && !free) show = false;
        if (show) { c.x = (tmp.x * .5 + .5) * vw; c.y = (1 - (tmp.y * .5 + .5)) * vh - (U.kind === 'door' ? 0 : 40); c.od = od; }
      }
      c.want = show;
      if (U.kind === 'door' && c.open !== U.open) { c.open = U.open; c.el.setAttribute('aria-label', (U.open ? 'Close' : 'Open') + ' the closet, ' + (U.key === 'doorL' ? 'left' : 'right') + ' door'); c.el.firstChild.textContent = c.el.verb + ' to ' + (U.open ? 'close' : 'open'); }   // only when it changes, not every frame
    }
    // chips that would overlap (the guitar stands beside the closet and near the record player): the door chips stay on their doors,
    // and each toy's chip, nearest first, moves up above any chip it would cover, so they stack
    var placed = chips.filter(function (c) { return c.want && c.U.kind === 'door'; });
    var on2 = chips.filter(function (c) { return c.want && c.U.kind !== 'door'; }).sort(function (a, b) { return a.od - b.od; });
    for (i = 0; i < on2.length; i++) {
      var B2 = on2[i], wB = B2.el.offsetWidth || 120;
      for (var pass = 0; pass < 4; pass++) {
        var hit = null;
        for (var j = 0; j < placed.length; j++) { var A2 = placed[j], wA = A2.el.offsetWidth || 120; if (Math.abs(A2.x - B2.x) < (wA + wB) / 2 + 6 && Math.abs(A2.y - B2.y) < 44) hit = A2; }
        if (!hit) break; B2.y = hit.y - 46;
      }
      placed.push(B2);
    }
    for (i = 0; i < chips.length; i++) {
      c = chips[i]; var show2 = c.want;
      if (show2) { var ctf = 'translate3d(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px,0)'; if (c.tf !== ctf) { c.tf = ctf; c.el.style.transform = ctf; } }   // written only when it moves
      if (show2 !== c.shown) { c.shown = show2; c.el.classList.toggle('is-on', show2); c.el.tabIndex = show2 ? 0 : -1; if (!show2 && document.activeElement === c.el) c.el.blur(); }
      if (refocus && refocus.c === c && show2) { if (performance.now() < refocus.until && (!document.activeElement || document.activeElement === document.body)) c.el.focus({ preventScroll: true }); refocus = null; }
    }
  }
