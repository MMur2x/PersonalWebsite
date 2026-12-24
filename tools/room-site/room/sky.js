  // room/sky.js: the sky outside the window, the vignette pass, the time outside. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ the sky outside the window: follows the visitor's clock */
  var sky = new Mesh(new SphereGeometry(1000, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { uDay: { value: 0 }, uDusk: { value: 0 }, uSun: { value: new Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: 'uniform float uDay; uniform float uDusk; uniform vec3 uSun; varying vec3 vD;\n' +
      'float h(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
      'void main() { float y = clamp(vD.y, -.2, 1.0);\n' +
      ' vec3 night = mix(vec3(.018, .025, .06), vec3(.004, .006, .02), smoothstep(0., .6, y));\n' +
      ' vec3 day = mix(vec3(.62, .74, .9), vec3(.22, .42, .78), smoothstep(0., .7, y));\n' +
      ' vec3 dusk = mix(vec3(1.0, .5, .25), vec3(.3, .25, .45), smoothstep(-.05, .45, y));\n' +
      ' vec3 c = mix(night, day, uDay); c = mix(c, dusk, uDusk * .75 * (1. - smoothstep(.2, .7, y)));\n' +
      ' float s = pow(max(dot(vD, uSun), 0.), 600.) * 30. + pow(max(dot(vD, uSun), 0.), 8.) * .25; c += vec3(1., .85, .6) * s * max(uDay, uDusk);\n' +
      ' vec3 g = floor(vD * 260.); float st = step(.9965, h(g)) * (1. - uDay) * smoothstep(.02, .2, y); c += st * (.5 + .5 * h(g + 3.1));\n' +
      ' gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
  }));
  sky.renderOrder = 10; sky.frustumCulled = false; scene.add(sky);   // drawn after the room, so only the pixels seen through the window pay for it

  /* the vignette (.shade) and the hero's reading scrim (.layer--hero::before), drawn as the last pass of the frame. As two
     full-screen CSS layers over the canvas the compositor blended them on every frame: ~3 ms a frame on Intel Iris Xe.
     Same gradients as in site.css (premultiplied, in display space, like CSS); the CSS copies stay for no-WebGL visitors. */
  var shadeMat = new ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uMob: { value: 0 }, uScrim: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float uMob; uniform float uScrim; varying vec2 vUv;' +
      ' vec4 pm(vec3 c, float a) { return vec4(c * a, a); } vec4 over(vec4 t, vec4 b) { return t + b * (1. - t.a); }' +
      ' void main() { float x = vUv.x, y = 1. - vUv.y; vec3 N = vec3(12., 10., 8.) / 255.; vec4 c;' +
      '  if (uMob < .5) {' +
      '   c = pm(N, .5 * clamp(1. - y / .14, 0., 1.));' +
      '   float d = length(vec2((x - .5) / 1.2, (y - .45) / .9)); c = over(pm(vec3(6., 5., 4.) / 255., .5 * clamp((d - .58) / .42, 0., 1.)), c);' +
      '   float u = x / .55; if (u < 1.) c = over(pm(N, uScrim * (u < .6 ? mix(.62, .38, u / .6) : mix(.38, 0., (u - .6) / .4))), c);' +
      '  } else {' +
      '   c = pm(N, y < .14 ? .5 * (1. - y / .14) : y < .5 ? 0. : .6 * clamp((y - .5) / .3, 0., 1.));' +
      '   float v = (y - .38) / .62; if (v > 0.) c = over(pm(N, uScrim * .7 * clamp(v / .3, 0., 1.)), c);' +
      '  }' +
      '  gl_FragColor = c; }'
  });
  var shadeQuad = new Mesh(new PlaneGeometry(2, 2), shadeMat); shadeQuad.frustumCulled = false; shadeQuad.renderOrder = 20; scene.add(shadeQuad);
  root.classList.add('room-shade');

  /* the time outside: it starts at your own clock and a whole day passes every DAY_LEN seconds. Room.time(15.5) pins it, Room.time(null) lets it run again. */
  var DAY_LEN = 360, todStart = (function () { var d = new Date(); return d.getHours() + d.getMinutes() / 60; })(), todT0 = performance.now(), todFixed = null;
  // the day stands still while the tab is hidden or a game / dialog dims the room, and carries on from there (no jump)
  var todPaused = null; function todPause(on) { var n = performance.now(); if (on && todPaused === null) todPaused = n; else if (!on && todPaused !== null) { todT0 += n - todPaused; todPaused = null; } }
  function hourNow() { if (todFixed !== null) return todFixed; var h = todStart + (calm ? 0 : ((todPaused === null ? performance.now() : todPaused) - todT0) / 1000 * 24 / DAY_LEN); return ((h % 24) + 24) % 24; }
  var dayAmt = 0, duskAmt = 0;
  function setDay() {
    var h = hourNow(); dayAmt = sstep(5.4, 7.4, h) * (1 - sstep(17.6, 19.6, h));
    duskAmt = Math.min(1, Math.exp(-Math.pow((h - 6.4) / 1.1, 2)) + Math.exp(-Math.pow((h - 18.6) / 1.1, 2)));
    var a = clamp((h - 6) / 12, -.04, 1.04) * Math.PI;
    sky.material.uniforms.uDay.value = dayAmt; sky.material.uniforms.uDusk.value = duskAmt;
    sky.material.uniforms.uSun.value.set(Math.cos(a) * .8, .1 + Math.sin(a) * .95, -.6).normalize();
    sunLight();
  }

