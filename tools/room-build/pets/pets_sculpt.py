# A small sculpting kit for the pets. Run by pets_run.py after pets_build.py, in its globals.
#
# Why not metaballs (what the first pets were made of): they melt every part into its neighbours, so a muzzle, a paw and a belly all
# end as one smooth blob. Here a shape is a signed distance field on a grid (numpy), and every part says how softly it joins what
# is there already (k, in metres: 0 a hard crease, .02 a soft blend) or is cut away from it (a mouth corner, the gap between toes,
# the crease under a jaw). OpenVDB (in Blender) turns the field into a mesh, which is then thinned out, least where it matters (the
# face, the paws), and the field's own gradient gives the normals, so a light mesh keeps the shading of the full one.
import numpy as np
import openvdb


def V3(*a): return Vector(a)


class Sculpt:
    def __init__(self, lo, hi, voxel):
        self.v = voxel; self.lo = np.array(lo, np.float32) - 4 * voxel
        self.n = np.ceil((np.array(hi, np.float32) + 4 * voxel - self.lo) / voxel).astype(int) + 1
        self.d = np.full(self.n, .05, np.float32)

    def _box(self, lo, hi, pad):
        a = np.clip(np.floor((np.minimum(lo, hi) - pad - self.lo) / self.v).astype(int), 0, self.n)
        b = np.clip(np.ceil((np.maximum(lo, hi) + pad - self.lo) / self.v).astype(int) + 1, 0, self.n)
        if np.any(b <= a): return None, None
        ax = [(np.arange(a[i], b[i], dtype=np.float32) * self.v + self.lo[i]).reshape([-1 if j == i else 1 for j in range(3)]) for i in range(3)]
        return tuple(slice(a[i], b[i]) for i in range(3)), ax

    def _put(self, sl, e, k, cut):
        d = self.d[sl]
        if cut: e = -e; h = np.maximum(k - np.abs(d - e), 0) / k if k > 0 else 0; self.d[sl] = np.maximum(d, e) + h * h * k * .25
        else: h = np.maximum(k - np.abs(d - e), 0) / k if k > 0 else 0; self.d[sl] = np.minimum(d, e) - h * h * k * .25

    def cone(self, a, b, ra, rb, k=.01, cut=False):
        """a limb: a cone with round ends from a (radius ra) to b (rb)"""
        a, b = np.array(a, np.float32), np.array(b, np.float32); r = max(ra, rb); sl, X = self._box(np.minimum(a, b), np.maximum(a, b), r + k + 3 * self.v)
        if sl is None: return self
        ab = b - a; L2 = float(ab @ ab) or 1e-12
        t = np.clip(sum((X[i] - a[i]) * ab[i] for i in range(3)) / L2, 0, 1)
        self._put(sl, np.sqrt(sum((X[i] - a[i] - ab[i] * t) ** 2 for i in range(3))) - (ra + (rb - ra) * t), k, cut); return self

    def chain(self, pts, k=.01, inner=0.0):
        """[(point, radius), ...]: cones end to end"""
        for (a, ra), (b, rb) in zip(pts, pts[1:]): self.cone(a, b, ra, rb, k)
        return self

    def ell(self, c, r, ax=None, k=.01, cut=False, box=0.0):
        """an ellipsoid with radii r along the axes ax (three unit vectors; the world's without it). box: 0 round .. 1 a box with round edges"""
        c = np.array(c, np.float32); R = np.array(ax, np.float32) if ax is not None else np.eye(3, dtype=np.float32); r = np.array(r, np.float32)
        ext = np.sqrt(((R * r[:, None]) ** 2).sum(0)) * (1 + .5 * box); sl, X = self._box(c - ext, c + ext, k + 3 * self.v)
        if sl is None: return self
        q = [sum((X[j] - c[j]) * R[i][j] for j in range(3)) for i in range(3)]
        p = 2 + 3 * box; g = [np.abs(q[i]) / r[i] for i in range(3)]
        k0 = np.maximum(sum(x ** p for x in g), 1e-12) ** (1 / p); k1 = np.sqrt(sum((g[i] ** (p - 1) / r[i]) ** 2 for i in range(3))) / np.maximum(k0, 1e-6) ** (p - 1) + 1e-6
        self._put(sl, (k0 - 1) / k1, k, cut); return self

    def ball(self, c, r, k=.01, cut=False): return self.cone(c, V3(*c) + V3(0, 0, 1e-5), r, r, k, cut)

    def flap(self, pts, k=.0):
        """a soft sheet (an ear, a fringe of hair): [(point, half width, half thickness, the way it faces), ...]"""
        pts = spline([(Vector(p), w, t, Vector(n)) for p, w, t, n in pts], 4)   # a smooth sheet, not folded at each point
        for (a, wa, ta, na), (b, wb, tb, nb) in zip(pts, pts[1:]):
            a, b = Vector(a), Vector(b); ab = b - a; fl = lambda n: (lambda m: m - ab * (m.dot(ab) / ab.length_squared))(Vector(n).normalized()).normalized(); na, nb = fl(na), fl(nb)
            sl, X = self._box(np.minimum(a, b), np.maximum(a, b), max(wa, wb) + k + 3 * self.v)
            if sl is None: continue
            ab_ = np.array(ab, np.float32); L2 = ab.length_squared; w = [X[i] - a[i] for i in range(3)]
            t = np.clip(sum(w[i] * ab_[i] for i in range(3)) / L2, 0, 1); q = [w[i] - ab_[i] * t for i in range(3)]; m = [na[i] + (nb[i] - na[i]) * t for i in range(3)]; ml = np.sqrt(sum(x * x for x in m)); h = sum(q[i] * m[i] / ml for i in range(3))   # the way it faces turns smoothly along it
            side2 = np.maximum(sum(x * x for x in q) - h * h, 0); W = wa + (wb - wa) * t; H = ta + (tb - ta) * t
            g = np.sqrt(side2 / W ** 2 + (h / H) ** 2); g1 = np.sqrt(side2 / W ** 4 + h * h / H ** 4) + 1e-6
            self._put(sl, g * (g - 1) / np.maximum(g1, 1e-6), k, False)
        return self

    def floor(self, z=0.0, k=.0):
        """cut flat where it rests on the bed"""
        zz = (np.arange(self.n[2], dtype=np.float32) * self.v + self.lo[2]).reshape(1, 1, -1); self.d = np.maximum(self.d, z - zz); return self

    def rough(self, amp, size, dirn=None, seed=1, where=None):
        """locks of hair: the surface pushed in and out by smooth noise, stretched along dirn"""
        rng = np.random.default_rng(seed); X = [(np.arange(self.n[i], dtype=np.float32) * self.v + self.lo[i]).reshape([-1 if j == i else 1 for j in range(3)]) for i in range(3)]
        out = np.zeros(self.n, np.float32)
        for _ in range(9):
            w = rng.standard_normal(3); w /= np.linalg.norm(w); w *= 2 * np.pi / (size * rng.uniform(.6, 1.5))
            if dirn is not None: d = np.array(dirn); w = w - d * (w @ d) * .75
            out += np.sin(X[0] * w[0] + X[1] * w[1] + X[2] * w[2] + rng.uniform(0, 6.28))
        out *= amp / 2.1
        if where: out *= where(X)
        near = np.abs(self.d) < .03; self.d[near] += out[near]; return self

    def grad(self, P):
        """unit gradient of the field at points P (n, 3)"""
        g = np.empty_like(P)
        for i in range(3):
            e = np.zeros(3, np.float32); e[i] = self.v; g[:, i] = self.at(P + e) - self.at(P - e)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def at(self, P):
        q = (P - self.lo) / self.v; i = np.clip(np.floor(q).astype(int), 0, self.n - 2); f = q - i; out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    out = out + self.d[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
        return out

    def mesh(self, faces, keep=None):
        """(vertices, triangles, normals), thinned to about `faces` triangles. keep(P) -> 0..1: how much to spare each point"""
        b = 3 * self.v; G = openvdb.FloatGrid(background=b); d = np.clip(self.d, -b, b); d[0] = d[-1] = b; d[:, 0] = d[:, -1] = b; d[:, :, 0] = d[:, :, -1] = b
        G.copyFromArray(d); p, tr, qd = G.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        p = p * self.v + self.lo; me = bpy.data.meshes.new('sc'); me.from_pydata(p.tolist(), [], [tuple(x) for x in tr.tolist()] + [tuple(x) for x in qd.tolist()]); me.update()
        ob = bpy.data.objects.new('sc', me); pets_scene().collection.objects.link(ob); n = len(tr) + 2 * len(qd)
        if n > faces:
            m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = faces / n
            if keep:
                vg = ob.vertex_groups.new(name='thin'); w = 1 - np.clip(keep(p), 0, 1)
                for lv in range(0, 11):
                    ix = np.nonzero(np.round(w * 10) == lv)[0]
                    if len(ix): vg.add(ix.tolist(), lv / 10, 'REPLACE')
                m.vertex_group = 'thin'; m.vertex_group_factor = .35
            m2 = mesh_from(ob)
        else: m2 = me.copy()
        m2.calc_loop_triangles(); P = np.array([v.co for v in m2.vertices], np.float32); T = [tuple(t.vertices) for t in m2.loop_triangles]
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.meshes.remove(me); bpy.data.meshes.remove(m2)
        # the thinning may leave the surface by a hair: back onto it
        N = self.grad(P); P = P - N * np.clip(self.at(P), -self.v, self.v)[:, None] * .8
        return [Vector(x) for x in P.tolist()], T, [Vector(x) for x in self.grad(P).tolist()]


def spline(pts, per):
    """more points along a list of tuples of numbers and vectors (Catmull-Rom, `per` a span)"""
    out = []; n = len(pts)
    for i in range(n - 1):
        q = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n - 1, i + 2)]]
        for j in range(per): t = j / per; w = (-.5 * t + t * t - .5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, .5 * t + 2 * t * t - 1.5 * t ** 3, -.5 * t * t + .5 * t ** 3); out.append(tuple(q[0][c] * w[0] + q[1][c] * w[1] + q[2][c] * w[2] + q[3][c] * w[3] for c in range(len(pts[0]))))
    return out + [pts[-1]]


def seg_d(P, a, b):
    """distance from points P (n, 3) to the segment a-b"""
    a, b = np.array(a), np.array(b); ab = b - a; t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1); return np.linalg.norm(P - a - t[:, None] * ab, axis=1)


def near_line(P, lines, w):
    """1 on any of the polylines, fading to 0 at distance w"""
    d = np.full(len(P), 9.0)
    for L in lines:
        for a, b in zip(L, L[1:]): d = np.minimum(d, seg_d(P, a, b))
    return np.clip(1.5 - 1.5 * d / w, 0, 1)


def strip(a, b, w, n=3, sag=.0):
    """a hair (a whisker): a thin ribbon from a to b, seen from both sides"""
    a, b = Vector(a), Vector(b); d = (b - a); s = d.cross(Vector((0, 0, 1))).normalized().cross(d.normalized()); V, F = [], []
    for i in range(n + 1):
        t = i / n; p = a.lerp(b, t) - Vector((0, 0, sag * t * t)); h = w * (1 - t * .85); V += [p - s * h, p + s * h]
        if i: o = 2 * i - 2; F += [(o, o + 1, o + 3, o + 2), (o + 2, o + 3, o + 1, o)]
    return V, F
