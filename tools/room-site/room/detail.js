  // room/detail.js: the surface detail (linen, oak grain, plaster, rug pile...) that makes each material read as itself up close. A part of room.src.js, joined into it at build time (build-room.mjs): it shares the
  // closure's variables with the other parts, so it is not a module of its own.
  /* ------------------------------------------------------------ surface detail
     The baked atlases are 125-430 px per metre: from a metre away a duvet or a wall is a smooth colour. Sixteen small
     greyscale tiles (tools/room-build/pipeline/detail_maps.mjs: Poly Haven CC0 scans and a few drawn ones, mid-grey = no
     change) are laid over every surface at their true size, projected from the three axes in world space, so no UVs are
     needed. Each vertex says which entry of the GLB's extras.detail table it is (detail_ids.mjs: _DETAIL = entry, piece,
     grain axis, flat); the entry says which tile, how big, and how much it changes:
       colour: brightness x (1 + col x the tile's deviation)          (the tile's mean is mid-grey, so the average colour stays)
       relief: the tile as a height, lit by the key light at the point (the same weights as lightAt): the baked light x (1 + bump term)
       sheen:  a soft highlight from that key light, for wood, paint, plastic, metal, nylon
     It fades out with distance, and only arrives after the first frame (one ~0.2-0.6 MB WebP, decoded once to a texture
     array): until then, or if it fails, the room looks as it did without it. ?det=0 turns it off; ?det=a|b|c compares
     colour only / + relief / + sheen (Step 3 of the textures round). */
  var DET_Q = (/[?&]det=(0|a|b|c)/.exec(q) || [])[1];
  var DET_LEVEL = DET_Q === 'a' ? 1 : DET_Q === 'b' ? 2 : DET_Q === 'c' ? 3 : DET_Q === '0' ? 0 : 3;
  var DET_CHEAP = /[?&]detfull/.test(q) ? false : MOBILE || LOWGPU || /[?&]detcheap/.test(q);   // phones and built-in graphics: one tile read per pixel, with the relief already in it (lit from above); others light the relief from the lamps and the window. ?detfull / ?detcheap
  var DET_ANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), +((/[?&]aniso=(\d+)/.exec(q) || [])[1]) || (MOBILE ? 4 : LOWGPU ? 4 : 8));
  var DET_N = 48;   // room in the uniform table (entries x 2 vec4)
  var detDummy = new DataArrayTexture(new Uint8Array([128]), 1, 1, 1); detDummy.format = RedFormat; detDummy.needsUpdate = true;
  var uDetT = { value: detDummy }, uDetOn = { value: 0 }, uDetK = { value: [] }, uKeyW = { value: new Vector4() }, uDetFar = { value: MOBILE ? 4 : 5.5 };
  for (var di = 0; di < DET_N * 2; di++) uDetK.value.push(new Vector4());
  var IDENT = new Matrix4(), detFix = {};   // per moving part (doors, cube, guitar, records): undoes its motion so the detail stays on it
  function detTable(ex) {   // extras.detail from the GLB: [layer, size m, col, bump, sheen, gloss, tone, grain]
    var E = ex && ex.entries; if (!E) return false;
    for (var i = 0; i < E.length && i < DET_N; i++) { var e = E[i]; uDetK.value[2 * i].set(e[0], 1 / e[1], e[2], e[3]); uDetK.value[2 * i + 1].set(e[4], e[5], e[6], e[7]); }
    return true;
  }
  // what is the same over a whole triangle (the table's entry, the piece's offset and tone) is worked out per vertex, not per pixel
  var DET_VTX_PARS = 'attribute vec4 _detail; flat varying vec4 vDA; flat varying vec4 vDB; flat varying vec4 vDO; varying vec3 vDetP; varying vec3 vDetN; varying vec3 vDetL; uniform vec4 uKeyW;\n' +
    'uniform mat4 uDetFix; uniform vec4 uDetK[' + (DET_N * 2) + '];\nfloat mrHash(float n) { return fract(n * .6180340 + fract(n * .0731) * 7.13); }\n';
  var DET_VTX = '\n mat4 mrDM = uDetFix * modelMatrix; vDetP = (mrDM * vec4(transformed, 1.)).xyz; vDetN = mat3(mrDM) * normal;\n' +
    // the key light at the point: the same parts and weights as lightAt (window, lamps, desk lamp, moon); the sun is added per pixel, where it falls
    '\n#ifndef MR_DET_CHEAP\n vDetL = uKeyW.x * normalize(vec3(4.55, 1.92, -.08) - vDetP) + uKeyW.y * normalize(vec3(4.0, 2.4, 5.55) - vDetP) + uKeyW.z * normalize(vec3(.75, 1.25, .47) - vDetP);\n#endif\n' +
    ' int mrE = int(_detail.x + .5); vDA = uDetK[2 * mrE]; vDB = uDetK[2 * mrE + 1]; vec2 mrO = vec2(mrHash(_detail.y), mrHash(_detail.y + 17.)) * 7.;\n' +
    ' vDO = vec4(mrO, _detail.w, vDB.z * (mrHash(_detail.y + 5.) - .5) * 2.); vDB.w = vDB.w > .5 ? _detail.z : 3.;';
  var DET_FRAG_PARS = 'precision highp sampler2DArray;\nuniform sampler2DArray uDetT; uniform float uDetOn; uniform float uDetFar;\n' +
    'flat varying vec4 vDA; flat varying vec4 vDB; flat varying vec4 vDO; varying vec3 vDetP; varying vec3 vDetN; varying vec3 vDetL; vec3 mrSpec = vec3(0.);\n' +
    '#ifdef MR_DET_CHEAP\n' +
    // one plain read, for every pixel: where the axis switches, a pixel or two falls to the smallest mipmap, which is mid-grey: no change
    'void mrDetLite(inout vec4 dc) {\n' +
    '  vec3 P = vDetP, X = dFdx(P), Y = dFdy(P); float fade = uDetOn * (1. - smoothstep(uDetFar * .5, uDetFar, length(cameraPosition - P)));\n' +
    '  vec3 w = abs(vDO.z > .5 ? cross(X, Y) : vDetN); P = P * vDA.y + vec3(vDO.xy, vDO.x + vDO.y); float g = vDB.w; vec2 uv; bool end;\n' +
    '  if (w.x > w.y && w.x > w.z) { end = g < .5; uv = g > 1.5 && g < 2.5 ? P.yz : P.zy; }\n' +
    '  else if (w.y > w.z) { end = g > .5 && g < 1.5; uv = g < .5 ? P.zx : P.xz; }\n' +
    '  else { end = g > 1.5 && g < 2.5; uv = g < .5 ? P.yx : P.xy; }\n' +
    '  vec2 h = texture(uDetT, end ? vec3(uv * 3., 15.) : vec3(uv, vDA.x)).rg - .5;\n' +   // r: the tile; g: its relief lit from above (loadDetail)
    '  dc.rgb *= (1. + vDO.w * uDetOn - (end ? .03 * fade : 0.)) * max(0., 1. + fade * (vDA.z * 6.37 * h.r + vDA.w * MR_RELIEF * h.g)); }\n' +
    '#else\n' +
    // one tile read. Explicit gradients: the reads sit in branches (skipped where they would not show), and the switch of axis leaves no seam
    'float mrTap(vec2 uv, vec2 gx, vec2 gy, bool end) { if (end) return mix(.5, textureGrad(uDetT, vec3(uv * 3., 15.), gx * 3., gy * 3.).r, .7) - .03;\n' +   // across the grain: end grain, finer and darker
    '  return textureGrad(uDetT, vec3(uv, vDA.x), gx, gy).r; }\n' +
    // the tile on one axis plane (a: 0 x, 1 y, 2 z), the grain (vDB.w: 0-2, 3 none) along the long axis of the piece
    'float mrPlane(int a, vec3 P, vec3 X, vec3 Y) { float g = vDB.w;\n' +
    '  if (a == 0) return g > 1.5 && g < 2.5 ? mrTap(P.yz, X.yz, Y.yz, false) : mrTap(P.zy, X.zy, Y.zy, g < .5);\n' +
    '  if (a == 1) return g < .5 ? mrTap(P.zx, X.zx, Y.zx, false) : mrTap(P.xz, X.xz, Y.xz, g < 1.5);\n' +
    '  return g < .5 ? mrTap(P.yx, X.yx, Y.yx, false) : mrTap(P.xy, X.xy, Y.xy, g > 1.5 && g < 2.5); }\n' +
    'float mrH(vec3 P, vec3 X, vec3 Y, vec3 n) { vec3 w = n * n;\n' +
    '  if (max(w.x, max(w.y, w.z)) > .8) return mrPlane(w.x > .5 ? 0 : w.y > .5 ? 1 : 2, P, X, Y);\n' +   // facing one axis (nearly every wall, board and top): one read
    '  w = max(w - .3, 0.); w *= w; w /= w.x + w.y + w.z; float h = 0.;\n' +
    '  if (w.x > .01) h += w.x * mrPlane(0, P, X, Y); if (w.y > .01) h += w.y * mrPlane(1, P, X, Y); if (w.z > .01) h += w.z * mrPlane(2, P, X, Y);\n' +
    '  return h; }\n' +
    '#endif\n' +
    // dc: the surface colour (changed here); irr: the baked light; sunC: the sun patch's light. Returns the light, with relief.
    // Both changes average to nothing over a tile, so a surface keeps its mean colour and brightness (the relief term is the
    // slope towards the light alone: re-normalising the bumped normal would darken everything the light falls on).
    // Derivatives stay outside the branches: inside one, the compiler would run both sides for every pixel.
    '#ifdef MR_DET_CHEAP\nvec3 mrDet(inout vec4 dc, vec3 irr, vec3 sunC) { mrDetLite(dc); return irr; }\n#else\n' +
    'vec3 mrDet(inout vec4 dc, vec3 irr, vec3 sunC) {\n' +
    '  vec3 P = vDetP, toC = cameraPosition - P, X = dFdx(P), Y = dFdy(P); float dist = length(toC), fade = uDetOn * (1. - smoothstep(uDetFar * .5, uDetFar, dist));\n' +
    '  vec3 N = vDO.z > .5 ? normalize(cross(X, Y)) : normalize(vDetN); N = dot(N, toC) < 0. ? -N : N;\n' +
    '  float h = .5; vec3 Q = P * vDA.y + vec3(vDO.xy, vDO.x + vDO.y);\n' +
    '  if (fade > .004 && vDA.z > 0.) h = mrH(Q, X * vDA.y, Y * vDA.y, N);\n' +
    '  dc.rgb *= (1. + vDO.w * uDetOn) * max(0., 1. + vDA.z * fade * 6.37 * (h - .5));\n' +   // 6.37 = 1 / the tiles' deviation (40/255)
    '#if MR_DET_LEVEL > 1\n' +
    '  float hx = dFdx(h), hy = dFdy(h);\n' +
    '  if (uDetOn > .004 && (fade > .004 || vDB.x > .001)) {\n' +
    '    vec3 L = normalize(vDetL + .275 * dot(sunC, vec3(.2126, .7152, .0722)) * uSunD.xyz + vec3(0., 1e-4, 0.)), r1 = cross(Y, N), r2 = cross(N, X); float det = dot(X, r1);\n' +
    '    vec3 g = (hx * r1 + hy * r2) * (vDA.w * .012 / vDA.y * fade / (abs(det) < 1e-12 ? 1e-12 : det));\n' +
    '    irr *= clamp(1. - .9 * dot(g, L) / max(dot(N, L), .2), .5, 1.5);\n' +
    '#if MR_DET_LEVEL > 2\n' +
    '    if (vDB.x > .001) { float s = max(dot(normalize(N - g), normalize(L + toC / dist)), 0.); mrSpec = irr * (vDB.x * uDetOn * pow(s, vDB.y)); }\n' +
    '#endif\n' +
    '  }\n' +
    '#endif\n' +
    '  return irr; }\n#endif\n';
  function detPatch(sh, u, kind) {   // add the detail to one of patchBasic's shaders (u: the material's userData; kind: 'lm', 'vtx', 'amb')
    if (!DET_LEVEL) return;
    sh.uniforms.uDetT = uDetT; sh.uniforms.uDetK = uDetK; sh.uniforms.uDetOn = uDetOn; sh.uniforms.uKeyW = uKeyW; sh.uniforms.uDetFar = uDetFar; sh.uniforms.uSunD = uSunD;
    sh.uniforms.uDetFix = u.uDetFix || (u.uDetFix = { value: IDENT });
    sh.defines = sh.defines || {}; sh.defines.MR_DET_LEVEL = DET_LEVEL; if (DET_CHEAP) { sh.defines.MR_DET_CHEAP = ''; sh.defines.MR_RELIEF = DET_LEVEL > 1 ? '1.1' : '0.'; }
    sh.vertexShader = DET_VTX_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + DET_VTX);
    var f = sh.fragmentShader, pars = (kind === 'lm' ? '' : 'uniform vec4 uSunD;\n') + DET_FRAG_PARS;
    f = f.replace('void main() {', pars + 'void main() {');
    if (kind === 'lm') f = f.replace('reflectedLight.indirectDiffuse += ( mrLM( vLightMapUv ) + mrSun( vMrW, mrN() ) ) * RECIPROCAL_PI;',
      'vec3 mrSunC = mrSun( vMrW, mrN() ); reflectedLight.indirectDiffuse += mrDet( diffuseColor, mrLM( vLightMapUv ) + mrSunC, mrSunC ) * RECIPROCAL_PI;');
    else if (kind === 'vtx') f = f.replace('reflectedLight.indirectDiffuse += vLm * RECIPROCAL_PI;', 'reflectedLight.indirectDiffuse += mrDet( diffuseColor, vLm, vec3(0.) ) * RECIPROCAL_PI;');
    else f = f.replace('reflectedLight.indirectDiffuse += uAmb;', 'reflectedLight.indirectDiffuse += mrDet( diffuseColor, uAmb * PI, vec3(0.) ) * RECIPROCAL_PI;');
    f = f.replace(B_OUT, B_OUT + '\n outgoingLight += mrSpec * RECIPROCAL_PI;');
    sh.fragmentShader = f;
  }
  function detMoving(m, node) {   // a moving part's material: remember the part as it was baked; detTick undoes its motion
    if (!DET_LEVEL || m.userData.uDetFix) return;
    var k = node.uuid, F = detFix[k] || (detFix[k] = { node: node, rest: node.matrixWorld.clone(), u: { value: new Matrix4() } });
    m.userData.uDetFix = F.u;
  }
  var detInv = new Matrix4(), detFadeT = -1;
  function detTick(dt) {   // once a frame: the key light's weights, moving parts, the fade-in. Returns true while fading in.
    if (!DET_LEVEL) return false;
    var day = uW.value.w;
    uKeyW.value.set(day + uW.value.x * (1 - day) * .2, uW.value.y * (1 - DAY_PRACTICAL * day) * .9, uW.value.z * .3, 0);
    for (var k in detFix) { var F = detFix[k]; F.node.updateWorldMatrix(true, false); F.u.value.multiplyMatrices(F.rest, detInv.copy(F.node.matrixWorld).invert()); }
    if (detFadeT >= 0 && uDetOn.value < 1) { uDetOn.value = calm ? 1 : Math.min(1, uDetOn.value + dt / .8); return true; }
    return false;
  }
  var detStarted = false;
  function loadDetail() {   // after the first frame: the tiles, decoded to plain pixels and cut into a texture array
    if (detStarted || !DET_LEVEL || !renderer.capabilities.isWebGL2) return; detStarted = true;
    var S = MOBILE ? 256 : 512;
    fetch(BASE + 'detail-' + S + '.webp' + MV).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (img) {
      var W = img.width, H = img.height, cv = document.createElement('canvas'), n = (W / S) * (H / S), ch = DET_CHEAP ? 2 : 1, arr = new Uint8Array(S * S * n * ch); cv.width = W; cv.height = H;
      var c2 = cv.getContext('2d', { willReadFrequently: true }); c2.drawImage(img, 0, 0); img.close();
      for (var i = 0; i < n; i++) { var src = c2.getImageData((i % (W / S)) * S, Math.floor(i / (W / S)) * S, S, S).data, o = i * S * S * ch;
        if (ch === 1) for (var k = 0; k < S * S; k++) arr[o + k] = src[k * 4];
        else for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {   // the slope towards the light (above, and a little to the side), the same steepness for either tile size
          var a = src[(y * S + x) * 4], slope = a - src[(((y + 1) % S) * S + x) * 4] + .6 * (a - src[(y * S + (x + 1) % S) * 4]);
          arr[o + (y * S + x) * 2] = a; arr[o + (y * S + x) * 2 + 1] = clamp(128 + slope * 2 * S / 512, 0, 255);
        } }
      var A = new DataArrayTexture(arr, S, S, n);
      A.format = ch === 2 ? RGFormat : RedFormat; A.type = UnsignedByteType; A.wrapS = A.wrapT = RepeatWrapping; A.minFilter = LinearMipmapLinearFilter; A.magFilter = LinearFilter;
      A.generateMipmaps = true; A.anisotropy = DET_ANISO; A.colorSpace = NoColorSpace; A.unpackAlignment = 1; A.needsUpdate = true;
      uDetT.value = A; detFadeT = 0; dirty = true; kick();
    }).catch(function (e) { if (/[?&]debug/.test(q)) console.warn('room: surface detail did not load', e, e && e.stack); });
  }
