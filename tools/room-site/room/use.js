  // room/use.js: things you can use: the closet doors, the Rubik's cube, the guitar, the record player. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ things you can use: the closet doors, the Rubik's cube, the guitar.
     Each is its own node in room.glb with its own materials (so only it lights up when you point at it). You point at it
     (within about 1.8 m when walking) and click, tap or press Enter. Hit tests run on pointer moves and clicks, and while
     the camera moves at most every 150 ms, never every frame. All of it only while you walk around (canInteract in
     room/pointing.js). While a game is open every walking control is off; leaving it puts them back. */
  var USE_NODES = { closet_door_L: 'doorL', closet_door_L_in: 'doorL', closet_door_R: 'doorR', closet_door_R_in: 'doorR', rubik: 'cube', guitar: 'guitar',
    record_player: 'records', record_player_platter: 'records', record_player_disc: 'records', record_player_label: 'records', record_player_arm: 'records', records: 'records',   // records: the turntable and the crate of records beside it
    projects: 'board' };   // the pinboard: pointing at it glows it grey like the toys, and clicking it opens its drawer (the same as its dot)
  var USE_RANGE = 3.0, TOUR_RANGE = 6.5, HIT_PX = { touch: 34, mouse: 22 }, useMats = {}, uses = {}, useList = [], hoverU = null, playing = null, hooks = {}, playView = null, playDim = 0, playDimTo = 0;
  var ray = new Raycaster(), ndc = new Vector2(), ptr = null, ptrDown = null, lastPick = 0;
  var dimMat = new ShaderMaterial({   // the room dims behind a game: a full-screen quad drawn after the room and before the game's own objects
    depthTest: false, depthWrite: false, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uA: { value: 0 } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float uA; void main() { gl_FragColor = vec4(.035, .028, .022, uA); }'
  });
  var dimQuad = new Mesh(new PlaneGeometry(2, 2), dimMat); dimQuad.frustumCulled = false; dimQuad.renderOrder = 15; dimQuad.visible = false; scene.add(dimQuad);
  var DOOR_MAX = 105 * Math.PI / 180;   // both doors clear at 110 degrees (checked after the walkway move, which put the guitar and the amp beside the closet): the left door's edge reaches x 5.55, z 3.57 and never passes its hinge line (x 6.09), and the amp and guitar stand behind that line (x 6.36 and up); the right door stops 7 cm short of the sneaker boxes. The floor lamp, hamper and ball are by the room door now.
  function setupUse() {
    var node = function (n) { var o = model.getObjectByName(n); if (o) { o.matrixAutoUpdate = true; } return o; };
    ['L', 'R'].forEach(function (k) {
      var d = node('closet_door_' + k), inn = node('closet_door_' + k + '_in'); if (!d) return;
      var hp = new Vector3(); d.getWorldPosition(hp);
      var bb = new Box3().setFromObject(d), far = new Vector3(hp.x, 0, Math.abs(bb.min.z - hp.z) > Math.abs(bb.max.z - hp.z) ? bb.min.z : bb.max.z);   // the free edge, across the wardrobe front
      var len = Math.hypot(far.x - hp.x, far.z - hp.z) || .575, a0 = Math.atan2(far.x - hp.x, far.z - hp.z);
      // which way is open: out into the room (towards -x, away from the wardrobe at the right wall)
      var sign = Math.sin(a0 + .5) < Math.sin(a0) ? 1 : -1;
      uses['door' + k] = { key: 'door' + k, kind: 'door', node: d, inn: inn, hinge: [hp.x, hp.z], len: len, a0: a0, sign: sign, a: 0, from: 0, to: 0, t: 1, dur: 1, open: false, meshes: [] };
    });
    var cube = node('rubik'), gtr = node('guitar'), brd = model.getObjectByName('projects');
    if (brd) uses.board = { key: 'board', kind: 'board', node: brd, meshes: [] };
    if (cube) uses.cube = { key: 'cube', kind: 'cube', node: cube, meshes: [] };
    if (gtr) uses.guitar = { key: 'guitar', kind: 'guitar', node: gtr, meshes: [] };
    var rp = node('record_player');
    if (rp) {   // the record player: a still plinth and four parts that move (each turns about its own pivot), and the crate of records beside it
      var parts = {}; ['platter', 'disc', 'label', 'arm'].forEach(function (n) { parts[n] = node('record_player_' + n); });
      uses.records = { key: 'records', kind: 'records', node: rp, parts: parts, also: [parts.platter, parts.disc, parts.label, parts.arm, model.getObjectByName('records')], meshes: [] };
    }
    for (var k in uses) {
      var U = uses[k];
      [U.node, U.inn].concat(U.also || []).forEach(function (n) { if (n) n.traverse(function (m) { if (m.isMesh) U.meshes.push(m); }); });
      U.mats = useMats[k] || []; var bx = new Box3().setFromObject(U.node); if (U.parts) for (var pn in U.parts) if (U.parts[pn]) bx.expandByObject(U.parts[pn]);   // the record player's middle: the turntable, not the crate
      U.center = bx.getCenter(new Vector3()); U.top = U.center.clone(); U.top.y = bx.max.y - Math.min(.08, (bx.max.y - bx.min.y) * .15);
      U.peak = U.center.clone(); U.peak.y = bx.max.y;   // the very top of its box: where a "Try me" arrow points
      U.rest = { p: U.node.position.clone(), q: U.node.quaternion.clone() };
      useList.push(U);
    }
    closetInside = model.getObjectByName('closet_interior') || model.getObjectByName('closet_static'); closetFront = model.getObjectByName('closet_front');
    doorVis();
    buildChips(); buildCards(); buildTry(); buildDN();
  }
  var closetInside = null, closetFront = null;
  function doorVis() {   // the inside of the closet is drawn only while a door is open; the panel behind the doors only while both are shut
    var open = (uses.doorL && uses.doorL.a > .001) || (uses.doorR && uses.doorR.a > .001);
    if (closetInside) closetInside.visible = !!open; if (closetFront) closetFront.visible = !open;
    ['doorL', 'doorR'].forEach(function (k) { var d = uses[k]; if (d && d.inn) d.inn.visible = d.a > .001; });
  }
  function doorTip(d, a) { var b = d.a0 + d.sign * a; return [d.hinge[0] + Math.sin(b) * d.len, d.hinge[1] + Math.cos(b) * d.len]; }
  function segDist(px, pz, ax, az, bx, bz) { var vx = bx - ax, vz = bz - az, t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1), 0, 1), cx = ax + vx * t, cz = az + vz * t; return [Math.hypot(px - cx, pz - cz), cx, cz]; }
  function doorHits(d, a) {   // would the door at angle a touch the visitor? (door thickness and handle: 4 cm)
    if (!free || !cur) return false; var t = doorTip(d, a); return segDist(fpos[0], fpos[2], d.hinge[0], d.hinge[1], t[0], t[1])[0] < BODY + .04;
  }
  var OPEN_DUR = .72, SHUT_DUR = .62;
  function easeOpen(t) { var u = t - 1; return calm ? 1 - Math.pow(1 - t, 3) : 1 + 2 * u * u * u + u * u; }   // a swing that runs ~4 degrees past and settles back
  function easeShut(t) { if (calm) return t * t * (3 - 2 * t); if (t < .86) { var v = t / .86; return v * v * (3 - 2 * v); } return 1 - .015 * Math.sin(Math.PI * (t - .86) / .14); }   // swings shut, bumps the frame and rests
  function toggleDoor(d) {
    var want = !d.open, to = want ? DOOR_MAX : 0;
    if (want && !lazyDone) {   // its lightmaps are still on the way: open as soon as they are here
      if (d.wait) return true; d.wait = true;
      Promise.race([loadLazy(), new Promise(function (r) { setTimeout(r, 1500); })]).then(function () { d.wait = false; if (!d.open && canUse(d)) toggleDoor(d); });
      return true;
    }
    if (want) {   // never trap the visitor: if you stand in the door's way it opens only as far as it can, or not at all
      var lim = to * 1.045, reach = -1; for (var a = d.a; ; a = Math.min(lim, a + .02)) { if (doorHits(d, a)) break; reach = a; if (a >= lim) break; }   // the swing runs ~4.5% past before it settles
      if (reach < lim) to = Math.max(0, (reach - .05) / 1.045);
      if (to < .35) { d.to = d.a; return false; }   // not even 20 degrees: it stays shut
    }
    d.open = want; d.from = d.a; d.to = to; d.t = 0; d.dur = calm ? .25 : (want ? OPEN_DUR : SHUT_DUR);
    creak(want); kick(); return true;
  }
  function shutDoors() { ['doorL', 'doorR'].forEach(function (k) { var d = uses[k]; if (d && d.open) toggleDoor(d); }); }   // leaving walk mode
  function doorStep(dt) {
    var moving = false;
    for (var k in uses) {
      var d = uses[k]; if (d.kind !== 'door' || d.t >= 1) continue;
      d.t = Math.min(1, d.t + dt / d.dur); var e = d.to > d.from ? easeOpen(d.t) : easeShut(d.t), a = Math.max(0, d.from + (d.to - d.from) * e);
      if (doorHits(d, a) && a > d.a) { d.t = 1; d.to = d.a; d.open = d.a > .35; }   // someone stepped into its way: it stops there
      else d.a = a;
      d.node.rotation.y = d.sign * d.a; if (d.inn) d.inn.rotation.y = d.sign * d.a;
      moving = true;
    }
    if (moving) doorVis();
    return moving;
  }
  function doorCollide(q) {   // an open door is a wall you walk round
    for (var k in uses) {
      var d = uses[k]; if (d.kind !== 'door' || d.a < .03) continue;
      var t = doorTip(d, d.a), r = segDist(q[0], q[2], d.hinge[0], d.hinge[1], t[0], t[1]), m = BODY + .02;
      if (r[0] < m) { if (r[0] > 1e-6) { q[0] = r[1] + (q[0] - r[1]) / r[0] * m; q[2] = r[2] + (q[2] - r[2]) / r[0] * m; } else { q[0] -= m; } }
    }
  }

