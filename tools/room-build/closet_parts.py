"""Closet v2 parts, built with bmesh in world space (metres, Z up): slim hangers, garments draped on them, trousers over a
hanger bar, soft folded stacks and three pairs of shoes. Measurements come from docs/closet-research.md ("What we'll copy").
Used by room_closet_edits.py (which puts them into 'closet_interior') and by the preview script.

Every builder takes a bmesh and a dict of material indices `I` (keys below) and returns the faces it made, so the caller
can count triangles per item. Frames: a garment's u axis runs across its shoulders (world +x, into the closet), w is its
front (world +y; all fronts and all hooks face the same way), z is up."""
import bmesh, math, random
from mathutils import Vector, Matrix

def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a=0.0, b=1.0): return a if x < a else b if x > b else x
def sstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e1 else 0.0)
    return t * t * (3 - 2 * t)

def face(bm, vs, mi, smooth=True):
    """a quad or triangle from verts (duplicates collapse a quad to a triangle; fewer than 3 makes nothing)"""
    u = []
    for v in vs:
        if v not in u: u.append(v)
    if len(u) < 3: return None
    try: f = bm.faces.new(u)
    except ValueError: return None
    f.material_index = mi; f.smooth = smooth; f.normal_update()
    return f

def grid(bm, rows, mi, closed=False, smooth=True):
    """rows: list of rows of BMVerts (or Vectors). Quads between consecutive rows; closed joins the last column to the first."""
    R = [[v if isinstance(v, bmesh.types.BMVert) else bm.verts.new(v) for v in row] for row in rows]
    out = []
    for r in range(len(R) - 1):
        n = len(R[r])
        for c in range(n if closed else n - 1):
            c2 = (c + 1) % n
            f = face(bm, [R[r][c], R[r + 1][c], R[r + 1][c2], R[r][c2]], mi, smooth)
            if f: out.append(f)
    return R, out

def cap(bm, ring, mi, smooth=True, center=None):
    """close a ring of BMVerts with a fan around its centroid (or `center`)"""
    c = center if center is not None else sum((v.co for v in ring), Vector()) / len(ring)
    cv = bm.verts.new(c); out = []
    for i in range(len(ring)):
        f = face(bm, [cv, ring[i], ring[(i + 1) % len(ring)]], mi, smooth)
        if f: out.append(f)
    return out

def signed_volume(faces):
    """6x the signed volume enclosed by closed faces: negative means they face inwards"""
    v = 0.0
    for f in faces:
        vs = [l.vert.co for l in f.loops]
        for i in range(1, len(vs) - 1): v += vs[0].dot(vs[i].cross(vs[i + 1]))
    return v

def outward(bm, faces):
    """make every closed piece among `faces` wind consistently and face outwards (Cycles bakes an inside-out piece
    black). Open pieces (garment shells with open hems, insoles) are left as built. Returns (closed pieces, flipped)."""
    pool = set(faces); seen = set(); n = flipped = 0
    for f0 in faces:
        if f0 in seen: continue
        isl = []; stack = [f0]; seen.add(f0)
        while stack:
            g = stack.pop(); isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h in pool and h not in seen: seen.add(h); stack.append(h)
        if not all(sum(1 for h in e.link_faces if h in pool) == 2 for g in isl for e in g.edges): continue
        n += 1
        bmesh.ops.recalc_face_normals(bm, faces=isl)
        if signed_volume(isl) < 0:
            for g in isl: g.normal_flip()
            flipped += 1
    return n, flipped

def orient(faces, test_face, want):
    """flip every face of a piece if its test face does not point along `want` (pieces are built with one winding)"""
    if test_face is None or not faces: return
    if test_face.normal.dot(Vector(want)) < 0:
        for f in faces: f.normal_flip()

def tube(bm, path, radius, mi, segs=6, closed_ends=True, smooth=True):
    """a round tube along a polyline of Vectors"""
    rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))
        n1 = t.cross(a).normalized(); n2 = t.cross(n1).normalized()
        r = radius(i / (len(path) - 1)) if callable(radius) else radius
        rings.append([p + (n1 * math.cos(k * 2 * math.pi / segs) + n2 * math.sin(k * 2 * math.pi / segs)) * r for k in range(segs)])
    R, out = grid(bm, rings, mi, closed=True, smooth=smooth)
    if closed_ends:
        out += cap(bm, R[0], mi, smooth); out += cap(bm, R[-1], mi, smooth)
    out_dir = (R[0][0].co - sum((v.co for v in R[0]), Vector()) / segs)
    orient(out, out[0] if out else None, out_dir)
    return out

def strip(bm, path, height, depth, mi, side_axis, smooth=False, round_=0.0):
    """a flat bar (height across the path in the plane, `depth` along side_axis) swept along a polyline: hanger parts.
    round_ > 0 bevels the four long edges (8 sides instead of 4)."""
    sa = Vector(side_axis).normalized(); rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        n = sa.cross(t).normalized()
        h = (height(i / (len(path) - 1)) if callable(height) else height) / 2; d = depth / 2
        if round_ > 0:
            k = min(round_, h, d)
            pts = [(-h, -d + k), (-h + k, -d), (h - k, -d), (h, -d + k), (h, d - k), (h - k, d), (-h + k, d), (-h, d - k)]
        else:
            pts = [(-h, -d), (h, -d), (h, d), (-h, d)]
        rings.append([p + n * a + sa * b for a, b in pts])
    R, out = grid(bm, rings, mi, closed=True, smooth=smooth)
    out += cap(bm, R[0], mi, False); out += cap(bm, R[-1], mi, False)
    if out:
        c = sum((v.co for v in R[len(R) // 2]), Vector()) / len(R[0])
        f = out[len(R[0]) * (len(R) // 2)] if len(out) > len(R[0]) * (len(R) // 2) else out[0]
        orient(out, f, f.calc_center_median() - c)
    return out

# ---------------------------------------------------------------------------------------------------------- hangers
RAIL = dict(x=6.39, z=1.60, r=.0125)
HANGER_HALF = .2125        # 42.5 cm slim velvet hanger (44.5 cm class, the closet is 58 cm deep inside)
NECK_DROP = .046           # hanger neck below the rail's centre
ARM_DROP = .066            # shoulder tips below the neck (slope ~17 degrees)
BAR_DROP = .195            # the trouser bar below the neck

def hanger_frame(y, yaw=0.0, tilt=0.0):
    """world matrix of a hanger (and its garment) hanging at rail position y"""
    zn = RAIL['z'] - NECK_DROP
    return Matrix.Translation((RAIL['x'], y, zn)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'Y')

def hanger(bm, M, I):
    """slim velvet hanger: two sloping arms and a bar in one flat 5.5 mm frame, a swivel ferrule and a chrome hook that
    opens towards the back of the closet (+u), the same way on every hanger"""
    out = []
    th = .0055; A = Vector((0, 1, 0))
    W = lambda u, z: M @ Vector((u, 0, z))
    for s in (-1, 1):
        arm = [W(s * HANGER_HALF * k, -ARM_DROP * (k ** 1.15) - .006) for k in (0, .2, .4, .6, .8, .95, 1.0)]
        out += strip(bm, arm, lambda t: .013 - .003 * t, th, I['hanger'], M.to_3x3() @ A, smooth=True, round_=.002)
        tipb = [W(s * (HANGER_HALF - .006), -ARM_DROP - .016), W(s * (HANGER_HALF - .016), -BAR_DROP * .55), W(s * (HANGER_HALF - .028), -BAR_DROP + .006)]
        out += strip(bm, tipb, .008, th, I['hanger'], M.to_3x3() @ A, smooth=True, round_=.002)
    bar = [W(u, -BAR_DROP) for u in (-(HANGER_HALF - .024), -.06, 0, .06, HANGER_HALF - .024)]
    out += strip(bm, bar, .008, th, I['hanger'], M.to_3x3() @ A, smooth=True, round_=.002)
    # swivel ferrule and hook: up the front of the rail, over the top, the tip down the back
    out += tube(bm, [W(0, -.004), W(0, .010)], .0045, I['hook'], segs=8)
    rz = NECK_DROP; rr = RAIL['r'] + .0035
    hook = [W(0, .008), W(-.006, .020), W(-rr, rz - .004)]
    for k in range(1, 9):
        a = math.pi - k * (math.pi * 1.12) / 8
        hook.append(W(rr * math.cos(a), rz + rr * math.sin(a)))
    out += tube(bm, hook, .0022, I['hook'], segs=6)
    return out

# ---------------------------------------------------------------------------------------------------------- garments
# lengths: shoulder seam to hem (research table: shirt 76, tee 70-72, crewneck 66-70, hoodie 70, denim 62, bomber 65-68)
KINDS = {
    #            len   chest  hem    depth  hemdep sleeve  cuff  collar      band   folds (n, amp)  stiff
    'shirt':   dict(L=.76, ch=.262, hem=.258, b=.012, bh=.022, sl=.63, cuff=.065, collar='point', band=0, folds=(3, .006), crisp=.6),
    'ltee':    dict(L=.71, ch=.255, hem=.250, b=.009, bh=.015, sl=.62, cuff=0, collar='crew', band=0, folds=(5, .004), crisp=.2),
    'crew':    dict(L=.68, ch=.262, hem=.238, b=.018, bh=.020, sl=.61, cuff=.06, collar='crewrib', band=.06, folds=(4, .005), crisp=.1),
    'hoodie':  dict(L=.70, ch=.268, hem=.240, b=.026, bh=.030, sl=.59, cuff=.07, collar='hood', band=.065, folds=(4, .006), crisp=.1),
    'denim':   dict(L=.62, ch=.262, hem=.255, b=.024, bh=.030, sl=.64, cuff=.06, collar='point', band=.055, folds=(2, .006), crisp=.9),
    'bomber':  dict(L=.66, ch=.272, hem=.226, b=.030, bh=.030, sl=.63, cuff=.065, collar='rib', band=.06, folds=(3, .008), crisp=.4),
}
SH = .222   # shoulder seam half-width on the hanger

class Body:
    """the garment's torso as a function: P(t, u, side) on the front (side 1) or back (side -1) panel, t from the shoulder
    line (0) to the hem (1)."""
    def __init__(self, kind, M, seed):
        self.k = KINDS[kind]; self.kind = kind; self.M = M; self.rnd = random.Random(seed)
        r = self.rnd
        n, amp = self.k['folds']
        self.fold = [(r.uniform(.06, .13), r.uniform(0, 6.3), r.uniform(.7, 1.3) * amp) for _ in range(n)]
        self.backfold = [(r.uniform(.07, .14), r.uniform(0, 6.3), r.uniform(.6, 1.0) * amp) for _ in range(n)]
        self.sway = (r.uniform(-.006, .006), r.uniform(-.008, .008), r.uniform(-.03, .03))
        self.L = self.k['L']
    def half(self, t):
        k = self.k; a = lerp(SH, k['ch'], sstep(0, .30, t)) if t < .30 else lerp(k['ch'], k['hem'], sstep(.30, 1, t))
        if k['band'] and t > 1 - k['band'] / self.L - .06:   # blousing above a rib band, then the pull-in
            tb = 1 - k['band'] / self.L
            a += .012 * sstep(tb - .08, tb - .01, t) * (1 - sstep(tb - .01, tb + .01, t)) if self.kind == 'bomber' else 0
        return a
    def ztop(self, u):
        au = abs(u)
        if au < .07: return .004 - .010 * (au / .07) ** 2
        k = (au - .07) / (SH - .07)
        return -.006 - (ARM_DROP - .002) * clamp(k) ** 1.1
    def zhem(self, u):
        z = -self.L - .02 + self.ztop(SH) + .02
        if self.kind == 'shirt': z += .055 * (abs(u) / self.k['hem']) ** 2.2   # curved shirttail: the sides ride up
        return z + .004 * math.sin(u * 37 + self.sway[2] * 50)
    def depth(self, t, u):
        k = self.k
        b = lerp(.0045, k['b'], sstep(0, .10, t)) if t < .5 else lerp(k['b'], k['bh'], sstep(.5, 1, t))
        if k['band'] and t > 1 - k['band'] / self.L:   # rib band hugs
            b = lerp(b, b * .75, sstep(1 - k['band'] / self.L, 1 - k['band'] / self.L + .02, t))
        neck = {'point': .036, 'crew': .026, 'crewrib': .030, 'hood': .034, 'rib': .038}[k['collar']]
        b += (neck - .0045) * math.exp(-(u / .058) ** 2) * (1 - sstep(0, .16, t))
        return b
    def folds(self, t, u, side):
        z = t * self.L; g = sstep(.05, .5, t) * (1 + 1.2 * t)
        F = self.fold if side > 0 else self.backfold
        s = 0
        for lam, ph, amp in F:
            s += amp * math.sin(2 * math.pi * u / lam + ph + z * 2.5)
        # drag folds from the hanger tips towards the middle at the top
        s += .003 * math.sin(abs(u) * 40 - t * 18) * sstep(.02, .08, t) * (1 - sstep(.12, .3, t)) * (abs(u) > .08)
        return s * g
    def P(self, t, u, side):
        a = self.half(t); uu = clamp(u / a, -1, 1)
        edge = math.sqrt(max(0.0, 1 - uu ** 4)) ** .9
        w = side * self.depth(t, u) * edge
        w += side * self.folds(t, u, side) * edge ** 2
        zt, zh = self.ztop(u), self.zhem(u)
        z = lerp(zt, zh, t)
        sw0, sw1, tw = self.sway
        w += sw0 * t + sw1 * t * t; uw = u + tw * t * w   # a little sway and twist towards the hem
        return Vector((uw, w, z))
    def W(self, p): return self.M @ p

def garment(bm, kind, M, I, mat, rib=None, seed=1, extra=None):
    """one garment on a hanger (M = hanger_frame). mat: material key for the cloth, rib: for rib bands/collar."""
    B = Body(kind, M, seed); k = B.k; out = []
    NI, NJ = 32, 24
    ts = [(j / NJ) ** 1.25 for j in range(NJ + 1)]
    rows = []
    for t in ts:
        a = B.half(t); row = []
        for i in range(NI):
            th = 2 * math.pi * i / NI
            c = math.cos(th); s = 1 if math.sin(th) >= 0 else -1
            u = a * math.copysign(abs(c) ** .85, c)
            row.append(B.W(B.P(t, u, s if abs(math.sin(th)) > 1e-6 else (1 if i == 0 else -1))))
        rows.append(row)
    R, fs = grid(bm, rows, I[mat], closed=True)
    tb = 1 - k['band'] / B.L if k['band'] else 2
    for f in fs:   # rib band faces at the hem
        if rib and k['band'] and max(v.co.z for v in f.verts) < B.W(B.P(tb, 0, 1)).z + .002: f.material_index = I[rib]
    orient(fs, fs[NI * (NJ // 2) + NI // 4], B.M.to_3x3() @ Vector((0, 1, 0)))
    out += fs
    # the top: a cap over the neck and shoulders (the hanger is inside)
    out += [f for f in cap(bm, R[0], I[mat], center=B.W(Vector((0, 0, B.ztop(0) + .002))))]
    orient(out[-NI:], out[-NI + NI // 4], (0, 0, 1))
    # the hem: cloth thickness turned inside (3 mm), so the open hem shows an edge, not a hole
    inner = []
    for v in R[-1]:
        p = B.M.inverted() @ v.co; d = Vector((p.x, p.y, 0)); l = max(d.length, 1e-6)
        q = Vector((p.x - p.x / max(abs(p.x), 1e-6) * .003 * (abs(p.x) / l), p.y * max(0, 1 - .003 / max(abs(p.y), .003)), p.z + .028))
        inner.append(B.W(q))
    Rh, fh = grid(bm, [R[-1], inner], I[rib] if (rib and k['band']) else I[mat], closed=True)
    orient(fh, fh[NI // 4], B.M.to_3x3() @ Vector((0, -1, 0)))
    out += fh
    out += sleeves(bm, B, I, mat, rib)
    out += collar(bm, B, I, mat, rib)
    if kind in ('shirt', 'denim'): out += placket(bm, B, I, mat, extra)
    if kind == 'bomber': out += zipper(bm, B, I)
    if kind == 'denim': out += pockets_denim(bm, B, I, mat, extra)
    if kind == 'hoodie': out += hood(bm, B, I, mat); out += kangaroo(bm, B, I, mat); out += strings(bm, B, I)
    return out

def surf_patch(bm, B, u0, u1, t0, t1, side, lift, mi, nu=5, nt=6, bulge=0.0):
    """a panel laid on the body (pocket, placket): follows the surface, lifted `lift` off it, with a 2 mm edge down to it"""
    rows = []
    for j in range(nt + 1):
        t = lerp(t0, t1, j / nt); row = []
        for i in range(nu + 1):
            u = lerp(u0, u1, i / nu); p = B.P(t, u, side)
            e = math.sin(math.pi * i / nu) * math.sin(math.pi * j / nt)
            p.y += side * (lift + bulge * e)
            row.append(B.W(p))
        rows.append(row)
    R, fs = grid(bm, rows, mi)
    orient(fs, fs[len(fs) // 2], B.M.to_3x3() @ Vector((0, side, 0)))
    # the rim, down to the body
    ring = [R[0][i] for i in range(nu + 1)] + [R[j][nu] for j in range(1, nt + 1)] + [R[nt][i] for i in range(nu - 1, -1, -1)] + [R[j][0] for j in range(nt - 1, 0, -1)]
    base = []
    for v in ring:
        p = B.M.inverted() @ v.co; p.y -= side * (lift + .0015); base.append(B.W(p))
    Rr, fr = grid(bm, [ring, base], mi, closed=True)
    c = sum((v.co for v in ring), Vector()) / len(ring)
    if fr: orient(fr, fr[0], fr[0].calc_center_median() - c)
    return fs + fr

def placket(bm, B, I, mat, extra):
    """button-ups and the denim jacket: a front placket strip and buttons"""
    out = surf_patch(bm, B, -.017, .017, .06, .985 if B.kind == 'shirt' else 1 - B.k['band'] / B.L, 1, .0016, I[mat], nu=2, nt=14)
    n = 7 if B.kind == 'shirt' else 6
    for i in range(n):
        t = lerp(.08, .90 if B.kind == 'shirt' else .82, i / (n - 1))
        p = B.P(t, 0, 1); p.y += .0035
        c = B.W(p); nrm = (B.M.to_3x3() @ Vector((0, 1, 0))).normalized()
        out += tube(bm, [c - nrm * .0012, c + nrm * .0012], .0058 if B.kind == 'shirt' else .0075, I[(extra or {}).get('button', 'button')], segs=8)
    return out

def zipper(bm, B, I):
    out = surf_patch(bm, B, -.006, .006, .05, 1 - B.k['band'] / B.L + .01, 1, .0018, I['zip'], nu=1, nt=12)
    p = B.P(.07, 0, 1); p.y += .006
    out += strip(bm, [B.W(p + Vector((0, 0, .012))), B.W(p - Vector((0, 0, .02)))], .009, .003, I['hook'], B.M.to_3x3() @ Vector((0, 1, 0)), round_=.001)
    return out

def pockets_denim(bm, B, I, mat, extra):
    out = []
    for s in (-1, 1):
        u0, u1 = sorted((s * .035, s * .13))
        out += surf_patch(bm, B, u0, u1, .14, .27, 1, .002, I[mat], nu=4, nt=4, bulge=.002)          # the pocket
        out += surf_patch(bm, B, u0 - .003, u1 + .003, .125, .17, 1, .0042, I[mat], nu=4, nt=2)     # its flap
        p = B.P(.155, (u0 + u1) / 2, 1); p.y += .007; c = B.W(p); nrm = (B.M.to_3x3() @ Vector((0, 1, 0))).normalized()
        out += tube(bm, [c - nrm * .0012, c + nrm * .0012], .0075, I[(extra or {}).get('button', 'button')], segs=8)
    return out

def kangaroo(bm, B, I, mat):
    return surf_patch(bm, B, -.15, .15, .62, .9, 1, .0022, I[mat], nu=6, nt=4, bulge=.006)

def hood(bm, B, I, mat):
    """the hood lying down the back: a soft shell from the neck, about 33 cm long, bulging 6-8 cm"""
    rows = []; nu, nt = 8, 8
    for j in range(nt + 1):
        t = lerp(0.0, .46, j / nt); row = []
        wdt = .135 * math.sin(math.pi * lerp(.35, 1, j / nt)) ** .5
        for i in range(nu + 1):
            u = lerp(-wdt, wdt, i / nu); p = B.P(t, u, -1)
            e = (1 - (u / max(wdt, 1e-6)) ** 2) ** .6 * math.sin(math.pi * clamp(j / nt * 1.05)) ** .7
            p.y -= .065 * e + .003
            row.append(B.W(p))
        rows.append(row)
    R, fs = grid(bm, rows, I[mat])
    orient(fs, fs[len(fs) // 2], B.M.to_3x3() @ Vector((0, -1, 0)))
    return fs

def strings(bm, B, I):
    out = []
    for s in (-1, 1):
        top = B.P(.05, s * .032, 1); top.y += .006; path = []
        for k in range(6):
            q = top.copy(); q.z -= .055 * k; q.x += s * .004 * math.sin(k); q.y += .004 + .002 * k
            path.append(B.W(q))
        out += tube(bm, path, .0028, I['cord'], segs=5)
        out += tube(bm, [path[-1], path[-1] + (path[-1] - path[-2]).normalized() * .025], .0034, I['hook'], segs=5)
    return out

def sleeves(bm, B, I, mat, rib):
    """long sleeves hanging from the shoulder seams down the front of the body, flattened, cuff at the bottom"""
    k = B.k; out = []
    zsh = B.ztop(SH); L = k['sl'] * .93
    NC, NS = 14, 18
    for side in (-1, 1):   # -1: the sleeve at the front of the closet, +1 at the back
        r = random.Random(hash((B.kind, side)) & 0xffff)
        drift = r.uniform(-.012, .008); twist = r.uniform(-.2, .2); fw = r.uniform(.0, .008)
        rows = []
        for j in range(NS + 1):
            s = j / NS
            hw = lerp(.088, .064, sstep(0, 1, s)); hd = (lerp(.0055, .0045, s) + (.003 if B.kind in ('hoodie', 'bomber', 'crew', 'denim') else 0)) * lerp(.35, 1, sstep(0, .16, s))
            if k['cuff'] and s > 1 - k['cuff'] / L:   # cuff: a step out, then (rib) a pull-in
                if B.kind in ('crew', 'hoodie', 'bomber'): hw *= .86; hd *= .9
                else: hw += .003; hd += .0015
            if B.kind in ('crew', 'hoodie', 'bomber') and k['cuff']:
                sb = 1 - k['cuff'] / L; hw += .012 * sstep(sb - .15, sb - .02, s) * (1 - sstep(sb - .02, sb, s))
            uc_top = side * (SH - .036); uc = uc_top + side * drift * s
            row = []
            for i in range(NC):
                th = 2 * math.pi * i / NC; c, sn = math.cos(th), math.sin(th)
                v = -side * c   # +1 towards the outer edge
                u = uc + side * hw * c * (1 + .08 * math.sin(s * 9 + i))
                zt = lerp(zsh + .004, zsh - .16, clamp((1 - v) / 2))
                z = lerp(zt, zsh - L + .01 * math.sin(i), s ** 1.0)
                tb = clamp((-z) / B.L)
                front = B.depth(tb, u) * math.sqrt(max(0.0, 1 - min(1.0, abs(u) / B.half(tb)) ** 4)) ** .9 + B.k['folds'][1] * 1.1 + .003
                w = front + hd + sn * hd * (1 + .2 * math.sin(s * 11 + side))
                w += fw * s * .5 + .002 * math.sin(s * 7 + side * 2)
                q = Vector((u + twist * (w - front - hd) * s, w, z))
                row.append(B.W(q))
            rows.append(row)
        R, fs = grid(bm, rows, I[mat], closed=True)
        if rib and k['cuff'] and B.kind in ('crew', 'hoodie', 'bomber'):
            zc = (B.M.inverted() @ R[-1][0].co).z + k['cuff']
            for f in fs:
                if max((B.M.inverted() @ v.co).z for v in f.verts) < zc + .002: f.material_index = I[rib]
        orient(fs, fs[NC * (NS // 2) + NC // 4], B.M.to_3x3() @ Vector((0, 1, 0)))
        out += fs
        out += cap(bm, R[0], I[mat])
        orient(out[-NC:], out[-NC], (0, 0, 1))
        inner = []
        for v in R[-1]:
            c = sum((x.co for x in R[-1]), Vector()) / NC
            inner.append(v.co + (c - v.co) * .12 + Vector((0, 0, .025)))
        Rh, fh = grid(bm, [R[-1], inner], I[rib] if (rib and B.kind in ('crew', 'hoodie', 'bomber')) else I[mat], closed=True)
        if fh: orient(fh, fh[0], (sum((x.co for x in R[-1]), Vector()) / NC) - fh[0].calc_center_median())
        out += fh
    return out

def collar(bm, B, I, mat, rib):
    k = B.k; kind = k['collar']; out = []
    zc = B.ztop(0)
    ru, rw = {'point': (.064, .036), 'crew': (.058, .026), 'crewrib': (.060, .030), 'hood': (.062, .034), 'rib': (.066, .038)}[kind]
    h = {'point': .034, 'crew': .016, 'crewrib': .022, 'hood': .020, 'rib': .042}[kind]
    mi = I[rib] if (rib and kind in ('crewrib', 'rib', 'hood')) else I[mat]
    N = 28
    def ring(r_u, r_w, z, dw=0.0):
        return [B.W(Vector((r_u * math.cos(2 * math.pi * i / N), dw + r_w * math.sin(2 * math.pi * i / N), z))) for i in range(N)]
    lo = zc - .012
    o0, o1 = ring(ru, rw, lo, .004), ring(ru * .98, rw * .98, zc + h, .004)
    i1, i0 = ring(ru - .004, rw - .004, zc + h - .002, .004), ring(ru - .004, rw - .004, lo, .004)
    R, fs = grid(bm, [o0, o1, i1, i0], mi, closed=True)
    orient(fs[:N], fs[N // 4], B.M.to_3x3() @ Vector((0, 1, 0)))
    for f in fs[N:]: pass
    # the inner face must face inwards: check one face of the last band
    inner_band = fs[2 * N:]
    if inner_band:
        f = inner_band[N // 4]; c = B.W(Vector((0, .004, f.calc_center_median().z)))
        if f.normal.dot(c - f.calc_center_median()) < 0:
            for g in inner_band: g.normal_flip()
    top_band = fs[N:2 * N]
    if top_band and top_band[0].normal.z < 0:
        for g in top_band: g.normal_flip()
    out += fs
    if kind == 'point':   # the collar's fall: folded down over the band, open at the front, two points
        rows = []
        for j, (dz, dr) in enumerate(((h + .002, .003), (h - .014, .009), (h - .032, .013), (h - .046, .015))):
            row = []
            for i in range(N + 1):
                a = math.pi / 2 + .16 + (2 * math.pi - .32) * i / N   # from just left of the front, round the back, to just right
                pt = 1 - min(abs(a - (math.pi / 2 + .16)), abs(a - (math.pi / 2 + 2 * math.pi - .16))) / .7
                z = zc + dz - (.018 * clamp(pt) ** 1.5 if j == 3 else 0)
                row.append(B.W(Vector(((ru + dr) * math.cos(a), .004 + (rw + dr) * math.sin(a), z))))
            rows.append(row)
        R2, f2 = grid(bm, rows, I[mat])
        f = f2[N // 2]
        if f.normal.dot(f.calc_center_median() - B.W(Vector((0, .004, f.calc_center_median().z)))) < 0:
            for g in f2: g.normal_flip()
        out += f2
    return out

def trousers(bm, M, I, mat, seed=3):
    """chinos folded along the crease and laid over the hanger's bar: the hem half hangs at the front of the bar, the waist
    half (a little longer, wider at the seat) at the back"""
    r = random.Random(seed); out = []
    zb = -BAR_DROP; ro = .0105
    L1, L2 = .49, .56
    path = []   # (w, z) centre line, front leg end -> over the bar -> waist end
    for k in range(9):
        s = 1 - k / 8; path.append((ro + .016 * s * s + .003 * math.sin(s * 5), zb - L1 * s))
    for k in range(1, 8):
        a = k / 8 * math.pi; path.append((ro * math.cos(a), zb + ro * math.sin(a)))
    for k in range(9):
        s = k / 8; path.append((-ro - .022 * s * s - .003 * math.sin(s * 4), zb - L2 * s))
    n = len(path); tau = .0075
    rows = []
    for i, (w, z) in enumerate(path):
        a = path[min(i + 1, n - 1)]; b = path[max(i - 1, 0)]
        tw, tz = a[0] - b[0], a[1] - b[1]; l = math.hypot(tw, tz) or 1; nw, nz = tz / l, -tw / l
        s = i / (n - 1)
        half = lerp(.10, .118, sstep(0, .45, s)) if s < .5 else lerp(.118, .155, sstep(.55, 1, s))
        uo = .01 * sstep(.6, 1, s)
        ring = []
        for j in range(12):
            th = 2 * math.pi * j / 12; c, sn = math.cos(th), math.sin(th)
            u = uo + half * math.copysign(abs(c) ** .6, c)
            d = tau * sn * (1 - abs(c) ** 6) ** .5 + .0025 * math.sin(u * 60 + i * .6) * sstep(.0, .3, abs(s - .5)) * sn
            ring.append(M @ Vector((u, w + nw * d, z + nz * d)))
        rows.append(ring)
    R, fs = grid(bm, rows, I[mat], closed=True)
    f = fs[12 * 4 + 3]
    if f.normal.dot(f.calc_center_median() - M @ Vector((0, 0, zb - .2))) < -1 and False: pass
    mid = M @ Vector((0, 0, zb - .25))
    test = fs[12 * 4 + 3]
    if test.normal.dot(M.to_3x3() @ Vector((0, 1, 0))) * (1 if (M.inverted() @ test.calc_center_median()).y > 0 else -1) < 0:
        for g in fs: g.normal_flip()
    out += fs
    out += cap(bm, R[0], I[mat]); orient(out[-12:], out[-12], (0, 0, -1))
    out += cap(bm, R[-1], I[mat]); orient(out[-12:], out[-12], (0, 0, -1))
    # the waistband and two belt loops at the waist end
    zw = zb - L2
    for s2 in (-1, 1):
        u = .01 + s2 * .09; w = -ro - .022 - .009
        out += strip(bm, [M @ Vector((u, w, zw + .002)), M @ Vector((u, w, zw + .05))], .010, .003, I[mat], M.to_3x3() @ Vector((0, 1, 0)), round_=.001)
    return out

# ---------------------------------------------------------------------------------------------------------- folded stacks
def folded(bm, c, size, h, yaw, mi, seed, front=(-1, 0)):
    """one folded garment: a soft rounded slab (superquadric) with a crown, a rounded fold at the front and a layer
    groove round the front and sides. c = centre of its base (world), size = (depth x, width y)."""
    r = random.Random(seed)
    a, b = size[0] / 2, size[1] / 2
    NU, NV = 22, 8
    rows = []
    for j in range(NV + 1):
        ph = -math.pi / 2 + math.pi * j / NV
        cp, sp = math.cos(ph), math.sin(ph)
        row = []
        for i in range(NU):
            th = 2 * math.pi * i / NU; ct, st = math.cos(th), math.sin(th)
            e1, e2 = .35, .22   # flat top and bottom; rounded corners
            x = a * math.copysign(abs(cp) ** e1, cp) * math.copysign(abs(ct) ** e2, ct)
            y = b * math.copysign(abs(cp) ** e1, cp) * math.copysign(abs(st) ** e2, st)
            z = h / 2 * math.copysign(abs(sp) ** e1, sp)
            # front fold is rounder: pull the front-top and front-bottom corners in
            fx = clamp(-x / a); z *= 1 - .18 * fx ** 3 * abs(sp)
            # crown on top, sag at the front, a layer groove at mid height round the front and sides
            if sp > 0: z += h * .10 * (1 - (x / a) ** 2) * (1 - (y / b) ** 2)
            g = math.exp(-((z) / (h * .16)) ** 2) * cp ** 4
            x -= .002 * g * (x / a); y -= .002 * g * (y / b)
            x += r.uniform(-.0008, .0008); y += r.uniform(-.0008, .0008)
            row.append(Vector((x, y, z + h / 2)))
        rows.append(row)
    Mx = Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z')
    rows = [[Mx @ p for p in row] for row in rows]
    R, fs = grid(bm, rows, mi, closed=True)
    # close the poles
    fs += cap(bm, R[0], mi, center=Mx @ Vector((0, 0, 0))); fs += cap(bm, R[-1], mi, center=Mx @ Vector((0, 0, h * 1.08)))
    # (the pole caps have no area, so their normals can't say which way is out: build_all's outward() orients the slab)
    return fs

# ---------------------------------------------------------------------------------------------------------- shoes
SHOES = {
    # L: outside length, heel/fore: sole stack height, toe: toe spring, col: collar height at the heel, shaft: top of the
    # ankle opening, eyes: eyelet pairs, H: height over the toe box, welt: ledge, lug: tread depth
    'low':  dict(L=.300, heel=.032, fore=.017, toe=.010, col=.068, eyes=5, Hbox=.046, throat=.56, welt=0.0, lug=.0012, cup=.006),
    'high': dict(L=.302, heel=.030, fore=.019, toe=.010, col=.150, eyes=7, Hbox=.048, throat=.58, welt=0.0, lug=.0025, cup=.004),
    'boot': dict(L=.305, heel=.034, fore=.016, toe=.013, col=.165, eyes=6, Hbox=.052, throat=.60, welt=.0045, lug=.0045, cup=0.0),
}
# right foot outline (x along the length from the heel, y towards the big toe = medial), fractions of the length / metres
_MED = [(0.0, .004), (.03, .026), (.13, .038), (.27, .039), (.40, .034), (.50, .029), (.62, .040), (.72, .051), (.82, .049), (.895, .044), (.948, .035), (.982, .021), (.997, .006)]
_LAT = [(.997, .006), (.993, -.010), (.972, -.026), (.93, -.039), (.86, -.048), (.78, -.051), (.67, -.046), (.53, -.041), (.40, -.039), (.27, -.040), (.13, -.037), (.03, -.024), (0.0, .004)]

def _catmull(pts, n):
    """closed Catmull-Rom through pts, n samples"""
    out = []; m = len(pts)
    for i in range(n):
        f = i / n * m; k = int(f); t = f - k
        p0, p1, p2, p3 = (Vector(pts[(k + d) % m]) for d in (-1, 0, 1, 2))
        out.append(.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return out

def shoe_outline(L, n=96, grow=0.0):
    pts = [(x * L, y) for x, y in _MED[:-1]] + [(x * L, y) for x, y in _LAT[:-1]]
    o = _catmull(pts, n)
    if grow:
        c = sum(o, Vector((0.0, 0.0))) / len(o)
        o2 = []
        for i, p in enumerate(o):
            t = (o[(i + 1) % n] - o[i - 1]); nrm = Vector((t.y, -t.x)).normalized()
            if nrm.dot(p - c) < 0: nrm = -nrm
            o2.append(p + nrm * grow)
        o = o2
    return o

def _sole_z(S, x):
    """the sole's top and bottom at a point along the length (x in metres from the heel)"""
    L = S['L']; t = x / L
    bottom = S['toe'] * sstep(.62, 1.0, t) ** 2
    top = lerp(S['heel'], S['fore'], sstep(.25, .70, t)) + bottom
    return bottom, top

def shoe(bm, kind, Mw, I, mats, mirror=False):
    """one shoe. Mw: world matrix (local x = length from the heel, y = medial for a right shoe, z up from the floor).
    mirror: build the left shoe (y flipped). mats: dict of material keys for this pair."""
    S = SHOES[kind]; L = S['L']; out = []
    Y = -1 if mirror else 1
    P = lambda x, y, z: Mw @ Vector((x, Y * y, z))
    N = 96
    ol = shoe_outline(L, N, grow=S['welt'])        # the sole's edge
    ou = shoe_outline(L, N, grow=-.0025 if S['cup'] else 0)   # where the upper stands on it
    # ---- sole: bands from the floor up (a rounded bottom edge, a tread band, the midsole / cup wall, the top lip)
    rows = []
    bands = [(0.0, .002), (.0015, 0.0), (S['lug'] + .001, 0.0), (S['lug'] + .0025, .0006), ('mid', 0.0), ('top', 0.0), ('top+', .0015)]
    for bz, inset in bands:
        row = []
        for i, p in enumerate(ol):
            b, tz = _sole_z(S, p.x)
            if bz == 'mid': z = b + (tz - b) * .55
            elif bz == 'top': z = tz
            elif bz == 'top+': z = tz + .0012
            else: z = b + bz
            c = Vector((L * .5, 0)); d = (p - c); dl = d.length or 1
            ins = inset
            if bz != 0.0 and bz not in ('mid', 'top', 'top+') and bz < S['lug'] + .0012 and i % 2 == 0: ins += S['lug'] * .7   # tread notches round the edge
            if bz == 'mid' and S['cup'] and kind == 'low': ins += .0008   # the stitch groove on the cupsole wall
            q = p - d / dl * ins
            row.append(P(q.x, q.y, z))
        rows.append(row)
    R, fs = grid(bm, rows, I[mats['sole']], closed=True)
    for f in fs[N * 2:N * 4]:
        pass
    # tread / outsole band colour for the high-tops (gum) and boots (dark)
    if 'outsole' in mats:
        for f in fs[:N * 3]: f.material_index = I[mats['outsole']]
    if kind == 'boot':
        for f in fs[N * 4:]: f.material_index = I[mats['welt']]
    c0 = Mw @ Vector((L / 2, 0, S['fore'] / 2))
    orient(fs, fs[N * 4 + N // 4], fs[N * 4 + N // 4].calc_center_median() - c0)
    out += fs
    out += cap(bm, R[0], I[mats.get('outsole', mats['sole'])], smooth=False, center=P(L * .5, 0, 0.0)); orient(out[-N:], out[-N], (0, 0, -1))
    # the top of the sole inside the upper is hidden: close it lower (the insole sits above it)
    top_ring = R[-1]
    # ---- upper: ribs from the top of the sole up and over the last; the opening (collar + throat) left open
    K = 30
    xs = [L * (.004 + .990 * math.sin(k / K * math.pi / 2) ** 1.15) for k in range(K + 1)]
    def edge(x, sgn):
        """the upper's footprint edge at x (medial sgn=1, lateral -1) and its height there"""
        best = min(ou, key=lambda p: (abs(p.x - x) + (0 if (p.y - (.004 if x < L * .5 else .0)) * sgn > 0 else 1)))
        return best
    xt = S['throat'] * L; xa = (.30 if kind == 'low' else .28) * L
    def top_pt(x, sgn):
        """the top end of a rib: welded on the centre line over the vamp/toe, the collar's edge in the opening"""
        t = x / L; b, tz = _sole_z(S, x)
        box = S['Hbox']; H = tz + lerp(box - .012, box + .006, sstep(.62, .95, 1 - t + .58))   # rises from the toe to the throat
        H = tz + box * (1 - .55 * sstep(.86, 1.0, t)) + .022 * (1 - sstep(.45, .80, t))
        yc = .008 * sstep(.5, 1, t)
        if x >= xt: return Vector((x, yc, H)), True
        g = .013 + .004 * sstep(xa, xt, x)                             # half the gap between the eyelet rows
        e = edge(x, sgn)
        coll = S['col'] - .004 * sstep(.05, .2, t)                       # the collar line
        if kind != 'low': coll = S['col'] - .03 * sstep(.15, .30, t) * 0 + (.02 if t < .08 else 0) * 0
        if x >= xa:   # the lacing: the quarters' edges either side of the tongue
            z = lerp(H - .004, coll if kind != 'low' else H + .006, sstep(xt, xa, x) ** 1.5) if kind != 'low' else H - .003 + .01 * sstep(xt, xa, x)
            return Vector((x, yc + sgn * g, z)), False
        # the ankle opening: the collar sweeps from the lacing round the heel
        k = sstep(xa, 0, x)
        wy = lerp(yc + sgn * g, e.y - sgn * (.010 if kind == 'low' else .014), sstep(0, .6, k))
        z0 = H - .003 + .01 if kind == 'low' else coll
        z = lerp(z0, coll + (.004 if t < .04 else 0), k)
        return Vector((x + (.006 if (kind != 'low' and t < .1) else 0), wy, z)), False
    ribs = []
    V = 10 if kind == 'low' else 14
    # perimeter of ribs: lateral heel->toe, the toe tip, medial toe->heel, the heel back
    order = [(x, -1) for x in xs] + [(x, 1) for x in reversed(xs)]
    tops = {}
    for x, sgn in order:
        e = edge(x, sgn); b, tz = _sole_z(S, e.x)
        T, weld = top_pt(x, sgn)
        key = ('w', round(x, 6)) if weld else None
        base = Vector((e.x, e.y, tz - .002))
        col = []
        for v in range(V + 1):
            s = v / V
            fz = math.sin(s * math.pi / 2) ** (1.0 if weld else .8)
            fh = (1 - math.cos(s * math.pi / 2)) ** (1.0 if weld else 1.6)
            q = Vector((lerp(base.x, T.x, fh), lerp(base.y, T.y, fh), lerp(base.z, T.z, fz)))
            # a slight outward bulge over the toe box and the heel counter
            bul = .004 * math.sin(s * math.pi) * (sstep(.8, 1, x / L) + sstep(.15, 0, x / L))
            d = Vector((q.x - L / 2, q.y, 0)); d.normalize()
            q += d * bul
            col.append(q)
        ribs.append((col, key))
    # verts (welded tops shared)
    VV = []
    for col, key in ribs:
        vs = [bm.verts.new(P(q.x, q.y, q.z)) for q in col[:-1]]
        if key is not None:
            if key not in tops: tops[key] = bm.verts.new(P(col[-1].x, col[-1].y, col[-1].z))
            vs.append(tops[key])
        else:
            vs.append(bm.verts.new(P(col[-1].x, col[-1].y, col[-1].z)))
        VV.append(vs)
    up = []
    nR = len(VV)
    xr = [order[r][0] / L for r in range(nR)]
    for r in range(nR):
        a, b2 = VV[r], VV[(r + 1) % nR]
        t = max(xr[r], xr[(r + 1) % nR]); t0 = min(xr[r], xr[(r + 1) % nR])
        open_ = ribs[r][1] is None and ribs[(r + 1) % nR][1] is None
        for v in range(V):
            m = mats['upper']   # colour regions follow the mesh rows: toe cap, heel counter, collar band
            if kind == 'high' and (t0 > .80 or t < .17 or (open_ and v >= V - 3)): m = mats['overlay']
            if kind == 'boot' and t0 > .80: m = mats['toecap']
            if kind == 'low' and t < .12 and v >= V - 4: m = mats['heeltab']
            f = face(bm, [a[v], a[v + 1], b2[v + 1], b2[v]], I[m])
            if f: up.append(f)
    test = up[V * (K // 2) + V // 3]
    orient(up, test, test.calc_center_median() - Mw @ Vector((L / 2, 0, .04)))
    out += up
    # ---- the collar's padded rim and the lining down to the insole (the opening's edge loop)
    edge_loop = [VV[r][-1] for r in range(nR) if ribs[r][1] is None]
    # order: lateral side from the throat back, round the heel, medial side forward
    lat = [VV[r][-1] for r in range(K + 1) if ribs[r][1] is None]
    med = [VV[r][-1] for r in range(K + 1, nR) if ribs[r][1] is None]
    loop = list(reversed(lat)) + med   # throat (lateral) -> heel -> throat (medial)
    loop = lat[::-1] + med if False else loop
    loopP = [Mw.inverted() @ v.co for v in loop]
    ring1, ring2 = [], []
    pad = .008 if kind == 'low' else (.010 if kind == 'high' else .004)
    for q in loopP:
        d = Vector((q.x - L * .32, q.y * Y, 0)); d.z = 0; dl = d.length or 1
        inn = Vector((q.x - d.x / dl * pad, q.y * Y - d.y / dl * pad, q.z - .004))
        ring1.append(P(inn.x, inn.y, inn.z))
        ring2.append(P(inn.x, inn.y, _sole_z(S, q.x)[1] + .012))
    Rl, fl = grid(bm, [loop, ring1, ring2], I[mats['lining']], closed=False)
    if fl:
        f = fl[len(fl) // 2]; cc = Mw @ Vector((L * .32, 0, f.calc_center_median().z))
        if f.normal.dot(cc - f.calc_center_median()) < 0 and False: pass
        # rim faces point up, lining faces inwards
        for g in fl:
            m = g.calc_center_median(); ins = Mw @ Vector((L * .32, 0, (Mw.inverted() @ m).z))
            if g.normal.dot(ins - m) < -.2 and g.normal.z < .3:
                g.normal_flip()
        out += fl
    # insole: seen through the opening
    ins_ol = shoe_outline(L, 40, grow=-.008)
    ring = [bm.verts.new(P(p.x, p.y, _sole_z(S, p.x)[1] + .010)) for p in ins_ol]
    fi = cap(bm, ring, I[mats['insole']], smooth=False)
    if fi and fi[0].normal.dot(Mw.to_3x3() @ Vector((0, 0, 1))) < 0:
        for g in fi: g.normal_flip()
    out += fi
    # ---- tongue: from inside the throat up between the eyelet rows, padded
    tt = []
    for k in range(8):
        s = k / 7
        x = lerp(xt + .01, xa - (.025 if kind == 'low' else .045), s)
        b, tz = _sole_z(S, x); topz = top_pt(xt, 1)[0].z
        z = lerp(topz - .006, (S['col'] + .022) if kind == 'low' else S['col'] + .012, s ** 1.2)
        tt.append((x, z))
    trow = []
    for x, z in tt:
        row = []
        for j in range(8):
            th = 2 * math.pi * j / 8; c, sn = math.cos(th), math.sin(th)
            hw = .021 + .004 * sn * 0
            row.append(P(x + .004 * sn, .006 + hw * math.copysign(abs(c) ** .5, c), z + .005 * sn))
        trow.append(row)
    Rt, ft = grid(bm, trow, I[mats['tongue']], closed=True)
    ft += cap(bm, Rt[-1], I[mats['tongue']])
    t0 = ft[len(ft) // 3]
    orient(ft, t0, t0.calc_center_median() - Mw @ Vector((tt[len(tt) // 2][0], .006 * Y, tt[len(tt) // 2][1])))
    out += ft
    # ---- eyelets and laces criss-crossing over the tongue
    n = S['eyes']; eyes = []
    for k in range(n):
        x = lerp(xt - .012, xa + (.005 if kind == 'low' else -.01), k / (n - 1))
        row = []
        for sgn in (-1, 1):
            T, _ = top_pt(x, sgn); q = Vector((T.x, T.y + sgn * .004, T.z + .0015))
            row.append(q)
        eyes.append(row)
    for row in eyes:
        for q in row:
            c = P(q.x, q.y, q.z)
            out += tube(bm, [c - Mw.to_3x3() @ Vector((0, 0, .001)), c + Mw.to_3x3() @ Vector((0, 0, .0012))], .0032 if kind != 'boot' else .0036, I[mats['eyelet']], segs=6)
    lw = .0075 if kind != 'boot' else .0035
    for k in range(n - 1):
        for a, b in ((eyes[k][0], eyes[k + 1][1]), (eyes[k][1], eyes[k + 1][0])):
            path = []
            for s in (0, .33, .66, 1):
                q = a.lerp(b, s); q.z += .004 + .006 * math.sin(s * math.pi)
                path.append(P(q.x, q.y, q.z))
            if kind == 'boot': out += tube(bm, path, .0018, I[mats['lace']], segs=5, closed_ends=False)
            else: out += strip(bm, path, lw, .0016, I[mats['lace']], Mw.to_3x3() @ Vector((0, 0, 1)), smooth=True)
    # bow at the top
    top = (eyes[-1][0] + eyes[-1][1]) / 2; top.z += .01
    for sgn in (-1, 1):
        loop_pts = []
        for k in range(7):
            a = k / 6 * math.pi * 2
            loop_pts.append(P(top.x - .014 - .012 * math.sin(a / 2) + .0, top.y + sgn * (.004 + .018 * math.sin(a / 2) ** .7), top.z + .006 * math.sin(a)))
        if kind == 'boot': out += tube(bm, loop_pts, .0018, I[mats['lace']], segs=5, closed_ends=False)
        else: out += strip(bm, loop_pts, lw * .9, .0016, I[mats['lace']], Mw.to_3x3() @ Vector((0, 0, 1)), smooth=True)
        tail = [P(top.x - .006, top.y + sgn * .006, top.z), P(top.x + .004, top.y + sgn * .03, top.z - .02), P(top.x + .012, top.y + sgn * .045, top.z - .05)]
        if kind == 'boot': out += tube(bm, tail, .0018, I[mats['lace']], segs=5, closed_ends=False)
        else: out += strip(bm, tail, lw * .9, .0016, I[mats['lace']], Mw.to_3x3() @ Vector((0, 0, 1)), smooth=True)
    if kind == 'boot':   # pull tab at the back
        out += strip(bm, [P(-.004, 0, S['col'] - .03), P(-.008, 0, S['col'] + .012)], .02, .003, I[mats['welt']], Mw.to_3x3() @ Vector((1, 0, 0)), round_=.001)
    return out


# ---------------------------------------------------------------------------------------------------------- the layout
# materials: key -> (material name, sRGB hex, roughness, metallic, fabric look). Warm palette of the room (sand, oat, ecru,
# cognac, taupe, teal accent, navy). 'fabric' picks the procedural micro texture in room_closet_edits.py.
MATS = {
    'hanger': ('cl2_hanger_velvet', '#6e5a49', .95, 0, 'velvet'), 'hook': ('cl2_hook_chrome', '#c9c7c2', .25, 1, None),
    'button': ('cl2_button_pearl', '#ebe6dc', .4, 0, None), 'copper': ('cl2_button_copper', '#9a6a3a', .35, 1, None),
    'zip': ('cl2_zip_dark', '#2c2b28', .5, 0, None), 'cord': ('cl2_cord_oat', '#d9cfbd', .9, 0, 'knit'),
    'oxford_w': ('cl2_oxford_white', '#ece8df', .8, 0, 'oxford'), 'oxford_b': ('cl2_oxford_blue', '#a3b8cf', .8, 0, 'oxford'),
    'tee_rust': ('cl2_tee_rust', '#9c5a3c', .9, 0, 'jersey'), 'knit_oat': ('cl2_knit_oat', '#cbb99b', .95, 0, 'knit'),
    'knit_rib': ('cl2_knit_oat_rib', '#bba88a', .95, 0, 'rib'), 'hoodie': ('cl2_hoodie_heather', '#8d8984', .95, 0, 'heather'),
    'hoodie_rib': ('cl2_hoodie_rib', '#7f7b76', .95, 0, 'rib'), 'bomber': ('cl2_bomber_olive', '#57603f', .55, 0, 'nylon'),
    'bomber_rib': ('cl2_bomber_rib', '#33362a', .9, 0, 'rib'), 'denim': ('cl2_denim_mid', '#5a7194', .85, 0, 'twill'),
    'chino': ('cl2_chino_khaki', '#a8916b', .85, 0, 'twill'),
    'fold_cream': ('cl2_fold_cream', '#d8cdb6', .9, 0, 'jersey'), 'fold_char': ('cl2_fold_charcoal', '#3d3d40', .9, 0, 'jersey'),
    'fold_denim': ('cl2_fold_denim', '#4a5f7d', .85, 0, 'twill'), 'fold_rust': ('cl2_fold_rust', '#9c5a3c', .9, 0, 'jersey'),
    'fold_knit': ('cl2_fold_knit', '#cbb99b', .95, 0, 'knit'),
    # white leather low-tops
    'lo_upper': ('cl2_low_leather_white', '#ece7dc', .5, 0, 'leather'), 'lo_sole': ('cl2_low_cupsole', '#f1ede4', .6, 0, None),
    'lo_tab': ('cl2_low_heel_tab', '#3f5a52', .55, 0, 'leather'), 'lo_lace': ('cl2_low_lace', '#f3f1ec', .9, 0, None),
    'lo_lining': ('cl2_low_lining', '#d6d0c4', .9, 0, None), 'lo_insole': ('cl2_low_insole', '#9b8f7d', .9, 0, None),
    'eyelet_w': ('cl2_eyelet_white', '#e4dfd5', .5, 0, None),
    # basketball high-tops: cream, burgundy overlays, gum outsole
    'hi_upper': ('cl2_high_cream', '#e6dccb', .55, 0, 'leather'), 'hi_over': ('cl2_high_burgundy', '#6e2a30', .5, 0, 'leather'),
    'hi_sole': ('cl2_high_midsole', '#efe9dd', .6, 0, None), 'hi_gum': ('cl2_high_gum', '#b07a43', .6, 0, None),
    'hi_lace': ('cl2_high_lace', '#efe8da', .9, 0, None), 'hi_lining': ('cl2_high_lining', '#3b2a2a', .9, 0, None),
    'hi_insole': ('cl2_high_insole', '#5b4b45', .9, 0, None), 'eyelet_d': ('cl2_eyelet_dark', '#2b2726', .4, 1, None),
    # brown leather boots
    'bt_upper': ('cl2_boot_leather', '#74482a', .45, 0, 'leather'), 'bt_toe': ('cl2_boot_toecap', '#663f24', .45, 0, 'leather'),
    'bt_welt': ('cl2_boot_welt', '#3b2719', .6, 0, None), 'bt_sole': ('cl2_boot_sole', '#2a211c', .8, 0, None),
    'bt_lace': ('cl2_boot_lace', '#4a3426', .7, 0, None), 'bt_lining': ('cl2_boot_lining', '#a67c55', .8, 0, 'leather'),
    'bt_insole': ('cl2_boot_insole', '#7a5a40', .8, 0, None), 'eyelet_b': ('cl2_eyelet_brass', '#6f6450', .35, 1, None),
}

# along the rail from the left end (the floor-lamp end, y -3.77) to the right end: trousers on a bar hanger, two button-ups,
# a long-sleeve tee, a crewneck, a hoodie, a bomber and a denim jacket
GARMENTS = [('trousers', 'chino', None), ('shirt', 'oxford_w', None), ('shirt', 'oxford_b', None), ('ltee', 'tee_rust', None),
            ('crew', 'knit_oat', 'knit_rib'), ('hoodie', 'hoodie', 'hoodie_rib'), ('bomber', 'bomber', 'bomber_rib'), ('denim', 'denim', None)]
RAIL_Y = (-3.806, -4.894)   # usable rail between the end flanges

def _extent(build):
    tmp = bmesh.new(); I = {k: 0 for k in MATS}
    fs = build(tmp, I); ys = [v.co.y for f in fs for v in f.verts]
    tmp.free(); return min(ys), max(ys)

def build_all(bm, I, log=print):
    before = set(bm.faces)
    """everything new in the closet, placed; returns [(item name, faces)]"""
    items = []
    rnd = random.Random(7)
    # garments: measure each one's depth along the rail, then space them with 1-3 cm between neighbours
    specs = []
    for i, (kind, m, rib) in enumerate(GARMENTS):
        yaw = rnd.uniform(-.06, .06); tilt = rnd.uniform(-.02, .02)
        def mk(b, II, kind=kind, m=m, rib=rib, yaw=yaw, tilt=tilt, i=i):
            M = hanger_frame(0.0, yaw, tilt)
            f = hanger(b, M, II)
            f += trousers(b, M, II, m, seed=i) if kind == 'trousers' else garment(b, kind, M, II, m, rib, seed=11 + i, extra={'button': 'copper' if kind == 'denim' else 'button'})
            return f
        lo, hi = _extent(mk); specs.append((kind, m, rib, yaw, tilt, lo, hi, i))
    total = sum(hi - lo for *_, lo, hi, _i in specs); room = RAIL_Y[0] - RAIL_Y[1]
    gap = max(.008, (room - total) / (len(specs) + 1))
    log('rail: garments take %.3f m of %.3f, gap %.3f' % (total, room, gap))
    y = RAIL_Y[0] - gap * .6
    for kind, m, rib, yaw, tilt, lo, hi, i in specs:
        jit = rnd.uniform(-.3, .3) * gap
        yc = y - hi - jit * .5
        M = hanger_frame(yc, yaw, tilt)
        f = hanger(bm, M, I); items.append(('hanger %d' % i, f))
        if kind == 'trousers': g = trousers(bm, M, I, m, seed=i)
        else: g = garment(bm, kind, M, I, m, rib, seed=11 + i, extra={'button': 'copper' if kind == 'denim' else 'button'})
        items.append(('%s (%s) at y %.3f' % (kind, m, yc), g))
        y = yc + lo - gap
    # folded stacks on the shelf (top 1.718): same places as before, soft
    zt = 1.718; r2 = random.Random(5)
    for cx, cy, sz, stack in ((6.425, -4.66, (.29, .28), (('fold_char', .042), ('fold_denim', .052), ('fold_knit', .07))),
                              (6.435, -4.345, (.28, .25), (('fold_cream', .04), ('fold_rust', .038), ('fold_char', .042)))):
        z = zt
        for k, (m, h) in enumerate(stack):
            c = Vector((cx + r2.uniform(-.008, .008) - .003 * k, cy + r2.uniform(-.008, .008), z))
            items.append(('folded %s' % m, folded(bm, c, (sz[0] + r2.uniform(-.01, .01), sz[1] + r2.uniform(-.01, .01)), h, r2.uniform(-.05, .05), I[m], seed=k + 20)))
            z += h * .94
    # shoes on the floor (z .05), heels to the back wall (x 6.682), toes to the room; right shoe on the +y side of a pair
    pairs = (('low', -3.930, (.05, -.03), {'upper': 'lo_upper', 'sole': 'lo_sole', 'heeltab': 'lo_tab', 'lace': 'lo_lace', 'lining': 'lo_lining', 'insole': 'lo_insole', 'tongue': 'lo_upper', 'eyelet': 'eyelet_w'}),
             ('high', -4.212, (-.06, -.09), {'upper': 'hi_upper', 'overlay': 'hi_over', 'sole': 'hi_sole', 'outsole': 'hi_gum', 'lace': 'hi_lace', 'lining': 'hi_lining', 'insole': 'hi_insole', 'tongue': 'hi_upper', 'eyelet': 'eyelet_d'}),
             ('boot', -4.505, (.03, .07), {'upper': 'bt_upper', 'toecap': 'bt_toe', 'welt': 'bt_welt', 'sole': 'bt_welt', 'outsole': 'bt_sole', 'lace': 'bt_lace', 'lining': 'bt_lining', 'insole': 'bt_insole', 'tongue': 'bt_upper', 'eyelet': 'eyelet_b'}))
    for kind, yc, (yr, yl), mats in pairs:
        for side, dy, yaw, back in ((1, .058, yr, 0.0), (-1, -.058, yl, .012)):
            Mw = Matrix.Translation((6.650 - back, yc + dy, .05)) @ Matrix.Rotation(math.pi + yaw, 4, 'Z')
            items.append(('%s %s shoe' % (kind, 'right' if side > 0 else 'left'), shoe(bm, kind, Mw, I, mats, mirror=side < 0)))
    n, fl = outward(bm, [f for f in bm.faces if f not in before])
    log('closed pieces oriented outwards: %d (%d were inside out)' % (n, fl))
    return items
