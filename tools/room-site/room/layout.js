  // room/layout.js: the room's size, the camera's timeline through the tour, the hotspots, the pinboard cards, furniture footprints. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ the room. 6.7 m wide (x), 5.8 m deep (z), 2.9 m tall. Back wall z=0, left wall x=0. */
  var W = 6.7, D = 5.8;
  /* camera: first person. ONE TIMELINE (p is scroll progress through #film).
     Each row is [p, where you stand, what you look at]. Eye height is about 1.6 m and every position is inside the room. */
  var CAM = [
    [0.00, [5.0, 1.62, 5.3], [1.9, 1.05, .9]],      // the doorway
    [0.06, [4.9, 1.62, 5.15], [1.9, 1.05, .9]],
    [0.20, [2.4, 1.52, 3.25], [1.45, 1.12, .3]],     // the desk
    [0.30, [2.3, 1.52, 3.1], [1.45, 1.12, .3]],
    [0.42, [2.35, 1.5, 2.75], [.1, 1.05, 2.25]],      // the shelf
    [0.52, [2.25, 1.5, 2.85], [.1, 1.05, 2.25]],
    [0.64, [2.45, 1.6, 4.3], [0, 1.85, 3.95]],        // the wall of frames
    [0.74, [2.3, 1.6, 4.35], [0, 1.85, 3.95]],
    [0.86, [3.0, 1.62, 3.8], [3.75, 1.15, .6]],      // the bed and the window
    [1.00, [3.1, 1.62, 3.65], [3.8, 1.15, .6]]
  ];
  var STOPS = [0, .25, .47, .69, .93];
  function camAt(p) {
    for (var i = 1; i < CAM.length; i++) if (p <= CAM[i][0]) {
      var a = CAM[i - 1], b = CAM[i], t = smooth((p - a[0]) / (b[0] - a[0]));
      return [[lerp(a[1][0], b[1][0], t), lerp(a[1][1], b[1][1], t), lerp(a[1][2], b[1][2], t)], [lerp(a[2][0], b[2][0], t), lerp(a[2][1], b[2][1], t), lerp(a[2][2], b[2][2], t)]];
    }
    var l = CAM[CAM.length - 1]; return [l[1], l[2]];
  }

  /* hotspots: name: [x, y, z, stops where it is offered (the last one is its home), viewing distance, (optional) the direction
     to look at it from: [dx, dz] away from the object, for things you see side-on from the tour], (optional) a view of its own.
     x, y, z are replaced by the spot_<name> markers in room.glb once it has loaded. */
  // (optional, last) where opening it looks instead: [x, y, z, distance]. The pinboard opens on a view of the whole board, a
  // little closer than the other objects' (1.3 m), so its four cards are big enough to read and pick beside the drawer.
  var BOARD = [.03, 1.58, 1.05, 1.3];
  var SPOT = {
    monitor: [1.66, 1.225, .33, [0, 1], 1.45], laptop: [2.45, 1.02, .56, [1], 1.05], paper: [.73, .82, .83, [1], .95], lamp: [.92, 1.3, .32, [1], 1.15],
    calendar: [.71, 1.8, .02, [1], 1.35], qr: [2.58, 1.83, .02, [1], 1.35], books: [.3, .72, 2.62, [0, 2], 1.35], diploma: [.05, 1.61, 3.06, [2], 1.1], cap: [.17, 2.0, 2.41, [2], 1.15],
    frames: [.04, 2.05, 4.2, [0], 1.6], f0: [.04, 1.6, 3.72, [3], 1.15], f1: [.04, 1.6, 4.22, [3], 1.15], f2: [.04, 1.6, 4.72, [3], 1.15], f3: [.04, 2.28, 3.97, [3], 1.15], f4: [.04, 2.28, 4.47, [3], 1.15],
    portrait: [3.21, .69, .24, [4], 1.0], phone: [3.2, .52, .49, [4], .95], window: [4.55, 1.92, -.06, [0, 4], 2.0], bag: [3.95, .82, 2.22, [4], 1.2],
    projects: [.03, 1.83, 1.05, [1, 2], 1.3, [1, .22], BOARD]   // the pinboard on the left wall, beside the desk (its dot on the top of the frame, between the top two pins, clear of the shelf stop's note card)
  };
  /* the four cards pinned on the board (red Homework Tracker, blue Crypto, amber This Portfolio, green QR): one object with one
     dot until the Projects drawer is open; then, and only then, each card is a button of its own (index.html .boardcard) laid
     over the card, with a soft grey glow on hover like the toys. Centres from spot_pin1-4 in room.glb (on each card); the cards
     are 40.4 x 23.4 cm, 11.6 cm apart across and 3.8 cm up and down. */
  // where else the board's dot may sit when its own place (spot_projects, the top of the frame) is off screen or under a note:
  // the frame's top left corner, its left edge, its top right corner
  var BOARD_ALT = [[.03, 1.84, 1.45], [.03, 1.58, 1.52], [.03, 1.84, .65]];
  var CARDS = [[.018, 1.715, 1.31], [.018, 1.712, .79], [.018, 1.445, 1.30], [.018, 1.448, .80]], CARD_HW = .202, CARD_HH = .117, CARD_MID = [1.579, 1.05];
  function stationEye(stop) { return camAt(Math.min(1, STOPS[stop] + .03))[0]; }
  function inRoom(e) { e[0] = clamp(e[0], .45, W - .45); e[2] = clamp(e[2], .45, D - .4); return e; }
  function focusPose(key) { // stand a comfortable distance from the object, on the line back to where you were standing
    var s = SPOT[key], a = s[6] || s, se = stationEye(s[3][s[3].length - 1]), dx = s[5] ? s[5][0] : se[0] - a[0], dz = s[5] ? s[5][1] : se[2] - a[2], l = Math.hypot(dx, dz) || 1, d = s[6] ? s[6][3] : s[4];
    if (key === 'projects' && VW / Math.max(1, VH) < .9) d *= 1.35;   // a phone: the whole board fits across the screen, above the drawer
    return [inRoom([a[0] + dx / l * d, clamp(a[1] + .42, 1.18, 1.66), a[2] + dz / l * d]), [a[0], a[1], a[2]]];
  }
  var spots = $$('[data-spot]').map(function (el) { var k = el.getAttribute('data-spot'), s = SPOT[k]; return s ? { el: el, key: k, p: s } : null; }).filter(Boolean);
  var hi = null;   // the hotspot whose dot the pointer is on: its object glows a little
  spots.forEach(function (s) {
    s.el.addEventListener('pointerenter', function () { hi = s.key; kick(); }); s.el.addEventListener('pointerleave', function () { hi = null; kick(); });
    s.el.addEventListener('focus', function () { hi = s.key; kick(); }); s.el.addEventListener('blur', function () { hi = null; kick(); });
  });

  /* furniture footprints [x0, z0, x1, z1] for walking; replaced by the col_* boxes in room.glb */
  var SOLID = [[.45, .12, 2.95, 1.06], [3.5, .06, 5.85, 2.5], [0, 2.0, .34, 3.3], [6.1, 3.75, 6.7, 4.95], [2.99, .12, 3.43, .6], [1.24, 1.42, 1.86, 2.04], [.11, 3.61, .45, 3.95], [3.85, 5.4, 4.15, 5.7], [0, 4.04, .3, 4.9], [2.83, 5.5, 3.07, 5.74], [3.23, 5.3, 3.67, 5.74], [6.0, .15, 6.55, .65], [6.36, 3.11, 6.7, 3.73], [6.43, 2.73, 6.7, 3.13], [.14, 4.98, 1.1, 5.66], [6.05, 5.2, 6.6, 5.62], [6.2, 5.6, 6.5, 5.8]];
  var OCC = [];   // the same boxes in 3D, used to hide dots that furniture is in front of

