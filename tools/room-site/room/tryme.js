  // room/tryme.js: the "Try me" labels. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* "Try me": a small cream label with an amber arrow, floating above the cube, the guitar and the record player while you
     walk (never in the tour: canInteract). The element is a hint (pointer-events none and aria-hidden, so a drag to look can start
     on it and a screen reader hears the chip or the object only), but pressing it starts its toy: pickTry gives each label a
     target of at least 44 x 44 px, whatever size it is drawn at. It shows whenever the toy is on screen, from anywhere in the room (at any
     distance, behind furniture too), until its "Click to play" chip shows (then the chip says it), and not on the landing page,
     during a game, with a drawer open or dimmed.
     It never sits on a chip, a dot, the pet tag or the page's panels (the dots' cover list): it slides sideways or steps up
     over them (a thin stem then runs down to the toy); with no room above it goes under the toy, pointing up, and hides only
     if that is taken too. A toy played this visit loses its label (sessionStorage; if storage fails,
     the label stays). Three elements, made once; moved with transform only, and only when that changes. */
  var TRY = ['cube', 'guitar', 'records'], tryEls = [], triedSet = {}, TRY_W = 70, TRY_H = 42, TRY_HIT = 44, petTagEl = null, tagBox = null;
  function buildTry() {
    var box = chipBox || document.body;
    TRY.forEach(function (k) {
      var U = uses[k]; if (!U) return;
      var el = document.createElement('div'); el.className = 'tryme tryme--' + k; el.setAttribute('aria-hidden', 'true');
      el.innerHTML = '<span class="tryme__in"><span class="tryme__float"><span class="tryme__label">Try me</span><svg class="tryme__arrow" viewBox="0 0 18 13" aria-hidden="true" focusable="false"><path d="M9 12.2 1.2 2.6Q.4 1.2 2 1.2h14q1.6 0 .8 1.4Z"/></svg><span class="tryme__stem"></span></span></span>';
      box.appendChild(el); tryEls.push({ U: U, el: el, shown: false });
      try { if (sessionStorage.getItem('mr-tried-' + k) === '1') triedSet[k] = true; } catch (e) { }
    });
  }
  function markTried(k) {   // only once it is remembered: if storage fails the label keeps showing
    if (TRY.indexOf(k) < 0) return;
    try { sessionStorage.setItem('mr-tried-' + k, '1'); if (sessionStorage.getItem('mr-tried-' + k) === '1') triedSet[k] = true; } catch (e) { }
  }
  // the pet tag's chip and its hint together (the .pettag box itself is only its anchor)
  function tagRect(el) {
    var r = null; el.querySelectorAll('.pettag__chip, .pettag__hint').forEach(function (c) { var b = c.getBoundingClientRect(); if (!b.width || !b.height) return;
      r = r ? { left: Math.min(r.left, b.left), top: Math.min(r.top, b.top), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; });
    return r;
  }
  function tryHit(x0, y0, x1, y1, self, dotR) {   // the top of the first thing the label's box would cover, or null (dotR: room kept round a dot, 20 px)
    var i, c, b, R = dotR || 20;
    for (i = 0; i < chips.length; i++) { c = chips[i]; if (!c.want) continue; var cw = (c.el.offsetWidth || 120) / 2; if (x1 > c.x - cw && x0 < c.x + cw && y1 > c.y - 22 && y0 < c.y + 22) return c.y - 22; }
    for (i = 0; i < spots.length; i++) { var sp = spots[i]; if (!sp.want || !sp.qv) continue; if (x1 > sp.qv[0] - R && x0 < sp.qv[0] + R && y1 > sp.qv[1] - R && y0 < sp.qv[1] + R) return sp.qv[1] - R; }
    if (tagBox && x1 > tagBox.left && x0 < tagBox.right && y1 > tagBox.top && y0 < tagBox.bottom) return tagBox.top;
    if (self !== 'dn' && dnBox && x1 > dnBox[0] - 6 && x0 < dnBox[2] + 6 && y1 > dnBox[1] - 6 && y0 < dnBox[3] + 6) return dnBox[1] - 6;   // the day/night switch (where it was last frame)
    for (i = 0; i < cover.length; i++) { b = cover[i]; if (x1 > b.left - 6 && x0 < b.right + 6 && y1 > b.top - 6 && y0 < b.bottom + 6) return b.top - 6; }
    for (i = 0; i < tryEls.length; i++) { var o = tryEls[i]; if (o === self || !o.want) continue; var ot = o.below ? o.y : o.y - o.h; if (x1 > o.x + o.dx - o.w / 2 && x0 < o.x + o.dx + o.w / 2 && y1 > ot && y0 < ot + o.h) return ot; }
    return null;
  }
  function pickTry(x, y) {   // the toy whose label is under this point (or within its 44 px target)
    for (var i = 0; i < tryEls.length; i++) {
      var T = tryEls[i]; if (!T.shown || !canUse(T.U)) continue;
      var cx = T.x + T.dx, cy = T.below ? T.y + T.h / 2 : T.y - T.h / 2;
      if (Math.abs(x - cx) <= Math.max(T.w, TRY_HIT) / 2 && Math.abs(y - cy) <= Math.max(T.h, TRY_HIT) / 2) return T.U;
    }
    return null;
  }
  // the labels' and the pet tag's size on screen: a little smaller far away, and never large when you walk right up to one
  function labelScale(d) { return Math.round(clamp(1 - d * .04, .7, .9) * 20) / 20; }
  function placeTry() {
    if (!tryEls.length) return;
    var base = canInteract() && ready && settled && !landing && !playing && !focus && !boardOpen && !document.body.classList.contains('dim') && !root.classList.contains('drawer-open'), i;
    for (i = 0; i < tryEls.length; i++) tryEls[i].want = false;   // each label keeps off the ones placed before it this frame
    for (i = 0; i < tryEls.length; i++) {
      var T = tryEls[i], U = T.U, show = false;
      if (base && !triedSet[U.key]) {
        tmp.copy(U.peak || U.top).project(camera);
        var od = Math.hypot(U.center.x - eye.x, U.center.y - eye.y, U.center.z - eye.z), mine = false;
        for (var j0 = 0; j0 < chips.length; j0++) if (chips[j0].U === U && chips[j0].want) mine = true;   // its "Click to play" is up: that says it now
        show = tmp.z < 1 && tmp.z > -1 && Math.abs(tmp.x) < .92 && Math.abs(tmp.y) < .9 && !mine;   // on screen, from anywhere in the room
        if (show) {
          var k = labelScale(od), x = (tmp.x * .5 + .5) * VW, y = (1 - (tmp.y * .5 + .5)) * VH - 16;   // the arrow's tip, ~16 px above the object's top
          var w = TRY_W * k, h = TRY_H * k, y0 = y, sl = Math.round(w * .4), DX = [0, sl, -sl], got = null;
          // at each height the pill tries straight above, then slid sideways (up to ~40% of its width, the arrow stays over the
          // toy); if all three would cover something it steps up past the lowest thing in the way and tries again
          for (var pass = 0; pass < 8 && !got; pass++) {
            var low = null;
            for (var q = 0; q < 3; q++) { var t = tryHit(x + DX[q] - w / 2, y - h, x + DX[q] + w / 2, y, T); if (t === null) { got = DX[q]; break; } if (low === null || t > low) low = t; }
            if (got === null) y = low - 4;
          }
          // lifted, a thin amber stem runs from the arrow down to where it would have been, so it still points at its toy (a far
          // toy is small and often has a dot or two just above it); lifted further than that, or off the top, it waits
          var below = false;
          if (got === null || y - h < 64 || y0 - y > 94 * k) {
            // no room above (dots over a far toy, a note, the top of the screen): under the toy instead, the arrow pointing up
            var py = y0 + 16; tmp.copy(U.center).project(camera); var cy = (1 - (tmp.y * .5 + .5)) * VH;
            y = cy + Math.max(10, cy - py) + 8; got = null;   // the toy's bottom, about as far under its middle as its top is over it
            for (q = 0; q < 3 && got === null; q++) if (tryHit(x + DX[q] - w / 2, y, x + DX[q] + w / 2, y + h, T) === null) got = DX[q];
            if (got === null || y + h > VH - 8) show = false; else below = true;
          }
          if (show) { T.x = x; T.y = y; T.w = w; T.h = h; T.k = k; T.dx = got; T.stem = below ? 0 : Math.round(y0 - y); T.below = below; }
        }
      }
      T.want = show;
    }
    for (i = 0; i < tryEls.length; i++) {
      T = tryEls[i];
      if (T.want) {
        var tf = 'translate3d(' + T.x.toFixed(1) + 'px,' + T.y.toFixed(1) + 'px,0)'; if (T.tf !== tf) { T.tf = tf; T.el.style.transform = tf; }
        if (T.kk !== T.k) { T.kk = T.k; T.el.style.setProperty('--k', T.k); }
        if (T.dd !== T.dx) { T.dd = T.dx; T.el.style.setProperty('--dx', (T.dx / T.k).toFixed(1) + 'px'); }   // inside the scaled box, so unscaled
        if (T.bb !== T.below) { T.bb = T.below; T.el.classList.toggle('is-below', T.below); }
        var st = T.stem > 2 ? T.stem : 0; if (T.ss !== st) { T.ss = st; T.el.style.setProperty('--stem', (st / T.k).toFixed(1) + 'px'); }
      }
      if (T.shown !== T.want) { T.shown = T.want; T.el.classList.toggle('is-on', T.want); }
    }
  }
