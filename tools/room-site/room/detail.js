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
     It fades out with distance, and only arrives after the first frame (one ~0.15-0.6 MB KTX2, decoded once to a texture
     array): until then, or if it fails, the room looks as it did without it. ?det=0 turns it off; ?det=a|b|c compares
     colour only / + relief / + sheen (Step 3 of the textures round). */
  var DET_Q = (/[?&]det=(0|a|b|c)/.exec(q) || [])[1];
  var DET_LEVEL = DET_Q === 'a' ? 1 : DET_Q === 'b' ? 2 : DET_Q === 'c' ? 3 : DET_Q === '0' ? 0 : 3;
  var DET_CHEAP = MOBILE || /[?&]detcheap/.test(q);   // phones: one tile read per pixel (the main axis) instead of three
  var DET_ANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), +((/[?&]aniso=(\d+)/.exec(q) || [])[1]) || (MOBILE ? 4 : LOWGPU ? 4 : 8));
  var DET_N = 48;   // room in the uniform table (entries x 2 vec4)
  var detDummy = new DataArrayTexture(new Uint8Array([128]), 1, 1, 1); detDummy.format = RedFormat; detDummy.needsUpdate = true;
  var uDetT = { value: detDummy }, uDetOn = { value: 0 }, uDetK = { value: [] }, uKeyW = { value: new Vector4() }, uDetFar = { value: MOBILE ? 6 : 9 };
  for (var di = 0; di < DET_N * 2; di++) uDetK.value.push(new Vector4());
  var IDENT = new Matrix4(), detFix = {};   // per moving part (doors, cube, guitar, records): undoes its motion so the detail stays on it
  function detTable(ex) {   // extras.detail from the GLB: [layer, size m, col, bump, sheen, gloss, tone, grain]
    var E = ex && ex.entries; if (!E) return false;
    for (var i = 0; i < E.length && i < DET_N; i++) { var e = E[i]; uDetK.value[2 * i].set(e[0], 1 / e[1], e[2], e[3]); uDetK.value[2 * i + 1].set(e[4], e[5], e[6], e[7]); }
    return true;
  }
  var DET_VTX_PARS = 'attribute vec4 _detail; flat varying vec4 vDet; varying vec3 vDetP; varying vec3 vDetN; uniform mat4 uDetFix;\n';
  var DET_VTX = '\n vDet = _detail; mat4 mrDM = uDetFix * modelMatrix; vDetP = (mrDM * vec4(transformed, 1.)).xyz; vDetN = mat3(mrDM) * normal;';
  var DET_FRAG_PARS = 'precision highp sampler2DArray;\nuniform sampler2DArray uDetT; uniform vec4 uDetK[' + (DET_N * 2) + ']; uniform float uDetOn; uniform vec4 uKeyW; uniform float uDetFar;\n' +
    'flat varying vec4 vDet; varying vec3 vDetP; varying vec3 vDetN; vec3 mrSpec = vec3(0.);\n' +
    'float mrHash(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }\n' +
    // one tile read with explicit gradients (so reads can sit in branches and the main-axis switch leaves no seam)
    'float mrTap(vec2 uv, vec2 gx, vec2 gy, float L) { return textureGrad(uDetT, vec3(uv, L), gx, gy).r; }\n' +
    // the tile on the three axis planes, grain (g: 0-2) along the long axis of the piece; on the plane across the grain the end grain (finer, darker)
    'float mrH(vec3 P, vec3 n, float g, float L, float sc) { vec3 w = n * n; w *= w; w /= dot(w, vec3(1.));\n' +
    '  vec2 ux = g > 1.5 ? P.yz : P.zy, uy = g < .5 ? P.zx : P.xz, uz = g < .5 ? P.yx : P.xy;\n' +
    '  ux *= sc; uy *= sc; uz *= sc; float h = 0.;\n' +
    '  bool ex = g < .5, ey = g > .5 && g < 1.5, ez = g > 1.5 && g < 2.5; float LE = 15.;\n' +
    '#ifdef MR_DET_CHEAP\n' +
    '  vec2 u = w.x > w.y && w.x > w.z ? ux : w.y > w.z ? uy : uz; bool e = w.x > w.y && w.x > w.z ? ex : w.y > w.z ? ey : ez;\n' +
    '  vec2 gx = w.x > w.y && w.x > w.z ? dFdx(ux) : w.y > w.z ? dFdx(uy) : dFdx(uz), gy = w.x > w.y && w.x > w.z ? dFdy(ux) : w.y > w.z ? dFdy(uy) : dFdy(uz);\n' +
    '  h = e ? mix(.5, mrTap(u * 3., gx * 3., gy * 3., LE), .7) - .03 : mrTap(u, gx, gy, L);\n' +
    '#else\n' +
    '  vec2 gxx = dFdx(ux), gxy = dFdy(ux), gyx = dFdx(uy), gyy = dFdy(uy), gzx = dFdx(uz), gzy = dFdy(uz);\n' +
    '  if (w.x > .02) h += w.x * (ex ? mix(.5, mrTap(ux * 3., gxx * 3., gxy * 3., LE), .7) - .03 : mrTap(ux, gxx, gxy, L)); else h += w.x * .5;\n' +
    '  if (w.y > .02) h += w.y * (ey ? mix(.5, mrTap(uy * 3., gyx * 3., gyy * 3., LE), .7) - .03 : mrTap(uy, gyx, gyy, L)); else h += w.y * .5;\n' +
    '  if (w.z > .02) h += w.z * (ez ? mix(.5, mrTap(uz * 3., gzx * 3., gzy * 3., LE), .7) - .03 : mrTap(uz, gzx, gzy, L)); else h += w.z * .5;\n' +
    '#endif\n' +
    '  return h; }\n' +
    // the key light at P: the same parts and weights as lightAt (window, lamps, desk lamp, moon), and the sun where it falls
    'vec3 mrKey(vec3 P, float sunW) { vec3 L = uKeyW.x * normalize(vec3(4.55, 1.92, -.08) - P) + uKeyW.y * normalize(vec3(4.0, 2.4, 5.55) - P)\n' +
    '  + uKeyW.z * normalize(vec3(.75, 1.25, .47) - P) + sunW * uSunD.xyz; return normalize(L + vec3(0., 1e-4, 0.)); }\n' +
    // dc: the surface colour (changed here); irr: the baked light; sunC: the sun patch's light. Returns the light, with relief.
    'vec3 mrDet(inout vec4 dc, vec3 irr, vec3 sunC) {\n' +
    '  if (uDetOn < .002) return irr;\n' +
    '  int e = int(vDet.x + .5); vec4 A = uDetK[2 * e], B = uDetK[2 * e + 1];\n' +
    '  vec3 P = vDetP, toC = cameraPosition - P; float dist = length(toC), fade = uDetOn * (1. - smoothstep(uDetFar * .55, uDetFar, dist));\n' +
    '  vec3 Nf = normalize(cross(dFdx(P), dFdy(P))), N = Nf; if (vDet.w < .5) { N = normalize(vDetN); if (dot(N, Nf) < 0.) N = -N; }\n' +
    '  vec2 off = vec2(mrHash(vDet.y), mrHash(vDet.y + 17.)) * 7.;\n' +
    '  float h = mrH(P + vec3(off.x, off.y, off.x + off.y) / A.y, N, B.w > .5 ? vDet.z : 3., A.x, A.y), z = (h - .5) * 6.37;\n' +   // 6.37 = 1 / the tiles' deviation (40/255)
    '  dc.rgb *= max(0., 1. + A.z * z * fade) * (1. + B.z * (mrHash(vDet.y + 5.) - .5) * 2. * fade);\n' +
    '#if MR_DET_LEVEL > 1\n' +
    '  float sunW = .275 * dot(sunC, vec3(.2126, .7152, .0722)); vec3 L = mrKey(P, sunW);\n' +
    '  vec3 dpx = dFdx(P), dpy = dFdy(P), r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);\n' +
    '  vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); vec3 Nb = normalize(abs(det) * N - gr * (A.w * .012 / A.y) * fade);\n' +
    '  float nl0 = max(dot(N, L), .2), lf = clamp(1. + .9 * (dot(Nb, L) - dot(N, L)) / nl0, .55, 1.6); irr *= lf;\n' +
    '#if MR_DET_LEVEL > 2\n' +
    '  if (B.x > .001) { vec3 V = toC / dist, Hh = normalize(L + V); mrSpec = irr * (B.x * fade * pow(max(dot(Nb, Hh), 0.), B.y) * (.6 + .4 * clamp(h * 2., 0., 1.))); }\n' +
    '#endif\n' +
    '#endif\n' +
    '  return irr; }\n';
  function detPatch(sh, u, kind) {   // add the detail to one of patchBasic's shaders (u: the material's userData; kind: 'lm', 'vtx', 'amb')
    if (!DET_LEVEL) return;
    sh.uniforms.uDetT = uDetT; sh.uniforms.uDetK = uDetK; sh.uniforms.uDetOn = uDetOn; sh.uniforms.uKeyW = uKeyW; sh.uniforms.uDetFar = uDetFar; sh.uniforms.uSunD = uSunD;
    sh.uniforms.uDetFix = u.uDetFix || (u.uDetFix = { value: IDENT });
    sh.defines = sh.defines || {}; sh.defines.MR_DET_LEVEL = DET_LEVEL; if (DET_CHEAP) sh.defines.MR_DET_CHEAP = '';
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
    var S = MOBILE ? 256 : 512, kl = new KTX2Loader().setTranscoderPath('assets/vendor/basis/');
    kl.workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false };
    kl.loadAsync(BASE + 'detail-' + S + '.ktx2' + MV).then(function (t) {
      var img = (t.mipmaps && t.mipmaps[0]) || t.image, W = img.width, src = img.data, n = (W / S) * ((img.height / S) | 0), arr = new Uint8Array(S * S * n);   // (the RGBA fallback comes back as a CompressedTexture of plain pixels)
      for (var i = 0; i < n; i++) { var ox = (i % (W / S)) * S, oy = Math.floor(i / (W / S)) * S, o = i * S * S;
        for (var y = 0; y < S; y++) { var r = ((oy + y) * W + ox) * 4; for (var x = 0; x < S; x++) arr[o + y * S + x] = src[r + x * 4]; } }
      t.dispose(); kl.dispose();
      var A = new DataArrayTexture(arr, S, S, n);
      A.format = RedFormat; A.type = UnsignedByteType; A.wrapS = A.wrapT = RepeatWrapping; A.minFilter = LinearMipmapLinearFilter; A.magFilter = LinearFilter;
      A.generateMipmaps = true; A.anisotropy = DET_ANISO; A.colorSpace = NoColorSpace; A.unpackAlignment = 1; A.needsUpdate = true;
      uDetT.value = A; detFadeT = 0; dirty = true; kick();
    }).catch(function (e) { kl.dispose(); if (/[?&]debug/.test(q)) console.warn('room: surface detail did not load', e, e && e.stack); });
  }
