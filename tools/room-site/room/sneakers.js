  // room/sneakers.js: the pair of sneakers on the rug, loaded after the first view. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* play/sneakers.js -> assets/js/play-sneakers.js. Not one of the things you can use (no uses[] entry, no dot, not counted as
     found): on the landing page an invisible button over them starts the walk; while walking they are only scenery, without a
     footprint in `solids`, so they never block the way. */
  var shoePlace = null, shoesAsked = false;
  document.addEventListener('room:settled', function () {
    setTimeout(function () {
      if (shoesAsked || !ready) return; shoesAsked = true;
      loadPlay('sneakers').then(function (mod) {
        mod.init({
          T: { Group: Group, Mesh: Mesh, PlaneGeometry: PlaneGeometry, MeshBasicMaterial: MeshBasicMaterial, CanvasTexture: CanvasTexture, Color: Color, Vector3: Vector3 },
          scene: scene, camera: camera, calm: calm, gltf: gltfLoader, kick: function () { dirty = true; kick(); }, lightAt: function (P) { return lightAt(P); },
          // the room's light as numbers: how much day, how much of the lamps, whether the room is lit at all, and the daylight's colour
          now: function () { var d = dayAmt * dayIn; return { day: d, lamps: .5 * on[3] + .5 * on[4], room: on[0], tint: shoeTint.setRGB(1, 1, 1).lerp(uDT.value, d) }; },
          inSight: function (P) { return inSight(camera.position, P); },
          covers: function () { return [].slice.call(document.querySelectorAll('.layer--hero h1, .layer--hero .lede, .layer--hero .eyebrow, .hero__note > .walknote, .walktag, #invitePath path, #dock > *, #chev')).map(function (e) {
              var b = e.getBoundingClientRect(), P = e.parentNode; if (!/\bwalknote\b/.test(e.getAttribute('class')) || e.offsetParent !== P) return b;   // a note still dropping in: where it will lie, not where it is
              var q = P.getBoundingClientRect(), x = q.left + e.offsetLeft, m = getComputedStyle(P).transform, y = q.top + e.offsetTop - 8 - (m && m !== 'none' ? new DOMMatrix(m).m42 : 0); return { left: x, top: y, right: x + e.offsetWidth, bottom: y + 14 + e.offsetHeight, width: e.offsetWidth, height: e.offsetHeight };
            }).filter(function (b) { return b.width && b.height; }); },
          walk: function () { setFree(true); },
          hook: function (f) { hooks.shoes = f; kick(); }, onPlace: function (f) { shoePlace = f; },
          state: function () { return { landing: landing, settled: settled, dim: document.body.classList.contains('dim') || root.classList.contains('drawer-open'), VW: VW, VH: VH }; }
        });
      }, function (e) { if (window.console) console.warn('Mayne\'s Room:', e.message); });
    }, 900);
  });
  var shoeTint = new Color(1, 1, 1);
