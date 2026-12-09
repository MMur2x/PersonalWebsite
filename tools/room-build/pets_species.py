# The pets other than the cat (and the cat's spec on the shared recipe). Run after pets_build.py, in its globals
# (pets_run.py does both). Shapes, poses and proportions: docs/pets-research.md.


# ================================================================================================ every curled furry pet
def curl_spec(name, J, E, info, ear, eye_r, faces, tex='fur', whiskers=False, extra_anims=None):
    """The cat's rig and regions for any curled pet built on the same joint names (sp0..sp7, head, cheek*, muzzle, nose,
    t0.., legs, belly; long-coat fringes: ruff, tp* on the tail, flf/hlf behind the legs)."""
    fd, side = info['fd'], info['side']
    spine = ['sp%d' % i for i in range(8)]
    tail = sorted([k for k in J if k[0] == 't' and k[1:].isdigit()], key=lambda k: int(k[1:]))
    bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)]
    for i in range(7): bones.append(('spine%d' % i, J[spine[i]][0], J[spine[i + 1]][0], 'root' if i == 0 else 'spine%d' % (i - 1)))
    bones += [('neck', J['sp7'][0], J['head'][0], 'spine6'), ('head', J['head'][0], J['nose'][0], 'neck'),
              ('breath', J['belly'][0], J['belly'][0] + Vector((0, 0, .03)), 'spine3'),
              ('tail0', J['sp0'][0], J['t0'][0], 'spine0')]
    for i in range(1, len(tail)): bones.append(('tail%d' % i, J[tail[i - 1]][0], J[tail[i]][0], 'tail%d' % (i - 1)))
    pcs, pb, eyes = face_pieces(info, eye_r=eye_r, **ear)
    bones += pb
    if whiskers:   # a hamster's whiskers: thin strips from the muzzle, on their own bones
        for sg, L in ((1, 'L'), (-1, 'R')):
            base = J['muzzle'][0] + side * sg * info['hr'] * .3 + UP * info['hr'] * .05
            V, F = [], []
            for k in range(4):
                d = (fd * .55 + side * sg * .8 + UP * (.15 - k * .12)).normalized(); tip = base + d * info['hr'] * 1.5
                n = UP.cross(d).normalized() * .0006
                o = len(V); V += [base - n, base + n, tip + n * .3, tip - n * .3]; F.append((o, o + 1, o + 2, o + 3))
            pcs.append({'V': V, 'F': F, 'region': REG['whisker'], 'bone': 'whisk_' + L})
            bones.append(('whisk_' + L, base, base + side * sg * .01, 'head'))
    HEAD = {'head', 'cheekL', 'cheekR', 'muzzle', 'nose'}
    isT = lambda k: k[0] == 't' and k[1:].isdigit()

    def edge_bone(a, b):
        if a.startswith('sp') and b.startswith('sp'): return 'spine%d' % min(int(a[2:]), int(b[2:]))
        if (a, b) == ('sp7', 'head'): return 'neck'
        if a in HEAD and b in HEAD: return 'head'
        if (a, b) == ('sp0', 't0'): return 'tail0'
        if isT(a) and isT(b): return 'tail%d' % int(b[1:])
        if b.startswith('tp'): return 'tail%d' % max(0, min(len(tail) - 1, int(b[2:])))
        if a == 'ruff' or b == 'ruff': return 'spine6'
        if a in ('sp6', 'sp5') or a.startswith('f') or b.startswith('flf'): return 'spine5'
        if a == 'sp3' and b == 'belly': return 'spine3'
        return 'spine0'

    def edge_region(a, b, t):
        if a in HEAD and b in HEAD: return REG['muzzle'] if 'muzzle' in (a, b) and t > .5 or 'nose' in (a, b) else REG['head']
        if (a, b) == ('sp7', 'head'): return REG['head'] if t > .6 else REG['body']
        if isT(a) or isT(b) or b.startswith('tp'): return REG['tail']
        if b.endswith('paw'): return REG['paw'] if t > .5 else REG['leg']
        if a.startswith(('fl', 'fr', 'hl')) or b.startswith(('flf', 'hlf')): return REG['leg']
        if b == 'belly': return REG['belly']
        return REG['body']

    def dorsal(q, a, b):
        if a in HEAD or b in HEAD or isT(a): return UP.copy()
        r = Vector((q.x, q.y, 0)); r = r.normalized() if r.length > 1e-6 else Vector((1, 0, 0))
        return (r + UP * .5).normalized()

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (38, ('s', 1.07)), (96, ('s', 1.0))]})
        clip(arm, 'ear', {'ear_L': [(0, qrot(arm, 'ear_L', fd, 0)), (3, qrot(arm, 'ear_L', fd, -18)), (6, qrot(arm, 'ear_L', fd, -3)),
                                    (9, qrot(arm, 'ear_L', fd, -13)), (16, qrot(arm, 'ear_L', fd, 0))]})
        k = {}; n = len(tail)
        for j, a in ((n - 3, 6), (n - 2, 10), (n - 1, 15)):
            if j < 1: continue
            bn = 'tail%d' % j
            k[bn] = [(0, qrot(arm, bn, UP, 0)), (7, qrot(arm, bn, UP, a)), (13, qrot(arm, bn, UP, -a * .3)), (22, qrot(arm, bn, UP, 0))]
        clip(arm, 'tail', k)
        clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, 20))],
                           'head': [(0, qrot(arm, 'head', side, 0)), (14, qrot(arm, 'head', side, 10))]})
        ek = {}
        for L in 'LR':
            ek['lid_u' + L] = [(0, qrot(arm, 'lid_u' + L, side, 0)), (10, qrot(arm, 'lid_u' + L, side, 62))]
            ek['lid_d' + L] = [(0, qrot(arm, 'lid_d' + L, side, 0)), (10, qrot(arm, 'lid_d' + L, side, -36))]   # open clear of the iris (at -22 its edge cut across it)
        clip(arm, 'eyes', ek)
        if extra_anims: extra_anims(arm, sp)

    return {'name': name, 'J': J, 'E': E, 'path': ['nose', 'muzzle', 'head'] + spine[::-1] + tail, 'edge_bone': edge_bone, 'edge_region': edge_region,
            'dorsal': dorsal, 'bones': bones, 'pieces': pcs, 'torso': {'spine1', 'spine2', 'spine3', 'spine4', 'spine5'},
            'nose': (J['nose'][0], info['hr'] * .26), 'faces': faces, 'anims': anims, 'info': info, 'tex': tex}


def cat_spec(kitten=False):
    J, E, info = cat_graph(kitten)
    return curl_spec('cat_kitten' if kitten else 'cat_adult', J, E, info,
                     ear=dict(ear_h=.042 if kitten else .047, ear_r=.021 if kitten else .023, ear_up=.70, ear_out=.46, ear_tilt=(.85, .3, .25),
                              # a cat's eyes face forward (the orbits converge: wide binocular overlap) and are very large for the
                              # skull; a kitten's are larger still for its head. About one eye's width apart, level with the cheekbones.
                              eye_fwd=(.8, .4, .16), eye_dir=.22, eye_out=.3),
                     eye_r=.0092 if kitten else .0095, faces=2600 if kitten else 3000)


# ------------------------------------------------------------------------------------------------ the dog
def dog_graph(puppy=False, long=False):
    """The curled dog ("donut"): legs tucked, the nose on the hind legs and tail. Puppy: rounder, bigger head for the body,
    short muzzle, big paws (docs/pets-research.md). Long coat: a fuller neck and chest, fringes behind the legs, a plumed tail."""
    k = puppy
    R = .112 if k else .148; g = .6 if k else .84; sink = .016 * g   # adult: a medium dog (a Labrador's head on a smaller body reads as a puppy)
    hr = .052 if k else .064
    J = {}
    spine = [(-150, .095), (-118, .105), (-82, .112), (-46, .112), (-10, .108), (24, .1), (54, .088), (76, .07)]
    for i, (th, r) in enumerate(spine):
        r *= g; J['sp%d' % i] = (P(th, R, r - sink), r)
    face = math.radians(100 + 90 + 22)
    fd = Vector((math.cos(face), math.sin(face), 0)); side = fd.cross(UP)
    hc = P(104, R + .004, hr + .012 * g + .006)
    J['head'] = (hc, hr)
    J['cheekL'] = (hc + side * hr * .4 + fd * hr * .2 - UP * hr * .2, hr * .6)
    J['cheekR'] = (hc - side * hr * .4 + fd * hr * .2 - UP * hr * .2, hr * .6)
    mz = .62 if k else 1.0   # muzzle length
    J['muzzle'] = (hc + fd * hr * (.75 + .55 * mz) - UP * hr * .3, hr * (.5 if k else .48))
    J['nose'] = (hc + fd * hr * (.95 + .85 * mz) - UP * hr * .2, hr * .24)
    tail = [(-160, 1.38, .032), (-176, 1.33, .03), (166, 1.3, .027), (148, 1.31, .024), (131, 1.36, .02), (117, 1.45, .016)]
    for i, (th, f, rad) in enumerate(tail):
        J['t%d' % i] = (P(th, R * f, rad * g + .002), rad * g)
    pw = 1.2 if k else 1.0
    J['fl_up'] = (P(66, R - .05 * g, .04 * g), .038 * g); J['fl_paw'] = (P(108, R - .045 * g, .025 * g), .027 * g * pw)
    J['fr_up'] = (P(56, R - .08 * g, .03 * g), .036 * g); J['fr_paw'] = (P(98, R - .085 * g, .022 * g), .026 * g * pw)
    J['hl_th'] = (P(-136, R - .045 * g, .09 * g), .085 * g); J['hl_hock'] = (P(-98, R - .1 * g, .032 * g), .032 * g)
    J['hl_paw'] = (P(-64, R - .105 * g, .024 * g), .027 * g * pw)
    J['belly'] = (Vector((0, 0, .045 * g)), .07 * g)
    E = [('sp%d' % i, 'sp%d' % (i + 1)) for i in range(7)] + [('sp7', 'head'), ('head', 'cheekL'), ('head', 'cheekR'), ('head', 'muzzle'), ('muzzle', 'nose'), ('sp0', 't0')] + [('t%d' % i, 't%d' % (i + 1)) for i in range(5)]
    E += [('sp6', 'fl_up'), ('fl_up', 'fl_paw'), ('sp5', 'fr_up'), ('fr_up', 'fr_paw'), ('sp1', 'hl_th'), ('hl_th', 'hl_hock'), ('hl_hock', 'hl_paw'), ('sp3', 'belly')]
    if long:
        J['ruff'] = (P(64, R + .02 * g, .07 * g), .1 * g); E.append(('sp6', 'ruff'))
        for i, (th, f, rad) in enumerate(tail):   # the plume: long hair hanging from the underside and outside of the tail
            J['tp%d' % i] = (P(th, R * f + .03 * g, max(.012, rad * g * .5)), rad * g * 1.25 + .006); E.append(('t%d' % i, 'tp%d' % i))
        for i in range(5): E.append(('tp%d' % i, 'tp%d' % (i + 1)))
        J['flf'] = (P(80, R, .03 * g), .034 * g); E.append(('fl_up', 'flf'))
        J['hlf'] = (P(-118, R + .005 * g, .05 * g), .05 * g); E.append(('hl_th', 'hlf'))
    return J, E, {'fd': fd, 'side': side, 'hc': hc, 'hr': hr, 'R': R, 'g': g}


def dog_spec(puppy=False, long=False):
    J, E, info = dog_graph(puppy, long)
    fd, side, hr = info['fd'], info['side'], info['hr']
    L = (1.5 if long else 1.25) * hr   # drop ears hanging beside the head; the long coat's are longer and feathered
    droop = lambda sg: (-UP * .8 + side * sg * .3 - fd * .25).normalized()
    name = 'dog_' + ('puppy' if puppy else 'adult') + ('_long' if long else '')
    # a dog's eyes sit further apart and face more to the sides than a cat's (the orbits' axes about 60 degrees apart in a
    # medium-skulled dog, about 30 degrees each side); a puppy's face is rounder, its eyes a little more forward
    return curl_spec(name, J, E, info, ear=dict(ear_h=L, ear_r=0, ear_up=.62, ear_out=.78, droop=droop, flap='side', flap_w=.62 if long else .55, flap_t=.16,
                                               eye_fwd=(.74, .46, .2), eye_dir=.45 if puppy else .58, eye_out=.28),
                     eye_r=hr * .2, faces=3000 if not long else 3400, tex='longfur' if long else 'fur')


# ------------------------------------------------------------------------------------------------ the hamster
def hamster_graph():
    """A Syrian hamster asleep: curled into a round ball, the head tucked down to the belly."""
    R = .024; J = {}; sink = .006
    spine = [(-160, .028), (-125, .032), (-88, .034), (-50, .034), (-14, .033), (22, .03), (52, .026), (74, .022)]
    for i, (th, r) in enumerate(spine): J['sp%d' % i] = (P(th, R, r - sink + .006), r)
    face = math.radians(100 + 90 + 40)
    fd = Vector((math.cos(face), math.sin(face), 0)); side = fd.cross(UP); hr = .021
    hc = P(100, R + .016, hr + .002)   # the face pressed into the front of the ball, but showing
    J['head'] = (hc, hr)
    J['cheekL'] = (hc + side * hr * .45 + fd * hr * .25 - UP * hr * .15, hr * .7)   # the cheek pouches make the face round
    J['cheekR'] = (hc - side * hr * .45 + fd * hr * .25 - UP * hr * .15, hr * .7)
    J['muzzle'] = (hc + fd * hr * .75 - UP * hr * .3, hr * .42)
    J['nose'] = (hc + fd * hr * 1.02 - UP * hr * .28, hr * .18)
    for i, (th, rad) in enumerate([(-175, .006), (-190, .004), (-200, .003)]): J['t%d' % i] = (P(th, R + .03, .01), rad)
    J['fl_up'] = (P(70, R - .012, .012), .008); J['fl_paw'] = (P(96, R - .012, .006), .006)
    J['fr_up'] = (P(62, R - .02, .01), .008); J['fr_paw'] = (P(90, R - .022, .005), .006)
    J['hl_th'] = (P(-130, R - .006, .024), .028); J['hl_hock'] = (P(-95, R - .02, .008), .008); J['hl_paw'] = (P(-70, R - .022, .005), .007)
    J['belly'] = (Vector((0, 0, .02)), .03)
    E = [('sp%d' % i, 'sp%d' % (i + 1)) for i in range(7)] + [('sp7', 'head'), ('head', 'cheekL'), ('head', 'cheekR'), ('head', 'muzzle'), ('muzzle', 'nose'), ('sp0', 't0'), ('t0', 't1'), ('t1', 't2')]
    E += [('sp6', 'fl_up'), ('fl_up', 'fl_paw'), ('sp5', 'fr_up'), ('fr_up', 'fr_paw'), ('sp1', 'hl_th'), ('hl_th', 'hl_hock'), ('hl_hock', 'hl_paw'), ('sp3', 'belly')]
    return J, E, {'fd': fd, 'side': side, 'hc': hc, 'hr': hr, 'R': R, 'g': .4}


def hamster_spec():
    J, E, info = hamster_graph()

    def whisk(arm, sp):
        k = {}
        for L in 'LR':
            bn = 'whisk_' + L
            k[bn] = [(0, qrot(arm, bn, UP, 0)), (2, qrot(arm, bn, UP, 9)), (4, qrot(arm, bn, UP, -4)), (6, qrot(arm, bn, UP, 7)), (8, qrot(arm, bn, UP, -3)), (11, qrot(arm, bn, UP, 0))]
        clip(arm, 'whisker', k)
    # a hamster's eyes are on the sides of the head (a wide, panoramic view) and bulge from shallow orbits: dark and round
    s = curl_spec('hamster', J, E, info, ear=dict(ear_h=.016, ear_r=0, ear_up=.72, ear_out=.55, ear_tilt=(.85, .4, .25), flap='fd', flap_w=.85, flap_t=.25,
                                                  eye_fwd=(.5, .6, .22), eye_dir=1.3, eye_out=.42),
                  eye_r=.0052, faces=1600, whiskers=True, extra_anims=whisk)
    s['voxel'] = .0022; s['ao_dist'] = .04; s['tile'] = .03; s['circ'] = .08
    return s


# ================================================================================================ the snake
def snake_spec():
    """Loosely coiled, flat on the bed, the head resting on the coil; a tongue that flicks out now and then (no eyelids)."""
    J = {}; keys = []
    turns, r0, r1, n = 1.7, .165, .075, 50
    for i in range(n + 1):   # from the tail tip (outside) inwards to the neck
        t = i / n; th = -t * turns * 2 * math.pi; rr = r0 + (r1 - r0) * t
        rad = .006 + .016 * min(1, t * 3.2) - .004 * max(0, t - .85) / .15
        k = 'c%d' % i; J[k] = (Vector((rr * math.cos(th), rr * math.sin(th), rad - .004)), rad); keys.append(k)
    last = J[keys[-1]][0]; th = -turns * 2 * math.pi
    fd = Vector((math.sin(th), -math.cos(th), 0)); fd.normalize(); side = fd.cross(UP)   # the head carries on round the coil (inwards)
    hc = last + fd * .035; hc = Vector((hc.x * .7, hc.y * .7, .024))
    J['neck'] = ((last + hc) / 2 + Vector((0, 0, .004)), .015); J['head'] = (hc, .016)
    J['snout'] = (hc + fd * .022 - UP * .002, .011); J['nose'] = (hc + fd * .034 - UP * .002, .006)
    E = [(keys[i], keys[i + 1]) for i in range(n)] + [(keys[-1], 'neck'), ('neck', 'head'), ('head', 'snout'), ('snout', 'nose')]
    head_keys = {'head', 'snout', 'nose'}
    seg = 10; per = n // seg   # 5 joints a bone
    bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)]
    for b in range(seg):
        a, c = keys[b * per], keys[min(n, (b + 1) * per)]
        bones.append(('body%d' % b, J[a][0], J[c][0], 'root' if b == 0 else 'body%d' % (b - 1)))
    bones += [('neck', J[keys[-1]][0], hc, 'body%d' % (seg - 1)), ('head', hc, J['nose'][0], 'neck'),
              ('breath', Vector((0, 0, .015)), Vector((0, 0, .04)), 'root')]
    pcs = []
    for sg in (1, -1):   # the eyes (always open: a clear scale covers them)
        c = hc + fd * .008 + side * sg * .011 + UP * .006
        d = (fd + side * sg * .9).normalized()   # on the sides of the head, under the brow scale; the clear spectacle over each eye makes it glossy and bulging
        V, F, UV = piece_sphere(c, .0045, d, UP)
        pcs.append({'V': V, 'F': F, 'UV': UV, 'region': REG['eye'], 'bone': 'head', 'mat': 1, 'anchor': c, 'seat': (d, .0045, .34)})
    t0 = hc + fd * .01 - UP * .006; tl = .03; w = .0012; V = []; F = []   # the forked tongue, tucked inside the mouth at rest
    for sg in (1, -1):
        a = t0 + fd * tl * .7; b = t0 + fd * tl + side * sg * .004
        o = len(V); V += [a - UP * w * .3, a + UP * w * .3, b + UP * w * .2, b - UP * w * .2]; F.append((o, o + 1, o + 2, o + 3))
    o = len(V); V += [t0 - side * w, t0 + side * w, t0 + fd * tl * .7 + side * w, t0 + fd * tl * .7 - side * w]; F.append((o, o + 1, o + 2, o + 3))
    pcs.append({'V': [v - fd * .03 for v in V], 'F': F, 'region': REG['tongue'], 'bone': 'tongue'})
    bones.append(('tongue', t0 - fd * .03, t0 - fd * .01, 'head'))

    def edge_bone(a, b):
        if a in head_keys and b in head_keys: return 'head'
        if b in ('neck', 'head') or a == 'neck': return 'neck'
        return 'body%d' % min(seg - 1, int(a[1:]) // per)

    def edge_region(a, b, t):
        return REG['head'] if a in head_keys and b in head_keys else REG['body']

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (60, ('s', 1.03)), (150, ('s', 1.0))]})
        home = ('l', (0, 0, 0)); out = ('l', (0, .058, 0)); mid = ('l', (0, .05, 0))   # bone-local +Y: out of the mouth
        clip(arm, 'tongue', {'tongue': [(0, home), (3, out), (5, mid), (7, out), (9, mid), (11, out), (15, home)]})
        clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, 14))], 'head': [(0, qrot(arm, 'head', side, 0)), (14, qrot(arm, 'head', side, 6))]})
    return {'name': 'snake', 'J': J, 'E': E, 'path': ['nose', 'snout', 'head', 'neck'] + keys[::-1], 'edge_bone': edge_bone, 'edge_region': edge_region,
            'dorsal': lambda q, a, b: UP.copy(), 'bones': bones, 'pieces': pcs, 'torso': {'body%d' % b for b in range(2, seg)}, 'nose': (None, 0),
            'faces': 3200, 'voxel': .003, 'anims': anims, 'tex': 'scales', 'tile': .05, 'circ': .07, 'ao_dist': .05}


# ================================================================================================ the chameleon
def chameleon_spec():
    """Resting on a branch laid on the bed: the feet gripping it, the tail curled into a spiral, the eyes on their turrets
    swivelling now and then. The veiled chameleon's tall casque is its own bone (the panther colours shrink it)."""
    by = .055   # the branch's height above the duvet
    J = {}
    for i, (x, r) in enumerate([(-.075, .028), (-.045, .033), (-.012, .035), (.02, .031), (.048, .024)]):
        J['b%d' % i] = (Vector((x, 0, by + .014 + r)), r)
        J['d%d' % i] = (Vector((x, 0, by + .014 + r * 1.85)), r * .62)   # the back: high and narrow
    fd = Vector((1, 0, 0)); side = fd.cross(UP)
    hc = Vector((.078, 0, by + .05)); hr = .022
    J['head'] = (hc, hr); J['snout'] = (hc + fd * .022 - UP * .006, .012); J['nose'] = (hc + fd * .032 - UP * .006, .006)
    J['casque2'] = (hc - fd * .006 + UP * .02, .015); J['casque'] = (hc - fd * .018 + UP * .04, .012)
    tail = []
    for i in range(12):   # out behind along the branch, then down beside it in a tight spiral
        if i < 4: p = Vector((-.095 - i * .022, 0, by + .03 - i * .005)); r = .018 - i * .002
        else:
            a = (i - 4) * .8; rr = .03 * (1 - (i - 4) / 11)
            p = Vector((-.175 - math.sin(a) * rr, -.022, by + .01 - (1 - math.cos(a)) * rr)); r = max(.004, .011 - (i - 4) * .0009)
        J['t%d' % i] = (p, r); tail.append('t%d' % i)
    E = [('b%d' % i, 'b%d' % (i + 1)) for i in range(4)] + [('b4', 'head'), ('head', 'snout'), ('snout', 'nose'), ('head', 'casque2'), ('casque2', 'casque'), ('b0', 't0')] + [(tail[i], tail[i + 1]) for i in range(11)]
    E += [('b%d' % i, 'd%d' % i) for i in range(5)] + [('d%d' % i, 'd%d' % (i + 1)) for i in range(4)]
    for k, (x, sg) in {'fl': (.03, 1), 'fr': (.03, -1), 'hl': (-.06, 1), 'hr': (-.06, -1)}.items():
        J[k + '_up'] = (Vector((x, sg * .03, by + .026)), .009); J[k + '_paw'] = (Vector((x + .012, sg * .012, by + .004)), .007)
        E += [('b3' if k[0] == 'f' else 'b0', k + '_up'), (k + '_up', k + '_paw')]
    pcs = []

    def tube(pts, r0, r1, seg=8):
        V, F = [], []
        for j, p in enumerate(pts):
            d = (pts[min(j + 1, len(pts) - 1)] - pts[max(j - 1, 0)]).normalized(); a = d.cross(UP if abs(d.z) < .9 else Vector((1, 0, 0))).normalized(); b2 = d.cross(a)
            r = r0 + (r1 - r0) * j / (len(pts) - 1)
            for i in range(seg): t = 2 * math.pi * i / seg; V.append(p + (a * math.cos(t) + b2 * math.sin(t)) * r)
        for j in range(len(pts) - 1):
            for i in range(seg): F.append((j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i))
        return V, F
    br = [Vector((-.2 + i * .05, 0, by - .004 + .004 * math.sin(i * 1.3))) for i in range(9)]   # the branch, propped on a fork at each end
    for pts, r0, r1 in ((br, .011, .008), ([Vector((-.17, 0, by - .004)), Vector((-.16, .03, .02)), Vector((-.15, .05, .002))], .007, .005),
                        ([Vector((.14, 0, by - .002)), Vector((.15, -.03, .022)), Vector((.16, -.05, .002))], .007, .005)):
        V, F = tube(pts, r0, r1); pcs.append({'V': V, 'F': F, 'region': REG['branch'], 'bone': 'root'})
    bones = [('root', Vector((0, 0, 0)), Vector((0, 0, .05)), None)]
    for i in range(4): bones.append(('spine%d' % i, J['b%d' % i][0], J['b%d' % (i + 1)][0], 'root' if i == 0 else 'spine%d' % (i - 1)))
    bones += [('neck', J['b4'][0], hc, 'spine3'), ('head', hc, J['nose'][0], 'neck'), ('casque', hc + UP * .01, J['casque'][0], 'head'),
              ('breath', Vector((-.01, 0, by + .045)), Vector((-.01, 0, by + .07)), 'spine1'), ('tail0', J['b0'][0], J['t0'][0], 'spine0')]
    for i in range(1, 12): bones.append(('tail%d' % i, J[tail[i - 1]][0], J[tail[i]][0], 'tail%d' % (i - 1)))
    for sg, L in ((1, 'L'), (-1, 'R')):   # eyes on turrets
        c = hc + fd * .004 + side * sg * .015 + UP * .006
        d = (side * sg + fd * .3).normalized()   # the turret: a cone of skin standing well out from the side of the head, the pupil in a pinhole
        V, F, UV = piece_sphere(c, .0085, d, UP)
        pcs.append({'V': V, 'F': F, 'UV': UV, 'region': REG['eye'], 'bone': 'eye_' + L, 'mat': 1, 'anchor': c, 'seat': (d, .0085, .62), 'socket': 'head'})
        bones.append(('eye_' + L, c, c + side * sg * .01, 'head'))
    HK = ('head', 'snout', 'nose')

    def edge_bone(a, b):
        if 'casque' in a or 'casque' in b: return 'casque'
        if a in HK and b in HK: return 'head'
        if (a, b) == ('b4', 'head'): return 'neck'
        if a[0] in 'bd' and b[0] in 'bd': return 'spine%d' % min(3, int(a[1:]))
        if (a, b) == ('b0', 't0'): return 'tail0'
        if a[0] == 't' and b[0] == 't': return 'tail%d' % int(b[1:])
        return 'spine3' if a == 'b3' or a.startswith('f') else 'spine0'

    def edge_region(a, b, t):
        if 'casque' in a or 'casque' in b or (a in HK and b in HK): return REG['head']
        if a[0] == 't' or b[0] == 't': return REG['tail']
        if b.endswith('paw'): return REG['paw'] if t > .5 else REG['leg']
        if b.endswith('_up'): return REG['leg']
        return REG['body']

    def squeeze(me):   # a chameleon is narrow and tall: its body's sides pressed in (not the legs, the tail's spiral or the eyes)
        for v in me.vertices:
            if v.co.x > -.1:
                k = max(0, min(1, (v.co.z - by - .02) / .015)); v.co.y *= 1 - .45 * k

    def anims(arm, sp):
        clip(arm, 'breathe', {'breath': [(0, ('s', 1.0)), (45, ('s', 1.05)), (110, ('s', 1.0))]})
        k = {}
        for L, a in (('L', 28), ('R', -20)):
            bn = 'eye_' + L
            k[bn] = [(0, qrot(arm, bn, UP, 0)), (8, qrot(arm, bn, UP, a)), (30, qrot(arm, bn, UP, a)), (38, qrot(arm, bn, side, 14)), (60, qrot(arm, bn, side, 14)), (70, qrot(arm, bn, UP, 0))]
        clip(arm, 'swivel', k)
        clip(arm, 'lift', {'neck': [(0, qrot(arm, 'neck', side, 0)), (14, qrot(arm, 'neck', side, 8))]})
    return {'name': 'chameleon', 'J': J, 'E': E, 'path': ['nose', 'snout', 'head', 'b4', 'b3', 'b2', 'b1', 'b0'] + tail, 'edge_bone': edge_bone,
            'edge_region': edge_region, 'dorsal': lambda q, a, b: UP.copy(), 'bones': bones, 'pieces': pcs, 'torso': {'spine1', 'spine2'},
            'nose': (None, 0), 'faces': 2600, 'voxel': .0025, 'anims': anims, 'post': squeeze, 'tex': 'skin', 'tile': .03, 'circ': .06,
            'ao_dist': .05, 'floor': None}


SPECS.update({'cat_adult': lambda: cat_spec(False), 'cat_kitten': lambda: cat_spec(True),
              'dog_adult': lambda: dog_spec(False, False), 'dog_adult_long': lambda: dog_spec(False, True),
              'dog_puppy': lambda: dog_spec(True, False), 'dog_puppy_long': lambda: dog_spec(True, True),
              'hamster': hamster_spec, 'snake': snake_spec, 'chameleon': chameleon_spec})
ALL = list(SPECS)


def preview(name, out_png):
    """a quick Workbench picture of a built pet from three sides, for checking shapes (tmp/pets/blender_*.png)"""
    sc = pets_scene(); body = bpy.data.objects[name]
    for o in sc.objects: o.hide_render = o.type == 'MESH' and o is not body   # pets are all built at the origin
    cam = bpy.data.objects.get('pv_cam') or bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam'))
    if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
    sc.camera = cam; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'VERTEX'
    sc.render.resolution_x = sc.render.resolution_y = 360
    bb = [body.matrix_world @ Vector(c) for c in body.bound_box]; mid = sum(bb, Vector()) / 8; rad = max((p - mid).length for p in bb)
    shots = []
    for i, d in enumerate((Vector((0, -.05, 1)), Vector((-.5, .8, .55)), Vector((.8, -.5, .45)))):
        cam.location = mid + d.normalized() * rad * 3.0; cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
        p = out_png.replace('.png', '_%d.png' % i); sc.render.filepath = p
        bpy.ops.render.render(write_still=True); shots.append(p)
    return shots
