  // room/light-at.js: sunlight colour and the light at a point for things with no baked light (the pet, the cube). A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ light for the sun patch and for things with no baked light
     Colour temperatures (research, tmp/reports): the sun ~2200 K just over the horizon, ~3500 K at golden hour, ~5500 K
     high; clear skylight ~7000 K and up. Kelvin -> RGB is Tanner Helland's fit, as three.js's ColorUtils.setKelvin. */
  var SUN_K = +((q.match(/[?&]sun=([\d.]+)/) || [0, 8])[1]);   // the sun patch's strength (?sun=0 turns it off)
  var sunCol = new Color(1, 1, 1), sunAmt = 0, golden = 0, kTmp = new Color();
  function kelvin(k, out) {   // a colour temperature as a linear colour of luminance 1
    var t = k / 100, r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -.1332047592), g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -.0755148492), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    out.setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, SRGBColorSpace);
    return out.multiplyScalar(1 / Math.max(1e-4, .2126 * out.r + .7152 * out.g + .0722 * out.b));
  }
  function sunLight() {
    var S = sky.material.uniforms.uSun.value, e = S.y;   // the sun's height: sin of its elevation
    kelvin(lerp(2200, 5600, sstep(.05, .7, e)), sunCol);
    sunAmt = dayAmt * sstep(.03, .2, e);
    golden = dayAmt * (1 - sstep(.12, .5, e));   // low sun: the skylight that comes in warms too
    uSunD.value.set(S.x, S.y, S.z, sunAmt * SUN_K); uSunC.value.copy(sunCol);
    uDT.value.setRGB(1, 1, 1).lerp(kelvin(3400, kTmp), golden * .45);
  }
  function sunThrough(P) {   // the same test as the shader's (mrSun), on the CPU, without the soft edge: 1 when P is in the sun patch
    var L = uSunD.value; if (sunAmt < .001 || L.z > -.02 || P.z < -.06) return 0;
    var t = (-.085 - P.z) / L.z, qx = P.x + L.x * t, qy = P.y + L.y * t;
    if (qx < 3.84 || qx > 5.26 || (qx > 4.53 && qx < 4.57) || qy < 1.35 || qy > 2.5) return 0;
    var B = [[3.43, 0, -.1, 5.94, 1.08, .2], [3.43, 0, .2, 5.94, .56, 2.9], [2.99, 0, .12, 3.43, .55, .6]], d = [L.x, L.y, L.z], o = [P.x, P.y, P.z];
    for (var i = 0; i < B.length; i++) {
      var t0 = -Infinity, t1 = Infinity;
      for (var a = 0; a < 3; a++) { var dd = Math.abs(d[a]) < 1e-5 ? 1e-5 : d[a], u0 = (B[i][a] - o[a]) / dd, u1 = (B[i][a + 3] - o[a]) / dd; t0 = Math.max(t0, Math.min(u0, u1)); t1 = Math.min(t1, Math.max(u0, u1)); }
      if (t1 > Math.max(t0, .02) && t0 < t) return 0;
    }
    return 1;
  }
  /* how bright the room is for things with no baked light: the lamps, crossfading to daylight. By day the camera's exposure
     halves (refreshLights) while the baked light on the bed, under the window, grows far more, so daylight has to count for more
     than the lamps do; at a flat 1.15 the pet went dark at noon. DAYL: daylight at the bed, daylight at the desk, set so
     the pet keeps the same brightness against the duvet all day (tools/checks/measure/pet-bright.mjs). ?dayl=bed,desk */
  var DAYL = (/[?&]dayl=([\d.]+),([\d.]+)/.exec(q) || [0, 7, 2.4]).slice(1).map(Number);
  function lightLevel(day) { var d = dayAmt * dayIn; return clamp((.18 + .6 * on[2] + .35 * on[3]) * (1 - d) + day * d, .15, 14); }
  /* the light at a point, for things with no baked light (the pet, the cube): which way it mostly comes from (world, unit),
     its colour (luminance ~1: how bright stays the job of light()), the fill from above and from below, and whether the sun
     falls on it. Built from the same weights as the lightmaps, so it always agrees with the room: the window's cool
     skylight by day (and the sun if it reaches the point), the lamps' warm light at night, the desk lamp, a little moonlight. */
  var LAMP_AT = [4.0, 2.4, 5.55], DESK_AT = [.75, 1.25, .47], WIN_AT = [4.55, 1.92, -.08];
  var SKY_C = new Color(), LAMP_C = new Color(), DESK_C = new Color(), MOON_C = new Color(.62, .7, .9), WHITE_C = new Color(1, 1, 1);
  kelvin(7000, SKY_C); kelvin(2700, LAMP_C); kelvin(3000, DESK_C);
  function lightAt(P) {
    var day = uW.value.w, lamps = uW.value.y * (1 - DAY_PRACTICAL * day), desk = uW.value.z, moon = uW.value.x * (1 - day), sun = sunThrough(P) * sunAmt;
    var parts = [[day * 1.0, WIN_AT, SKY_C], [lamps * .9, LAMP_AT, LAMP_C], [desk * .3, DESK_AT, DESK_C], [moon * .2, WIN_AT, MOON_C]];
    var dir = new Vector3(), col = new Color(0, 0, 0), sum = 0, v = new Vector3();
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i][0]; if (w < 1e-4) continue; var A = parts[i][1];
      v.set(A[0] - P.x, A[1] - P.y, A[2] - P.z).normalize(); dir.addScaledVector(v, w); col.r += parts[i][2].r * w; col.g += parts[i][2].g * w; col.b += parts[i][2].b * w; sum += w;
    }
    if (sun > 0) { var ws = sun * 2.2, S = uSunD.value; dir.addScaledVector(v.set(S.x, S.y, S.z), ws); col.r += sunCol.r * ws; col.g += sunCol.g * ws; col.b += sunCol.b * ws; sum += ws; }
    if (sum < 1e-4) { dir.set(-.35, .8, .5); col.setRGB(1, .9, .78); sum = 1; } else col.multiplyScalar(1 / sum).lerp(WHITE_C, .6);   // a tint, not the full colour of the light
    dir.normalize(); if (dir.y < .25) { dir.y = .25; dir.normalize(); }   // never from below the bed
    var dw = clamp(day, 0, 1);
    return { dir: dir, color: col, up: new Color(.46, .44, .42).lerp(new Color(.42, .46, .52), dw), down: new Color(.2, .17, .14).lerp(new Color(.24, .22, .2), dw),
      sun: sun, day: dw, boost: 1 + .45 * sun };   // boost: how much brighter than light() a sunlit point is
  }

