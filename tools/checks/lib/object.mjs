// One object in the room, for look/depth.mjs and measure/light-match.mjs: find it by name, stand in front of it, and draw it
// in software (every triangle of the scene, in the page) to know exactly which pixels it covers, how far each one is and
// which way the surface faces. Nothing is guessed from the picture.
//   target names: any object in the scene ("bag", "door", "rug", "sneakers"), one of SHORT below, a pet ("cat", "dog:puppy",
//   "snake:corn", ...), or a box in three.js metres "x0,y0,z0,x1,y1,z1" for things merged into a bigger mesh.
import { wait } from "./lib.mjs";
export const W = 720, H = 450;   // the size everything is measured at (half the 1440 x 900 window)
// the baked objects that are merged into an area's mesh, as boxes (the floor or the desk top below them is left out)
export const SHORT = {
  backpack: { name: "bag", dist: 1.25 },
  chair: { box: [1.12, -.01, 1.4, 1.98, 1.3, 2.16], from: ["desk_static"], dist: 1.9 },
  mug: { box: [.5, .772, .48, .69, .9, .62], from: ["desk_static", "mug_handle"], dist: .75 },
  sneakers: { name: "sneakers", dist: 1.3 }
};
const PETS = ["cat", "dog", "hamster", "chameleon", "snake"];
const LOOK = { cat: { color: "grey", pattern: "none", age: "adult" }, dog: { color: "blonde", pattern: "none", age: "adult", coat: "short" }, hamster: { color: "golden", pattern: "none" }, chameleon: { color: "veiled", pattern: "cham" }, snake: { color: "corn", pattern: "snake" } };

/** Hides the page's own layers, walks in and, for a pet, puts it on the bed. Returns what find() and draw() need. */
export async function target(p, want) {
  await p.evaluate(() => { if (!Room.exploring()) Room.explore(true); }); await wait(900);
  await p.addStyleTag({ content: "header, nav, .hud, .rail, .dock, .stick, .lookpad, .spots, .plays, .pettag, .tryme, .daynight, .layers, .steps, .chev, .walktip, .walknote, .toast, .hero__note { visibility: hidden !important; opacity: 0 !important }" });
  const [kind, ...opts] = want.split(":"), pet = PETS.includes(kind);
  if (pet) {
    await p.waitForFunction(() => window.__mrPlay && __mrPlay.pets && __mrPlay.pets.state().model, { timeout: 90000 });
    const o = { species: kind, ...LOOK[kind] }; for (const x of opts) { if (/^(adult|puppy|kitten)$/.test(x)) o.age = x; else if (/^(short|long)$/.test(x)) o.coat = x; else o.color = x; }
    await p.evaluate(o => __mrPlay.pets.set(o), o); await p.waitForFunction(() => !__mrPlay.pets.state().loading, { timeout: 60000 }); await wait(1500);
    return { pet: o, dist: 1.1, label: want };
  }
  if (/^[-\d.]+(,[-\d.]+){5}$/.test(want)) return { box: want.split(",").map(Number), dist: 1.2, label: "box" };
  return { dist: 1.2, label: want, ...(SHORT[want] || { name: want }) };
}

/** Puts the measuring code into the page (once). */
export const install = p => p.evaluate(() => {
  if (window.__meas) return; const R = __room, scene = R.scene, V3 = R.camera.position.constructor;
  const shownAll = m => { for (let a = m; a; a = a.parent) if (!a.visible) return false; return true; };
  const solid = m => !(m.material && [].concat(m.material).every(x => x.transparent || x.depthWrite === false));   // glass, shadows, glows and hair layers are not surfaces
  window.__meas = {
    root(T) { if (T.pet) { let g = null; scene.traverse(x => { if (x.userData && x.userData.petGroup && x.parent) g = x; }); return g; } return T.name ? scene.getObjectByName(T.name) : null; },
    // every solid triangle once, in world space: positions (9 floats each) and whether it belongs to the target
    tris(T) {
      const root = this.root(T), out = [], own = [], v = new V3(); if (!root && !T.box) return null; scene.updateMatrixWorld(true);
      scene.traverse(m => {
        if (!m.isMesh || !m.geometry.attributes.position || !shownAll(m) || !solid(m) || m.geometry.boundingSphere && m.geometry.boundingSphere.radius > 500) return;
        if (/^SphereGeometry$/.test(m.geometry.type) && m.geometry.parameters && m.geometry.parameters.radius > 50) return;   // the sky
        let mine = false, boxed = !root && !T.from; for (let a = m; a; a = a.parent) { if (a === root) mine = true; if (!root && T.from && T.from.includes(a.name)) boxed = true; }
        const n = m.geometry.attributes.position.count, P = new Float32Array(n * 3), ix = m.geometry.index, nT = ix ? ix.count / 3 : n / 3;
        for (let i = 0; i < n; i++) { if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(m.geometry.attributes.position, i); v.applyMatrix4(m.matrixWorld); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
        for (let t = 0; t < nT; t++) {
          const a = ix ? ix.getX(t * 3) : t * 3, b = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, c = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
          let me = mine; if (boxed) { const q = k => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3, x = q(0), y = q(1), z = q(2), B = T.box; me = x > B[0] && x < B[3] && y > B[1] && y < B[4] && z > B[2] && z < B[5]; }
          out.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2], P[c * 3], P[c * 3 + 1], P[c * 3 + 2]); own.push(me ? 1 : 0);
        }
      });
      this.P = new Float32Array(out); this.own = new Uint8Array(own);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let n = 0; for (let t = 0; t < own.length; t++) if (own[t]) { n++; for (let k = 0; k < 9; k++) { const d = k % 3, x = this.P[t * 9 + k]; if (x < lo[d]) lo[d] = x; if (x > hi[d]) hi[d] = x; } }
      return n ? { lo, hi, tris: n } : null;
    },
    // a z-buffer of the scene through a camera matrix (row = what clip space needs): w = distance along the view
    draw(W, H) {
      const c = R.camera; c.updateMatrixWorld(true); const M = c.projectionMatrix.clone().multiply(c.matrixWorldInverse).elements, P = this.P, nT = this.own.length, near = .05;
      const Z = new Float32Array(W * H), id = new Int32Array(W * H).fill(-1), A = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];   // Z holds 1 / w, so the nearest is the largest
      const fill = (a, b, d, t) => {
        const x0 = (a[0] / a[2] * .5 + .5) * W, y0 = (.5 - a[1] / a[2] * .5) * H, x1 = (b[0] / b[2] * .5 + .5) * W, y1 = (.5 - b[1] / b[2] * .5) * H, x2 = (d[0] / d[2] * .5 + .5) * W, y2 = (.5 - d[1] / d[2] * .5) * H;
        const ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-9) return; const u = 1 / a[2], v = 1 / b[2], w = 1 / d[2];
        const X0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - .5)), X1 = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - .5)), Y0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - .5)), Y1 = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - .5));
        for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const px = x + .5, py = y + .5, e1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / ar, e2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / ar, e0 = 1 - e1 - e2; if (e0 < 0 || e1 < 0 || e2 < 0) continue; const z = u * e0 + v * e1 + w * e2, i = y * W + x; if (z > Z[i]) { Z[i] = z; id[i] = t; } }
      };
      for (let t = 0; t < nT; t++) {
        let inN = 0; for (let k = 0; k < 3; k++) { const x = P[t * 9 + k * 3], y = P[t * 9 + k * 3 + 1], z = P[t * 9 + k * 3 + 2]; A[k] = [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[3] * x + M[7] * y + M[11] * z + M[15]]; if (A[k][2] > near) inN++; }
        if (!inN) continue; if (inN === 3) { fill(A[0], A[1], A[2], t); continue; }
        const q = []; for (let k = 0; k < 3; k++) { const a = A[k], b = A[(k + 1) % 3]; if (a[2] > near) q.push(a); if ((a[2] > near) !== (b[2] > near)) { const s = (near - a[2]) / (b[2] - a[2]); q.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, near]); } }
        for (let k = 2; k < q.length; k++) fill(q[0], q[k - 1], q[k], t);
      }
      // per pixel: 1 / distance, mine, the surface's facing (towards the camera) and where it is
      const own = new Uint8Array(W * H), N = new Float32Array(W * H * 3), Q = new Float32Array(W * H * 3), e = c.position, inv = c.matrixWorld.clone().multiply(c.projectionMatrixInverse), v = new V3();
      for (let i = 0; i < W * H; i++) {
        const t = id[i]; if (t < 0) continue; own[i] = this.own[t] ? 2 : 1; const o = t * 9, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1, s = nx * (e.x - P[o]) + ny * (e.y - P[o + 1]) + nz * (e.z - P[o + 2]) < 0 ? -1 / l : 1 / l; N[i * 3] = nx * s; N[i * 3 + 1] = ny * s; N[i * 3 + 2] = nz * s;
        v.set(((i % W) + .5) / W * 2 - 1, 1 - (Math.floor(i / W) + .5) / H * 2, .5).applyMatrix4(inv).sub(e); const f = c.matrixWorld.elements, along = -(v.x * f[8] + v.y * f[9] + v.z * f[10]), k = 1 / Z[i] / along; Q[i * 3] = e.x + v.x * k; Q[i * 3 + 1] = e.y + v.y * k; Q[i * 3 + 2] = e.z + v.z * k;
      }
      const b64 = a => { const u = new Uint8Array(a.buffer); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
      return { inv: b64(Z), own: b64(own), N: b64(N), Q: b64(Q) };
    },
    // the real gap: for each 1 cm square the object covers from above, its lowest point over the highest thing below it
    gap(box) {
      const P = this.P, c = .01, x0 = box.lo[0], z0 = box.lo[2], nx = Math.ceil((box.hi[0] - x0) / c) + 1, nz = Math.ceil((box.hi[2] - z0) / c) + 1, bot = new Float32Array(nx * nz).fill(1e9), sup = new Float32Array(nx * nz).fill(-1e9);
      const over = (t, f) => { const o = t * 9, X = [P[o], P[o + 3], P[o + 6]], Y = [P[o + 1], P[o + 4], P[o + 7]], Zz = [P[o + 2], P[o + 5], P[o + 8]], a0 = Math.max(0, Math.floor((Math.min(...X) - x0) / c)), a1 = Math.min(nx - 1, Math.ceil((Math.max(...X) - x0) / c)), b0 = Math.max(0, Math.floor((Math.min(...Zz) - z0) / c)), b1 = Math.min(nz - 1, Math.ceil((Math.max(...Zz) - z0) / c)); if (a0 > a1 || b0 > b1) return;
        const ar = (X[1] - X[0]) * (Zz[2] - Zz[0]) - (X[2] - X[0]) * (Zz[1] - Zz[0]); if (Math.abs(ar) < 1e-10) return;
        for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const x = x0 + a * c, z = z0 + b * c, e1 = ((x - X[0]) * (Zz[2] - Zz[0]) - (X[2] - X[0]) * (z - Zz[0])) / ar, e2 = ((X[1] - X[0]) * (z - Zz[0]) - (x - X[0]) * (Zz[1] - Zz[0])) / ar; if (e1 < 0 || e2 < 0 || e1 + e2 > 1) continue; f(b * nx + a, Y[0] + (Y[1] - Y[0]) * e1 + (Y[2] - Y[0]) * e2); } };
      for (let t = 0; t < this.own.length; t++) if (this.own[t]) over(t, (i, y) => { if (y < bot[i]) bot[i] = y; });
      for (let t = 0; t < this.own.length; t++) if (!this.own[t]) over(t, (i, y) => { if (bot[i] < 1e8 && y < bot[i] + .06 && y > sup[i]) sup[i] = y; });
      const g = []; for (let i = 0; i < nx * nz; i++) if (bot[i] < 1e8 && sup[i] > -1e8) g.push(bot[i] - sup[i]); g.sort((a, b) => a - b); if (!g.length) return null;
      return { nearestMm: Math.round(g[Math.min(2, g.length - 1)] * 1000), touching: +(g.filter(x => x < .006).length / g.length).toFixed(2) };
    }
  };
});

/** Three places to look from: the normal one (a free spot on the side of the room's middle, standing) and one to each side. */
export async function views(p, box, T, from) {
  return p.evaluate((box, dist, from) => {
    const t = [0, 1, 2].map(k => (box.lo[k] + box.hi[k]) / 2), eye = __room.walker().pos[1], spot = ang => { for (let d = dist; d < dist + 2; d += .1) { const x = t[0] + Math.cos(ang) * d, z = t[2] + Math.sin(ang) * d; if (x < .3 || x > 6.5 || z < .3 || z > 5.6) return null; const c = __room.collide(x, z); if (Math.hypot(c[0] - x, c[2] - z) < .03) return [x, eye, z]; } return null; };
    const mid = Math.atan2(2.9 - t[2], 3.4 - t[0]), out = [];
    const first = from || (() => { for (let k = 0; k < 18; k++) for (const s of [1, -1]) { const q = spot(mid + s * k * .1); if (q) return q; } return [t[0], eye, t[2] + dist]; })(), base = Math.atan2(first[2] - t[2], first[0] - t[0]);
    out.push(["front", first]);
    for (const [n, s] of [["left", -1], ["right", 1]]) { let q = null; for (const k of [.8, .65, .95, .5, 1.1, .35, 1.3]) if ((q = spot(base + s * k))) break; if (q) out.push([n, q]); }
    // nothing free on one side (a corner): a lower look from the front instead
    if (out.length < 3) out.push(["low", [first[0], Math.max(t[1] + .25, eye - .55), first[2]]]);
    return out.map(([n, e]) => ({ name: n, eye: e, at: t }));
  }, box, T.dist, from || null);
}

/** Looks from a view; zooms so that the object fills a good part of the picture (a smaller field of view, not a closer place). */
export async function look(p, v, box) {
  await p.evaluate((v, box) => {
    window.__cam = [v.eye, v.at]; const r = Math.hypot(...[0, 1, 2].map(k => box.hi[k] - box.lo[k])) / 2, d = Math.hypot(...[0, 1, 2].map(k => v.eye[k] - v.at[k]));
    window.__fov = Math.min(52, 2 * Math.atan(r * 1.9 / d) * 180 / Math.PI); __room.kick();
  }, v, box); await wait(700);
}
/** The picture at W x H, straight from the renderer. mode: "screen" (as visitors see it) or "light" (linear, no film curve: use
 *  with the returned exposure). Returns raw RGB. */
export async function snap(p, mode = "screen", exposure = .2) {
  const b = await p.evaluate((mode, exposure, W, H) => {
    const R = __room, r = R.renderer, c = R.camera, f0 = c.fov, tm = r.toneMapping, ex = r.toneMappingExposure; c.fov = window.__fov; c.updateProjectionMatrix();
    if (mode === "light") { r.toneMapping = 1; r.toneMappingExposure = exposure; }
    r.render(R.scene, c); const q = document.createElement("canvas"); q.width = W; q.height = H; const g = q.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(r.domElement, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, o = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) { o[i * 3] = d[i * 4]; o[i * 3 + 1] = d[i * 4 + 1]; o[i * 3 + 2] = d[i * 4 + 2]; }
    r.toneMapping = tm; r.toneMappingExposure = ex; c.fov = f0; c.updateProjectionMatrix(); R.kick(); let s = ""; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode.apply(null, o.subarray(i, i + 32768)); return btoa(s);
  }, mode, exposure, W, H); return Buffer.from(b, "base64");
}
/** The true depth, outline, facing and place of every pixel for the same camera. own: 0 nothing, 1 the room, 2 the object. */
export async function truth(p) {
  const r = await p.evaluate((W, H) => { const c = __room.camera, f0 = c.fov; c.fov = window.__fov; c.updateProjectionMatrix(); const o = __meas.draw(W, H); c.fov = f0; c.updateProjectionMatrix(); return o; }, W, H);
  const f = s => { const b = Buffer.from(s, "base64"); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  return { inv: f(r.inv), own: new Uint8Array(Buffer.from(r.own, "base64")), N: f(r.N), Q: f(r.Q) };
}
/** Waits until the lamps and the sky have stopped changing and every area's light is mixed (Room.lamp() and Room.time() fade). */
export const calmLight = p => p.evaluate(() => new Promise(res => { let old = "", n = 0, t0 = Date.now(); const f = () => { __room.kick(); const s = __room.uW.value.toArray().map(v => v.toFixed(3)).join() + __room.stats().live; if (s === old) n++; else { n = 0; old = s; } if ((n > 8 && !__room.stats().live) || Date.now() - t0 > 15000) res(); else setTimeout(f, 90); }; f(); }));
export const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
