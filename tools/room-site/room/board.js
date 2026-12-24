  // room/board.js: the pinboard's cards while its drawer is open. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* the pinboard's cards while its drawer is open (Room.board(true) from site.js): each card's button (.boardcard, straight after
     the drawer in index.html, so Tab goes from the drawer to the cards) is laid over the card on screen. Its hit area runs to the
     middle of the gap towards the next card and 3 cm past the card's outer edges, never under 44 x 44 px; a card under the
     drawer, off screen or behind furniture has no button. Pointing at a card (or Tab to it) lays a soft grey glow over it, the
     same as the toys' (a thin additive plane just in front of the card, so the pins in front of it stay sharp; about +0.09 in
     screen brightness, after tone mapping, which is what the toys' glow adds to a mid-tone). */
  var boardOpen = false, cardEls = [], cardFx = [], cardHot = -1, drawerBox = null;
  function cardHover(n) {
    if (n === cardHot) return; cardHot = n;
    for (var i = 0; i < cardFx.length; i++) cardFx[i].visible = i === n;
    kick();
  }
  function buildCards() {
    cardEls = $$('.boardcard');
    cardEls.forEach(function (b, n) {
      b.addEventListener('pointerenter', function () { cardHover(n); }); b.addEventListener('pointerleave', function () { if (cardHot === n) cardHover(-1); });
      b.addEventListener('focus', function () { cardHover(n); }); b.addEventListener('blur', function () { if (cardHot === n) cardHover(-1); });
    });
    CARDS.forEach(function (c) {
      var m = new Mesh(new PlaneGeometry(CARD_HW * 2, CARD_HH * 2), new MeshBasicMaterial({ color: new Color(.0085, .0085, .0085), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.rotation.y = Math.PI / 2; m.position.set(c[0] + .0015, c[1], c[2]); m.visible = false; m.renderOrder = 6; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); cardFx.push(m);
    });
  }
  var cq = new Vector3();
  function placeCards() {
    if (!cardEls.length) return;
    var on = boardOpen && ready && !playing && settled, vw = VW, vh = VH;
    for (var n = 0; n < cardEls.length; n++) {
      var b = cardEls[n], c = CARDS[n], show = false, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      if (on) {
        var lowY = c[1] < CARD_MID[0], lowZ = c[2] < CARD_MID[1];
        var ya = lowY ? c[1] - CARD_HH - .03 : CARD_MID[0], yb = lowY ? CARD_MID[0] : c[1] + CARD_HH + .03;
        var za = lowZ ? c[2] - CARD_HW - .03 : CARD_MID[1], zb = lowZ ? CARD_MID[1] : c[2] + CARD_HW + .03, front = true;
        for (var k = 0; k < 4; k++) {
          cq.set(c[0], k < 2 ? ya : yb, k % 2 ? zb : za).project(camera); if (cq.z > 1 || cq.z < -1) { front = false; break; }
          var sx2 = (cq.x * .5 + .5) * vw, sy2 = (1 - (cq.y * .5 + .5)) * vh; x0 = Math.min(x0, sx2); x1 = Math.max(x1, sx2); y0 = Math.min(y0, sy2); y1 = Math.max(y1, sy2);
        }
        cq.set(c[0], c[1], c[2]).project(camera);
        var cx = (cq.x * .5 + .5) * vw, cy = (1 - (cq.y * .5 + .5)) * vh;
        var under = drawerBox && cx > drawerBox.left && cx < drawerBox.right && cy > drawerBox.top && cy < drawerBox.bottom;
        show = front && !under && cx > 8 && cx < vw - 8 && cy > 8 && cy < vh - 8 && inSight(eye, tmp2.set(c[0] + .02, c[1], c[2]));
        if (show) {
          if (x1 - x0 < 44) { x0 = cx - 22; x1 = cx + 22; } if (y1 - y0 < 44) { y0 = cy - 22; y1 = cy + 22; }
          if (drawerBox && drawerBox.width) {   // never under the drawer: cut the side that runs in under it
            if (drawerBox.left > cx) x1 = Math.min(x1, drawerBox.left - 2); else if (drawerBox.top > cy) y1 = Math.min(y1, drawerBox.top - 2);
          }
          var st = 'translate3d(' + x0.toFixed(1) + 'px,' + y0.toFixed(1) + 'px,0)', sz = (x1 - x0).toFixed(1) + ',' + (y1 - y0).toFixed(1);
          if (b.tf !== st) { b.tf = st; b.style.transform = st; }
          if (b.sz !== sz) { b.sz = sz; b.style.width = (x1 - x0).toFixed(1) + 'px'; b.style.height = (y1 - y0).toFixed(1) + 'px'; }
        }
      }
      if (b.shown !== show) { b.shown = show; b.classList.toggle('is-on', show); b.tabIndex = show ? 0 : -1; if (!show && document.activeElement === b) b.blur(); if (!show && cardHot === n) cardHover(-1); }
    }
  }

