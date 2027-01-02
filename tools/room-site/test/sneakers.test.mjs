// The sneakers' walk (play/sneakers.js): few steps, feet that alternate and end side by side, never off the rug or into the furniture.
import test from "node:test"; import assert from "node:assert/strict";
import { plan, gait, places, WAY, STRIDE, STEPS, BOUTS } from "../play/sneakers.js";
test("three or four small steps, at most twice", () => { assert.ok(STEPS >= 3 && STEPS <= 4); assert.equal(BOUTS, 2); assert.ok(STRIDE <= .2); });
test("the feet take turns and end side by side; the second walk starts where the first ended", () => {
  const at = [0, 0]; for (let b = 0; b < BOUTS; b++) { const P = plan(b); P.forEach((s, i) => { assert.equal(s.foot, i % 2); assert.ok(Math.abs(s.from - at[s.foot]) < 1e-9); assert.ok(s.to > s.from); at[s.foot] = s.to; }); assert.ok(Math.abs(at[0] - at[1]) < 1e-9); }
});
test("wherever they start, they stay on the rug, clear of the chair and the bed, and walk away from the doorway", () => {
  const P = places(); assert.ok(P.length > 100); const end = plan(BOUTS - 1).at(-1).to; assert.ok(Math.abs(end - WAY) < 1e-9);
  for (const p of P) { assert.ok(Math.hypot(p.h[0], p.h[1]) > .999); for (let k = 0; k <= 1; k += .1) { const x = p.x + p.h[0] * end * k, z = p.z + p.h[1] * end * k; assert.ok(!(x < 1.94 + .1 && z < 2.15 + .1), "chair"); assert.ok(!(x > 3.43 - .12 && z < 2.9 + .12), "bed"); } assert.ok(Math.hypot(p.x + p.h[0] * end - 5, p.z + p.h[1] * end - 5.3) > Math.hypot(p.x - 5, p.z - 5.3)); }
});
test("a step starts and ends flat on the floor", () => { for (const t of [0, 1]) { const g = gait(t); assert.ok(Math.abs(g.pitch) < 1e-6 && Math.abs(g.lift) < 1e-6); } assert.equal(gait(0).s, 0); assert.equal(gait(1).s, 1); for (let t = 0; t <= 1; t += .05) assert.ok(gait(t).lift >= 0); });
