"""cutout_kit.py - flat ink cut-out people inside a lit 3D world, for Blender 5.x (run headless).

    import sys; sys.path.insert(0, "<skill>/scripts"); from cutout_kit import *
    reset(); mood("sunset")
    cam = Fly([(0, (0,-6,1.6), (0,0,1.2), 35, 0), (3, (1,-4,1.5), (0,0,1.3), 35, 2)])
    hero = Cutout("hero", body="#e9b52f", hair="crop", hair_col="#5a2f1c", cam=cam.ob)
    hero.key(0, at=(0,0,0), pose="stand", face="calm"); hero.key(1.2, pose="point_R", face="smirk")
    hero.talk(1.3, 2.4); bake_all(0, 90); cam.bake(0, 90); frame_report(cam, [hero], 0, 90)
    render("/abs/out/s01", 0, 90, pct=50)

Times are GLOBAL seconds of the finished video (narration clock) and frames are global too, so word times go straight in.
Character measures are in HEAD WIDTHS (hw): legs 1.30, body .93 high x .73 wide, head 1.0 x .93, total 3.1 hw, ink .045 hw.
Local axes of a card: x right, z up, -y toward the camera.
"""
import bpy, math, random
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

FPS = 30
INK = (0.006, 0.0045, 0.0075)
CAST, CAMS = [], []


# ---------------------------------------------------------------- colour + materials
def lin(c):
    """'#rrggbb' or an sRGB 0-1 triple -> linear RGB triple."""
    if isinstance(c, str):
        c = [int(c.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c[:3])


def reset(fps=FPS):
    """Empty file, 1080x1920, 30 fps, EEVEE, Standard view (AgX would grey out the flat colours)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    CAST.clear(); CAMS.clear()
    s = bpy.context.scene; r = s.render
    r.engine = 'BLENDER_EEVEE'; r.resolution_x, r.resolution_y, r.fps = 1080, 1920, fps
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    r.use_motion_blur = True; r.motion_blur_shutter = .35
    s.eevee.taa_render_samples = 32
    s.world = bpy.data.worlds.new('World')
    _card_group()
    return s


def _card_group():
    """One shared node group lights every card: AMBIENT tint + a soft share of the real scene light.
    Change it once per scene (mood() does) and the whole cast takes the scene's colour."""
    g = bpy.data.node_groups.new('CARD_LIGHT', 'ShaderNodeTree'); n, l = g.nodes, g.links
    g.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
    g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    i, o = n.new('NodeGroupInput'), n.new('NodeGroupOutput')
    amb = n.new('ShaderNodeRGB'); amb.name = 'AMBIENT'; amb.outputs[0].default_value = (.6, .6, .6, 1)
    kd = n.new('ShaderNodeRGB'); kd.name = 'KEYSHARE'; kd.outputs[0].default_value = (.45, .45, .45, 1)
    nrm = n.new('ShaderNodeCombineXYZ'); nrm.name = 'NORMAL'; nrm.inputs[1].default_value = -.6; nrm.inputs[2].default_value = .8
    m1, m2 = n.new('ShaderNodeVectorMath'), n.new('ShaderNodeVectorMath'); m1.operation = m2.operation = 'MULTIPLY'
    e, d, a = n.new('ShaderNodeEmission'), n.new('ShaderNodeBsdfDiffuse'), n.new('ShaderNodeAddShader')
    l.new(i.outputs[0], m1.inputs[0]); l.new(amb.outputs[0], m1.inputs[1]); l.new(m1.outputs[0], e.inputs[0])
    l.new(i.outputs[0], m2.inputs[0]); l.new(kd.outputs[0], m2.inputs[1]); l.new(m2.outputs[0], d.inputs[0])
    l.new(nrm.outputs[0], d.inputs['Normal'])
    l.new(e.outputs[0], a.inputs[0]); l.new(d.outputs[0], a.inputs[1]); l.new(a.outputs[0], o.inputs[0])
    return g


def card_mat(name, col, shade=None):
    """Flat card colour. shade: None | 'ball' (soft lower-right edge, heads) | 'bean' (both sides, bodies)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; n, l = t.nodes, t.links; n.clear()
    out = n.new('ShaderNodeOutputMaterial'); g = n.new('ShaderNodeGroup'); g.node_tree = bpy.data.node_groups['CARD_LIGHT']
    l.new(g.outputs[0], out.inputs[0]); c = lin(col)
    if not shade:
        g.inputs[0].default_value = (*c, 1); return m
    uv = n.new('ShaderNodeUVMap'); mp = n.new('ShaderNodeVectorMath'); mp.operation = 'SUBTRACT'
    mp.inputs[1].default_value = (.44, .58, 0) if shade == 'ball' else (.42, .55, 0)
    ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'
    sc = n.new('ShaderNodeVectorMath'); sc.operation = 'MULTIPLY'; sc.inputs[1].default_value = (1, 1, 0) if shade == 'ball' else (1.05, .55, 0)
    mr = n.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs[1].default_value = .34; mr.inputs[2].default_value = .66
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    dark = tuple(a * b for a, b in zip(c, (.50, .50, .68))) if shade == 'ball' else tuple(a * b for a, b in zip(c, (.36, .36, .50)))
    mx.inputs[6].default_value = (*c, 1); mx.inputs[7].default_value = (*dark, 1)
    l.new(uv.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], sc.inputs[0]); l.new(sc.outputs[0], ln.inputs[0])
    l.new(ln.outputs['Value'], mr.inputs[0]); l.new(mr.outputs[0], mx.inputs[0]); l.new(mx.outputs[2], g.inputs[0])
    return m


def _cached(kind, key, make):
    k = f'{kind}_{key}'
    return bpy.data.materials.get(k) or make(k)


def ink_mat():
    def mk(k):
        m = bpy.data.materials.new(k); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
        e, o = n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*INK, 1)
        l.new(e.outputs[0], o.inputs[0]); return m
    return _cached('INK', '0', mk)


def flat(col): return _cached('FLAT', str(col), lambda k: card_mat(k, col))


# ---------------------------------------------------------------- 2D shapes -> meshes (x, z in the card plane)
def ellipse(rx, rz, cx=0, cz=0, a0=0, a1=360, n=48):
    full = abs(a1 - a0) >= 360; m = n if full else n + 1
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + rz * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(m)]


def bean(w, h, top=.36, bot=.30, taper=.90, n=14):
    """Body outline: a rounded bean, a little narrower at the shoulders. Base at z=0."""
    P = []; hw = w / 2; rt, rb = top * w, bot * w
    for (cx, cz, r, a0, s) in ((hw - rb, rb, rb, -90, 1), (hw * taper - rt, h - rt, rt, 0, 1), (-hw * taper + rt, h - rt, rt, 90, 1), (-hw + rb, rb, rb, 180, 1)):
        P += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cz + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return P


def smooth(pts, closed=False, k=8):
    """Catmull-Rom through a few hand-placed points."""
    n = len(pts); out = []; g = (lambda i: pts[i % n]) if closed else (lambda i: pts[max(0, min(n - 1, i))])
    for i in range(n if closed else n - 1):
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for j in range(k):
            t = j / k; out.append(tuple(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3) for q in (0, 1)))
    return out if closed else out + [tuple(pts[-1])]


class Shape:
    """Collects filled polygons and ink strokes, then builds one mesh. Later parts sit on top."""
    def __init__(s): s.v, s.f, s.mi, s.mats, s.uv, s.layer = [], [], [], [], [], 0

    def _m(s, m):
        if m not in s.mats: s.mats.append(m)
        return s.mats.index(m)

    def fill(s, pts, mat, box=None):
        xs, zs = [p[0] for p in pts], [p[1] for p in pts]
        x0, x1, z0, z1 = box or (min(xs), max(xs), min(zs), max(zs)); b = len(s.v); y = -s.layer * .0016; s.layer += 1
        s.v += [(p[0], y, p[1]) for p in pts]; s.uv += [((p[0] - x0) / (x1 - x0 or 1), (p[1] - z0) / (z1 - z0 or 1)) for p in pts]
        k = s._m(mat)
        for t in tessellate_polygon([[Vector((p[0], p[1], 0)) for p in pts]]): s.f.append(tuple(b + i for i in t)); s.mi.append(k)
        return s

    def stroke(s, pts, w, mat=None, closed=False):
        k = s._m(mat or ink_mat()); n = len(pts); b = len(s.v); y = -s.layer * .0016; s.layer += 1
        for i in range(n):
            p, q = (pts[i - 1], pts[(i + 1) % n]) if closed else (pts[max(0, i - 1)], pts[min(n - 1, i + 1)])
            dx, dz = q[0] - p[0], q[1] - p[1]; L = math.hypot(dx, dz) or 1; nx, nz = -dz / L * w / 2, dx / L * w / 2
            s.v += [(pts[i][0] + nx, y, pts[i][1] + nz), (pts[i][0] - nx, y, pts[i][1] - nz)]; s.uv += [(0, 0), (0, 0)]
        for i in range(n if closed else n - 1):
            j = (i + 1) % n; s.f.append((b + 2 * i, b + 2 * i + 1, b + 2 * j + 1, b + 2 * j)); s.mi.append(k)
        if not closed:                                              # round caps
            for c in (pts[0], pts[-1]): s.fill(ellipse(w / 2, w / 2, *c, n=14), mat or ink_mat()); s.layer -= 1
        return s

    def shape(s, pts, mat, w=.045, box=None): return s.fill(pts, mat, box).stroke(pts, w, closed=True)

    def build(s, name, parent=None, hw=1, loc=(0, 0, 0)):
        me = bpy.data.meshes.new(name); me.from_pydata([(a * hw, b * hw, c * hw) for a, b, c in s.v], [], s.f)
        for m in s.mats: me.materials.append(m)
        me.polygons.foreach_set('material_index', s.mi); u = me.uv_layers.new(name='UVMap')
        u.data.foreach_set('uv', [q for lp in me.loops for q in s.uv[lp.vertex_index]]); me.update()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.parent = parent; o.location = [q * hw for q in loc]
        return o


def empty(name, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None); o.empty_display_size = .05; bpy.context.scene.collection.objects.link(o); o.parent = parent; o.location = loc
    return o


# ---------------------------------------------------------------- faces: what each feeling is made of
#            eyes      brow lift, angle(+ = worried, - = angry), mouth
FACES = {
    'calm':   ('half',   .00,   0, 'flat'),    'smirk':  ('half',   .02,  -4, 'smirk'),
    'warm':   ('dots',   .02,   4, 'smile'),   'joy':    ('happy',  .05,   6, 'grin'),
    'laugh':  ('happy',  .06,   8, 'open'),    'smug':   ('closed', .05,   0, 'smirk'),
    'shock':  ('wide',   .11,  10, 'o'),       'panic':  ('wide',   .09,  20, 'wavy'),
    'angry':  ('half',  -.05, -24, 'grid'),    'shout':  ('dots',  -.05, -24, 'open'),
    'sad':    ('dots',   .02,  22, 'frown'),   'bored':  ('half',  -.01,   0, 'flat'),
    'sleep':  ('closed', .00,   4, 'flat'),    'fake':   ('happy',  .04,   0, 'grid'),
    'think':  ('dots',   .05, -10, 'flat'),
}


def _eyes():
    K = ink_mat(); W = flat('#ffffff'); X = .155; out = {}
    s = Shape(); [s.fill(ellipse(.043, .064, x, 0), K) for x in (-X, X)]; out['dots'] = s
    s = Shape()
    for x in (-X, X):
        s.fill([p for p in ellipse(.048, .066, x, -.012) if p[1] <= .016], K); s.stroke([(x - .085, .018), (x + .085, .018)], .026)
    out['half'] = s
    s = Shape()
    for x in (-X * .95, X * .95): s.fill(ellipse(.115, .118, x, 0), W); s.stroke(ellipse(.115, .118, x, 0), .028, closed=True); s.fill(ellipse(.036, .040, x, 0), K)
    out['wide'] = s
    s = Shape(); [s.stroke(ellipse(.075, .062, x, -.02, 12, 168, 16), .030) for x in (-X, X)]; out['happy'] = s
    s = Shape(); [s.stroke([(x - .075, 0), (x + .075, 0)], .028) for x in (-X, X)]; out['closed'] = s
    return out


def _eye_mat(name):
    """White of the eye: lit like the cast, plus an own glow (node 'EYEGLOW', 0 by default) for 'only eyes in the dark'."""
    m = card_mat(name, '#ffffff'); n, l = m.node_tree.nodes, m.node_tree.links; e, a = n.new('ShaderNodeEmission'), n.new('ShaderNodeAddShader'); e.name = 'EYEGLOW'; e.inputs[0].default_value = (.80, .90, 1, 1); e.inputs[1].default_value = 0
    g = next(q for q in n if q.type == 'GROUP'); o = next(q for q in n if q.type == 'OUTPUT_MATERIAL'); l.new(g.outputs[0], a.inputs[0]); l.new(e.outputs[0], a.inputs[1]); l.new(a.outputs[0], o.inputs[0]); return m


def _eyes_white(W, lid):
    """Our own eye drawing: white eyeballs, a separate pupil that really looks (see bake), a skin-coloured lid when half closed."""
    out = {}; X = .165
    for k, rx, rz in (('dots', .092, .104), ('half', .098, .098), ('wide', .122, .130)):
        s = Shape(); E = lambda x: ellipse(rx, rz, x, 0)
        for x in (-X, X): s.layer = 0; s.fill(E(x), W); s.stroke(E(x), .024, closed=True)
        if k == 'half':
            for x in (-X, X): s.layer = 7; s.fill([(a, max(b, .012)) for a, b in E(x) if b >= -.02], lid); s.stroke(ellipse(rx, rz, x, 0, 6, 174, 20), .024); s.stroke([(x - rx - .012, .012), (x + rx + .012, .012)], .032)
        out[k] = s
    s = Shape(); [s.stroke(ellipse(.080, .066, x, -.02, 12, 168, 16), .032) for x in (-X, X)]; out['happy'] = s
    s = Shape(); [s.stroke([(x - .085, -.004), (x, -.014), (x + .085, -.004)], .032) for x in (-X, X)]; out['closed'] = s
    return out


def _nose(kind, col):
    """Small drawn noses, centred on the face: button, long, wide, hook."""
    P = {'button': ellipse(.052, .046), 'long': smooth([(-.020, .085), (.022, .085), (.050, -.02), (.020, -.060), (-.030, -.055), (-.045, -.01)], True), 'wide': ellipse(.090, .052),
         'hook': smooth([(-.015, .10), (.03, .09), (.085, .0), (.06, -.055), (.0, -.045), (-.04, -.03)], True)}[kind]
    return Shape().shape(P, flat(col), .024)


def _mouths():
    K = ink_mat(); W = flat('#ffffff'); R = flat('#4a1018'); T = flat('#d9574f'); o = {}
    o['flat'] = Shape().stroke([(-.04, 0), (.04, .004)], .030)
    o['smirk'] = Shape().stroke(smooth([(-.075, .004), (-.01, -.022), (.05, -.006), (.09, .034)]), .028)
    o['smile'] = Shape().stroke(ellipse(.085, .060, 0, .03, 200, 340, 14), .028)
    o['frown'] = Shape().stroke(ellipse(.080, .055, 0, -.05, 25, 155, 14), .028)
    o['wavy'] = Shape().stroke(smooth([(-.10, -.026), (-.055, .012), (0, -.018), (.055, .014), (.10, -.022)]), .028)
    o['o'] = Shape().shape(ellipse(.040, .052), R, .024)
    s = Shape(); E = ellipse(.098, .082); s.fill(E, R); s.fill(ellipse(.060, .030, .004, -.044, n=24), T); s.stroke(E, .026, closed=True); o['talk'] = s
    s = Shape(); D = [(-.12, .035)] + ellipse(.12, .115, 0, .035, 180, 360, 22) + [(.12, .035)]
    s.fill(D, R); s.fill([p for p in ellipse(.075, .045, .005, -.055, n=24)], T); s.stroke(D, .026, closed=True); o['open'] = s
    s = Shape(); G = [(-.16, .045)] + ellipse(.16, .115, 0, .045, 180, 360, 22) + [(.16, .045)]
    s.fill(G, W); [s.stroke([(x, .045), (x, .045 - .108 * math.sqrt(1 - (x / .16) ** 2))], .012) for x in (-.08, 0, .08)]; s.stroke(G, .026, closed=True); o['grin'] = s
    s = Shape(); a, b, r = .095, .058, .03
    Q = [(cx * (a - r) + r * math.cos(math.radians(t + 9 * i)), cz * (b - r) + r * math.sin(math.radians(t + 9 * i))) for cx, cz, t in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)) for i in range(11)]
    s.fill(Q, W); [s.stroke([(x, -b), (x, b)], .013) for x in (-.047, 0, .047)]; s.stroke([(-a, 0), (a, 0)], .013); s.stroke(Q, .026, closed=True); o['grid'] = s
    return o


# ---------------------------------------------------------------- poses. hands/feet in hw, from the feet centre at rest
#        hand L (x,z)     hand R (x,z)     lean  drop  tilt   elbow L/R: +1 bends outward, -1 inward
POSES = {
    'stand':   dict(L=(-.47, 1.22), R=(.47, 1.22), lean=0, drop=0, tilt=0, eL=1, eR=1),
    'akimbo':  dict(L=(-.34, 1.42), R=(.34, 1.42), lean=0, drop=0, tilt=-2, eL=1, eR=1),
    'point_R': dict(L=(-.34, 1.42), R=(1.12, 2.02), lean=4, drop=0, tilt=4, eL=1, eR=-1),
    'point_L': dict(L=(-1.12, 2.02), R=(.34, 1.42), lean=-4, drop=0, tilt=-4, eL=-1, eR=1),
    'up_R':    dict(L=(-.47, 1.22), R=(.86, 2.86), lean=2, drop=0, tilt=4, eL=1, eR=1),
    'cheer':   dict(L=(-.86, 2.94), R=(.86, 2.94), lean=0, drop=-.03, tilt=0, eL=1, eR=1),
    'shrug':   dict(L=(-.84, 1.98), R=(.84, 1.98), lean=0, drop=.03, tilt=8, eL=1, eR=1),
    'crossed': dict(L=(.16, 1.80), R=(-.16, 1.72), lean=-3, drop=0, tilt=-4, eL=1, eR=1),
    'hold':    dict(L=(-.18, 1.62), R=(.18, 1.62), lean=0, drop=0, tilt=0, eL=1, eR=1),
    'think':   dict(L=(.10, 1.62), R=(.30, 2.10), lean=-2, drop=0, tilt=6, eL=1, eR=1),
    'laugh':   dict(L=(-.16, 1.66), R=(.98, 1.96), lean=-15, drop=.06, tilt=-13, eL=1, eR=-1),
    'loom':    dict(L=(-.62, 1.50), R=(.72, 1.86), lean=16, drop=.03, tilt=10, eL=1, eR=1),
    'recoil':  dict(L=(-.74, 2.10), R=(.74, 2.10), lean=-16, drop=.03, tilt=-10, eL=1, eR=1),
    'slump':   dict(L=(-.40, 1.05), R=(.40, 1.05), lean=6, drop=.10, tilt=11, eL=1, eR=1),
    'sit':     dict(L=(-.30, .62), R=(.30, .62), lean=0, drop=.72, tilt=0, eL=1, eR=1, fL=(-.72, 0), fR=(.72, 0)),
}


def back(p, s=1.5):
    """Ease out with a small overshoot - every pose change lands past its mark and settles."""
    p = max(0., min(1., p)) - 1; return p * p * ((s + 1) * p + s) + 1


def move(u, m0=.35, m1=.40):
    """0 at u=0, 1 at u=1: a soft start, still moving on arrival, 4 % past the mark, then it settles. Every pose change uses it."""
    if u <= 0: return 0.
    if u >= 1: return 1 + m1 * (u - 1) * math.exp(-4 * (u - 1))
    return m0 * (u ** 3 - 2 * u * u + u) + 3 * u * u - 2 * u ** 3 + m1 * (u ** 3 - u * u)


WORDS = []          # [(start, end, word)] of the narration: set it once and every talking mouth opens on the real syllables
_SYL = {}


def _syllables():
    if _SYL.get('n') != len(WORDS):
        import re
        rng, L = random.Random(7), []
        for a, b, w in WORDS:
            q = w.lower().strip('.,?!"'); g = re.findall('[aeiouy]+', re.sub('e$', '', q) or q) or (['a'] * max(1, len(re.findall('[0-9]', q)))); d = max(.09, b - a) / len(g)
            for i, v in enumerate(g): L.append((a + i * d, a + (i + 1) * d, rng.uniform(.62, 1.), v[0] in 'ou' or 'w' in q[:1]))
        _SYL.update(n=len(WORDS), L=L)
    return _SYL['L']


def mouth_open(t, ph=0.):
    """(opening 0-1, rounded 0-1) of a talking mouth: one mouth that opens and closes once per syllable, about 5 times a second."""
    if WORDS:
        for a, b, k, r in _syllables():
            if a <= t < b: return k * math.sin(math.pi * (t - a) / (b - a)) ** .8, float(r)
        return 0., 0.
    n, x = divmod(t * 5.2 + ph, 1); r = random.Random(int(n)); return r.uniform(.5, 1) * math.sin(math.pi * x) ** .8, float(r.random() < .3)


def bake_curve(ob, path, idx, frames, vals, const=False):
    """Write one value per frame straight into the action (Blender 5 layered actions)."""
    ad = ob.animation_data or ob.animation_data_create()
    if not ad.action: ad.action = bpy.data.actions.new(ob.name)
    fc = ad.action.fcurve_ensure_for_datablock(ob, path, index=idx); kp = fc.keyframe_points; kp.clear(); kp.add(len(frames))
    kp.foreach_set('co', [q for f, v in zip(frames, vals) for q in (f, v)]); kp.foreach_set('interpolation', [0 if const else 1] * len(frames)); fc.update()


class Cutout:
    """One person. Give each a single strong costume idea; draw it with self.body_shape / self.head_shape before bake."""

    def __init__(s, name, hw=.5, skin='#f7f4ef', body='#2f7fd6', hair='crop', hair_col='#241a1c', hat=None, hat_col='#e0483e',
                 trousers=None, shoes=None, far=None, ears=False, cam=None, seed=None, blob=True, fat=1., nose=None, eyes='dots', hands='ink', hat_band=None):
        # fat: body width (.8 thin - 1.6 huge) | nose: button long wide hook | eyes: 'dots' or 'white' (eyeballs with a pupil that looks) | hands: 'ink' or 'skin'
        s.fat, s.pupils = fat, None
        s.name, s.hw, s.keys, s.talks, s.walks, s.far, s.front = name, hw, [], [], [], far, 0; s.touches, s.cam, s.leg_y, s.hatted = [], cam, {}, bool(hat); s.rng = random.Random(seed or name); CAST.append(s)
        s.root = empty(name); s.card = empty(name + '_card', s.root); s.hip = empty(name + '_hip', s.card, (0, 0, 1.25 * hw)); s.neck = empty(name + '_neck', s.hip, (0, -.10 * hw, .86 * hw))
        s.faceZ = {None: .44, 'peaked': .35, 'hardhat': .37}.get(hat, .39); s.face = empty(name + '_face', s.neck, (0, -.030 * hw, s.faceZ * hw))
        if cam: s.look_at(cam)
        B = bean(.73, .93) if fat == 1 else bean(.73 * fat, .93, top=.36 / fat ** .5, bot=.34 / fat ** .4, taper=.90 - .10 * (fat - 1)); s.bodyP = B; bx = (-.365 * fat, .365 * fat, 0, .93)
        sh = Shape().fill(B, card_mat(name + '_body', body, 'bean'), bx)
        if trousers: sh.fill(s._band(B, 0, .17), card_mat(name + '_tr', trousers, 'bean'), bx); sh.stroke([(-.355 * fat, .17), (.355 * fat, .17)], .022)
        sh.stroke(B, .045, closed=True); hl = [((-.275 + .02 * i / 8) * fat, .30 + .40 * i / 8) for i in range(9)]
        sh.stroke(hl, .016, card_mat(name + '_hl', tuple(min(1, (c / 255) * .55 + .45) for c in bytes.fromhex(body.lstrip('#')))))
        s.body = sh.build(name + '_bodym', s.hip, hw)
        H = ellipse(.5, .465, 0, .465, n=72); s.skin = card_mat(name + '_skin', skin, 'ball'); h = Shape()
        if ears: [h.shape(ellipse(.075, .10, x, .44), s.skin, .040, (-1, 1, 0, 1)) for x in (-.50, .50)]
        h.shape(H, s.skin); s.head = h.build(name + '_headm', s.neck, hw)
        s.hat_band = hat_band; s.hair = s._hair(hair, hair_col); s.hat = s._hat(hat, hat_col) if hat else None; tone = lambda q: tuple(min(1, c / 255 * q) for c in bytes.fromhex(skin.lstrip('#')))
        s.eyeW = _eye_mat(name + '_eyew') if eyes == 'white' else None
        s.eyes = {k: v.build(f'{name}_eye_{k}', s.face, hw, (0, 0, .02)) for k, v in (_eyes_white(s.eyeW, flat(tone(.86))) if eyes == 'white' else _eyes()).items()}
        if eyes == 'white': s.pupils = Shape().fill(ellipse(.046, .056, -.165, 0), ink_mat()).fill(ellipse(.046, .056, .165, 0), ink_mat()).build(name + '_pupils', s.face, hw)
        s.mouths = {k: v.build(f'{name}_mouth_{k}', s.face, hw, (0, 0, -.165 - (.030 if nose else 0))) for k, v in _mouths().items()}
        if nose: s.nose = _nose(nose, tone(.80)).build(name + '_nose', s.face, hw, (0, -.016, -.078)); s.nose.visible_shadow = False
        s.brow = [Shape().stroke(ellipse(.10, .035, 0, -.02, 20, 160, 12), .034).build(f'{name}_brow{i}', s.face, hw, (x, -.004, .175)) for i, x in enumerate((-.165, .165))]
        s.browZ = .195 if eyes == 'white' else .175
        s.arms, s.legs, s.hands, s.feet = {}, {}, {}, {}
        grey = flat('#6d6673'); K = ink_mat()
        for side in 'LR':
            m = grey if far == side else K; y = .06 if far == side else -.07
            s.arms[side] = s._limb(f'{name}_arm{side}', m, y); s.legs[side] = s._limb(f'{name}_leg{side}', m, .05 if far == side else .03)
            Shape().fill(ellipse(.036, .036, (-.285 if side == 'L' else .285) * fat, .66, n=16), m).build(f'{name}_sho{side}', s.hip, hw, (0, y, 0))
            s.hands[side] = (Shape().shape(ellipse(.074, .074), flat(tone(.72 if far == side else 1.)), .030) if hands == 'skin' else Shape().fill(ellipse(.062, .062), m)).build(f'{name}_hand{side}', s.card, hw)
            f = Shape(); F = smooth([(-.05, 0), (-.06, .07), (.02, .10), (.13, .06), (.16, .015), (.13, -.015), (0, -.015)], True)
            s.feet[side] = (f.shape(F, flat(shoes), .034) if shoes else f.stroke([(0, .018), (.09, .018)], .070, m)).build(f'{name}_foot{side}', s.card, hw)
        for o in (*s.eyes.values(), *s.mouths.values(), *s.brow, *([s.pupils] if s.pupils else [])): o.visible_shadow = False          # a brow must not drip a shadow down the cheek
        s.drop = Shape().shape(smooth([(0, .10), (.045, .0), (.03, -.05), (-.03, -.05), (-.045, .0)], True), flat('#8fd3ff'), .018).build(name + '_sweat', s.neck, hw, (.40, -.05, .74))
        s.sweats = []
        if blob: s._blob()

    # -- drawing helpers -------------------------------------------------
    @staticmethod
    def _band(P, z0, z1):
        """The part of an outline between two heights (belts, sashes, trousers stay inside the body)."""
        def cut(Q, z, keep):
            o = []
            for a, b in zip(Q, Q[1:] + Q[:1]):
                ia, ib = keep(a[1]), keep(b[1])
                if ia: o.append(a)
                if ia != ib: t = (z - a[1]) / (b[1] - a[1]); o.append((a[0] + (b[0] - a[0]) * t, z))
            return o
        return cut(cut(list(P), z0, lambda q: q >= z0), z1, lambda q: q <= z1)

    def body_shape(s, *parts, name='x', layer=1):
        """parts: ('fill', pts, colour) | ('line', pts, width[, colour]) | ('band', z0, z1, colour); body space, base z=0, top .93."""
        return s._parts(parts, s.hip, f'{s.name}_c_{name}', -.012 * layer)

    def head_shape(s, *parts, name='x', layer=3):
        """Same, in head space: chin z=0, crown .93, x -.5 to .5. Hats, glasses, beards, marks."""
        return s._parts(parts, s.neck, f'{s.name}_h_{name}', -.012 * layer)

    def face_shape(s, *parts, name='x', layer=1.):
        """Same, fixed to the FACE, so it turns with the look: moustache, glasses, freckles, blush. Eyes sit at z +.02, x +-.165; nose -.08; mouth about -.19."""
        o = s._parts(parts, s.face, f'{s.name}_f_{name}', -.022 * layer); o.visible_shadow = False; return o

    def _parts(s, parts, parent, name, y):
        sh = Shape(); k = s.fat if parent is s.hip else 1.
        for p in parts:
            if k != 1 and p[0] != 'band': p = (p[0], [(x * k, z) for x, z in p[1]], *p[2:])
            if p[0] == 'fill': sh.shape(p[1], flat(p[2]), .034)
            elif p[0] == 'plain': sh.fill(p[1], flat(p[2]))
            elif p[0] == 'line': sh.stroke(p[1], p[2], flat(p[3]) if len(p) > 3 else None)
            elif p[0] == 'band': sh.fill([(x * .955, z) for x, z in s._band(s.bodyP, p[1], p[2])], flat(p[3])); [sh.stroke([(-.335 * k, z), (.335 * k, z)], .016) for z in p[1:3]]
        return sh.build(name, parent, s.hw, (0, y, 0))

    def _hair(s, kind, col):
        if kind in (None, 'bald'): return None
        R = lambda a, k=1.035: (.5 * k * math.cos(math.radians(a)), .465 + .465 * k * math.sin(math.radians(a)))
        rim = lambda a0, a1, k=1.035, n=18: [R(a0 + (a1 - a0) * i / n, k) for i in range(n + 1)]
        hi = card_mat(s.name + '_strand', tuple(min(1, c / 255 + .17) for c in bytes.fromhex(col.lstrip('#')))); m = card_mat(s.name + '_hair', col)
        cuts = {'crop':  rim(8, 172, 1.05) + smooth([R(172, 1.0), (-.30, .66), (0, .735), (.30, .66), R(8, 1.0)])[1:-1],
                'side':  rim(2, 170, 1.05) + smooth([R(170, 1.0), (-.26, .70), (-.02, .80), (.20, .66), (.36, .44)])[1:],
                'long':  [(.60, .06), (.62, .40)] + rim(20, 160, 1.09) + [(-.62, .40), (-.60, .06), (-.46, .04), (-.47, .42), (-.28, .70), (.05, .76), (.32, .66), (.47, .42), (.46, .04)],
                'static': [(.5 * r * math.cos(math.radians(a)), .465 + .465 * r * math.sin(math.radians(a))) for a, r in ((4, 1.03), (16, 1.30), (24, 1.05), (36, 1.40), (45, 1.07), (57, 1.36), (66, 1.08), (79, 1.52), (89, 1.09), (101, 1.42), (112, 1.08), (124, 1.50), (134, 1.07), (145, 1.34), (155, 1.05), (165, 1.30), (176, 1.03))] + smooth([R(174, 1.0), (-.36, .64), (-.20, .75), (-.10, .67), (.06, .76), (.20, .67), (.36, .66), R(6, 1.0)])[1:-1],
                'tuft':  smooth([(-.24, .86), (-.30, 1.00), (-.12, 1.13), (.14, 1.17), (.34, 1.08), (.20, 1.05), (.33, .95), (.24, .86), (0, .91)], True)}
        P = cuts[kind]; sh = Shape().shape(P, m, .042)
        if kind == 'static': pass
        elif kind != 'tuft':
            for q in (.55, .68, .81): sh.stroke([(.5 * 1.0 * math.cos(math.radians(a)) * (q + .10), .47 + .46 * math.sin(math.radians(a)) * (q + .16)) for a in range(62, 121, 6)], .013, hi)
        else: sh.layer += 0
        return sh.build(s.name + '_hairm', s.neck, s.hw, (0, -.016, 0))

    def _hat(s, kind, col):
        m = card_mat(s.name + '_hat', col, 'bean'); sh = Shape()
        if kind == 'beanie': sh.shape(smooth([(-.50, .62), (-.44, .92), (0, 1.10), (.44, .92), (.50, .62)]) + [(.50, .62), (-.50, .62)], m, .042); sh.shape([(-.53, .56), (.53, .56), (.53, .70), (-.53, .70)], m, .040)
        elif kind == 'bowler': sh.shape(ellipse(.36, .36, 0, .78, 0, 180, 24), m, .042); sh.shape(ellipse(.60, .065, 0, .77), m, .040)
        elif kind == 'souwester': sh.shape(smooth([(-.46, .70), (-.36, 1.02), (0, 1.14), (.36, 1.02), (.46, .70)]), m, .042); sh.shape(smooth([(-.66, .56), (-.50, .74), (0, .80), (.50, .74), (.66, .56), (.40, .66), (0, .70), (-.40, .66)], True), m, .042)
        elif kind == 'cap': sh.shape(smooth([(-.48, .68), (-.42, .95), (0, 1.06), (.42, .95), (.48, .68)]), m, .042); sh.shape(smooth([(.10, .66), (.48, .72), (.78, .66), (.76, .60), (.40, .62), (.10, .60)], True), m, .038)
        elif kind == 'crown': sh.shape([(-.36, .74), (-.42, 1.14), (-.20, .95), (0, 1.20), (.20, .95), (.42, 1.14), (.36, .74)], m, .040)
        elif kind == 'peaked':                                       # officer's cap: flared crown, coloured band, dark visor, a plain blank disc (never a real badge)
            sh.shape(smooth([(-.49, .74), (-.62, .96), (-.34, 1.12), (0, 1.17), (.34, 1.12), (.62, .96), (.49, .74)]), m, .042); sh.shape([(-.50, .62), (.50, .62), (.49, .77), (-.49, .77)], flat(s.hat_band or '#8e2430'), .036)
            sh.shape(smooth([(-.50, .64), (-.25, .665), (0, .67), (.25, .665), (.50, .64), (.36, .535), (0, .495), (-.36, .535)], True), flat('#2a2030'), .034); sh.shape(ellipse(.078, .085, 0, .915), flat('#f4c542'), .026)
        elif kind == 'hardhat':
            sh.shape(smooth([(-.52, .70), (-.47, .98), (-.24, 1.19), (0, 1.24), (.24, 1.19), (.47, .98), (.52, .70)]), m, .042); sh.shape(smooth([(-.11, .72), (-.10, 1.08), (-.07, 1.25), (.07, 1.25), (.10, 1.08), (.11, .72)]), m, .026); sh.shape(smooth([(-.66, .69), (-.58, .755), (0, .77), (.58, .755), (.66, .69), (.40, .635), (0, .62), (-.40, .635)], True), m, .040)
        else: raise ValueError(f'no hat "{kind}": draw it with head_shape()')
        return sh.build(s.name + '_hatm', s.neck, s.hw, (0, -.045, 0))

    def _limb(s, name, mat, y):
        c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .036 * s.hw; c.bevel_resolution = 3; c.use_fill_caps = True
        p = c.splines.new('NURBS'); p.points.add(3); p.order_u = 3; p.use_endpoint_u = True; p.resolution_u = 12; c.materials.append(mat)
        for i in range(4): p.points[i].co = (0, 0, i * .1, 1)
        o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); o.parent = s.card; o.location.y = y * s.hw; o.scale.y = .10
        return o

    def _blob(s):
        """Soft contact shadow so nobody floats."""
        me = bpy.data.meshes.new(s.name + '_blob'); r = .75 * s.hw; me.from_pydata([(-r, -r * .5, 0), (r, -r * .5, 0), (r, r * .5, 0), (-r, r * .5, 0)], [], [(0, 1, 2, 3)]); me.uv_layers.new(name='UVMap')
        def mk(k):
            m = bpy.data.materials.new(k); m.use_nodes = True; m.surface_render_method = 'BLENDED'; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
            u, q, ln, mr, mx, t, d, o = [n.new('ShaderNode' + x) for x in ('UVMap', 'VectorMath', 'VectorMath', 'MapRange', 'MixShader', 'BsdfTransparent', 'Emission', 'OutputMaterial')]
            q.operation = 'SUBTRACT'; q.inputs[1].default_value = (.5, .5, 0); ln.operation = 'LENGTH'; mr.interpolation_type = 'SMOOTHSTEP'
            mr.inputs[1].default_value, mr.inputs[2].default_value, mr.inputs[3].default_value, mr.inputs[4].default_value = .12, .5, .48, 0; d.inputs[0].default_value = (.02, .012, .05, 1)
            l.new(u.outputs[0], q.inputs[0]); l.new(q.outputs[0], ln.inputs[0]); l.new(ln.outputs['Value'], mr.inputs[0]); l.new(mr.outputs[0], mx.inputs[0]); l.new(t.outputs[0], mx.inputs[1]); l.new(d.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], o.inputs[0]); return m
        me.materials.append(_cached('BLOB', '0', mk)); s.blob = bpy.data.objects.new(s.name + '_blob', me); bpy.context.scene.collection.objects.link(s.blob); s.blob.parent = s.root; s.blob.location.z = .006; s.blob.visible_shadow = False

    def look_at(s, cam):
        """The card turns with the camera around its upright axis, so an orbit never shows the paper edge."""
        c = s.card.constraints.new('LOCKED_TRACK'); c.target = cam; c.track_axis = 'TRACK_NEGATIVE_Y'; c.lock_axis = 'LOCK_Z'

    # -- acting ------------------------------------------------------------
    def key(s, t, ease=None, **k):
        """k: pose, face, at=(x,y,z), look=(-1..1, -1..1), lean, tilt, drop, L=(x,z), R=(x,z), eyes, mouth.
        The move STARTS at t and arrives `ease` seconds later. Leave ease out: it follows the size of the move (.13 s for a small hand
        gesture, .33 s for a whole body), the head goes first and the hands last. Set it only for a move that must land on a hit."""
        s.keys.append((t, ease, k)); return s

    def talk(s, t0, t1): s.talks.append((t0, t1)); return s          # only on lines the character says
    def sweat(s, t0, t1): s.sweats.append((t0, t1)); return s

    def walk(s, t0, t1, to):
        """Move with a real step cycle (feet plant, body bobs)."""
        s.walks.append((t0, t1, Vector(to), True)); return s

    def glide(s, t0, t1, to):
        """Move without steps (riding, rolling, being carried), braking gently at the end."""
        s.walks.append((t0, t1, Vector(to), False)); return s

    def hold(s, side, ob, loc=(0, -.02, 0), rot=0):
        """Fix a prop to a hand; it follows the ball exactly."""
        ob.parent = s.hands[side]; ob.location = [q * s.hw for q in loc]; ob.rotation_euler = (0, math.radians(rot), 0); return ob

    def reach(s, y):
        """Bring both hands y metres toward the camera, so they close over the front of a thick prop. The shoulders stay on the body."""
        s.front = y; return s

    def touch(s, side, t0, t1, where, ease=.18):
        """The hand is exactly ON a world point from t0 to t1: a bar, a lever, a page, the other person's hand. where = (x, y, z) or a function of
        film seconds. It leaves its pose `ease` before t0 and returns after t1. Use it for every contact: a pose alone always misses the prop."""
        s.touches.append((side, t0, t1, where if callable(where) else (lambda t, q=tuple(where): q), ease)); return s

    def _prep(s):
        """Travel time of every key (from the size of the move) and the moments the eyes change shape."""
        if getattr(s, '_n', None) == len(s.keys): return s._ks
        v = {**POSES['stand'], 'fL': (-.17, 0), 'fR': (.17, 0), 'at': (0, 0, 0)}; ks, ey, s.swaps = [], None, []; dist = lambda a, b: math.dist(tuple(a), tuple(b))
        for i, (tk, ease, k) in enumerate(sorted(s.keys, key=lambda q: q[0])):
            tgt = {**({'fL': (-.17, 0), 'fR': (.17, 0), **POSES[k['pose']]} if 'pose' in k else {}), **{a: b for a, b in k.items() if a in v}}; o = dict(v); v.update(tgt)
            size = max(dist(v['L'], o['L']) / 1.3, dist(v['R'], o['R']) / 1.3, abs(v['lean'] - o['lean']) / 24, abs(v['tilt'] - o['tilt']) / 24, abs(v['drop'] - o['drop']) / .45, dist(v['at'], o['at']) / (2.4 * s.hw))
            ks.append((tk, .13 + .20 * min(1, size) if ease is None else ease, k, ease is None)); e2 = k.get('eyes') or (FACES[k['face']][0] if 'face' in k else ey)
            if i and e2 != ey and 'closed' not in (ey, e2): s.swaps.append(tk)
            ey = e2
        s._n, s._ks = len(s.keys), ks; return ks

    LAG = {'lean': .02, 'drop': .02, 'L': .045, 'R': .045, 'fL': .02, 'fR': .02}

    def _state(s, t):
        v = {**POSES['stand'], 'fL': (-.17, 0), 'fR': (.17, 0), 'look': (0, 0), 'at': Vector((0, 0, 0))}; face = 'calm'; eyes = mouth = None; hit = (-9, .2)
        for i, (tk, ease, k, auto) in enumerate(s._prep()):
            if tk > t and i: break
            tgt = {}
            if 'pose' in k:
                tgt = {'fL': (-.17, 0), 'fR': (.17, 0), **POSES[k['pose']]}
            tgt.update({a: b for a, b in k.items() if a in ('look', 'lean', 'tilt', 'drop', 'L', 'R', 'fL', 'fR', 'eL', 'eR', 'at')})
            for a, b in tgt.items():
                o = v[a]; p = 1 if i == 0 or ease <= 0 else move((t - tk - (s.LAG.get(a, 0) if auto else 0)) / (min(ease, .16) if a == 'look' else ease))
                v[a] = (b if p > .5 else o) if a in ('eL', 'eR') else (Vector(o).lerp(Vector(b), min(p, 1)) if a == 'at' else (tuple(x + (y - x) * p for x, y in zip(o, b)) if isinstance(b, (tuple, list)) else o + (b - o) * p))
            if 'face' in k: face, eyes, mouth = k['face'], None, None
            eyes, mouth = k.get('eyes', eyes), k.get('mouth', mouth)
            if i and 'pose' in k: hit = (tk, ease)
        step = None
        for t0, t1, to, steps in s.walks:
            if t >= t0:
                a = v['at'].copy(); u = min(1, (t - t0) / (t1 - t0)); u2 = u * u * (3 - 2 * u) * .35 + u * .65 if steps else 1 - (1 - u) ** 1.7; v['at'] = a.lerp(to, u2)
                if u < 1 and steps: step = (u2 * max(1, round((to - a).length / (.95 * s.hw))), 1 if (to - a).x >= 0 else -1)
        return v, face, eyes, mouth, hit, step

    def bake(s, f0, f1):
        hw = s.hw; F = list(range(f0, f1 + 1)); D = {}; put = lambda o, p, i, x: D.setdefault((o, p, i), []).append(x); ph = s.rng.uniform(0, 6.28)
        blinks = []; t = f0 / FPS + s.rng.uniform(.5, 1.6); limbs = {}; fly = next((c for c in CAMS if c.ob is s.cam), None); far = [0, 0, '']
        while t < f1 / FPS: blinks.append(t); t += s.rng.uniform(1.6, 3.2)
        for f in F:
            t = f / FPS; v, face, eyes, mouth, hit, step = s._state(t); ey, lift, ang, mo = FACES[face]; ey, mo = eyes or ey, mouth or mo
            if any(b <= t < b + .10 for b in blinks) and ey in ('dots', 'half', 'wide') or any(q - .075 <= t < q for q in s.swaps): ey = 'closed'          # a new expression comes out of a blink
            if any(a <= t < b for a, b in s.talks): mo = 'talk'; op, rd = mouth_open(t, ph); put(s.mouths['talk'], 'scale', 2, .16 + .92 * op * (1 + .15 * rd)); put(s.mouths['talk'], 'scale', 0, 1.02 - .42 * rd * op)
            else: put(s.mouths['talk'], 'scale', 2, .16); put(s.mouths['talk'], 'scale', 0, 1.)
            jig = math.sin(t * 28 + ph) if face in ('laugh', 'joy') else 0          # laughing shakes the whole body, about 4.5 times a second
            br = math.sin(t * 2.2 + ph); sw = math.sin(t * .9 + ph * 2); q = t - hit[0] - hit[1]; sq = 1 + .010 * br + .008 * jig + (.030 * math.sin(math.pi * (q / hit[1] + 1)) if -hit[1] < q < 0 else -.075 * math.exp(-q * 9) * math.sin(q * 15) if q >= 0 else 0)          # stretch on the way, a soft squash on landing
            bob = 0; feet = {'L': [*v['fL']], 'R': [*v['fR']]}; lean = v['lean'] + 1.0 * sw; hands = {a: [*v[a]] for a in 'LR'}
            if step:
                c, d = step; bob = .045 * abs(math.sin(c * math.pi))
                for a, o in (('L', 0), ('R', 1)):
                    u = (c + o) % 2; x = (-.42 + .84 * u) if u < 1 else (.42 - .84 * (u - 1)); feet[a] = [d * x, .20 * math.sin(u * math.pi) if u < 1 else 0]; hands[a][0] += -d * x * .55
                lean += 5 * d
            for i in range(3): put(s.root, 'location', i, v['at'][i])
            hz = 1.25 - v['drop'] + bob; la = math.radians(lean); put(s.hip, 'location', 2, hz * hw); put(s.hip, 'rotation_euler', 1, la); put(s.hip, 'scale', 2, sq); put(s.hip, 'scale', 0, 1 / math.sqrt(sq))
            put(s.neck, 'rotation_euler', 1, math.radians(v['tilt'] + 1.6 * math.sin(t * 1.3 + ph) + 1.3 * jig) - la * .35); put(s.neck, 'location', 2, (.86 + .010 * br) * hw)
            lx, lz = v['look']; put(s.face, 'location', 0, lx * .17 * hw); put(s.face, 'location', 2, (s.faceZ + lz * .09) * hw); put(s.face, 'scale', 0, 1 - .14 * abs(lx))
            for k, o in s.eyes.items(): put(o, 'hide_render', 0, k != ey)
            if s.pupils: put(s.pupils, 'hide_render', 0, ey not in ('dots', 'half', 'wide')); put(s.pupils, 'location', 0, lx * .042 * hw); put(s.pupils, 'location', 1, -.0062 * hw); put(s.pupils, 'location', 2, (.02 + lz * .040 - (.026 if ey == 'half' else 0)) * hw); z = .74 if ey == 'wide' else 1; put(s.pupils, 'scale', 0, 1); put(s.pupils, 'scale', 2, z)
            for k, o in s.mouths.items(): put(o, 'hide_render', 0, k != mo)
            for i, o in enumerate(s.brow): put(o, 'location', 2, (s.browZ + lift) * hw); put(o, 'rotation_euler', 1, math.radians(ang * (-1 if i == 0 else 1)))
            sd = next((t - a for a, b in s.sweats if a <= t < b), None); put(s.drop, 'hide_render', 0, sd is None); put(s.drop, 'location', 2, ((.52 if s.hatted else .74) - .22 * (((sd or 0) * 1.4) % 1)) * hw)          # under a hat it runs down the temple
            ca, sa = math.cos(la), math.sin(la)
            for a, sg in (('L', -1), ('R', 1)):
                bx, bz = sg * .285 * s.fat, .66 * sq; S = Vector((bx * ca + bz * sa, hz - bx * sa + bz * ca)); dz = hz - 1.25
                H = Vector((hands[a][0] * (1 + .75 * (s.fat - 1)), hands[a][1])) + Vector(((hands[a][1] - 1.25) * sa * .8, dz + .012 * br)); hy = (.055 if s.far == a else -.085) * hw - s.front
                for side, t0, t1, fn, ez in s.touches:
                    if side != a or not t0 - ez < t < t1 + ez: continue
                    k = lambda q: max(0, min(1, q)); k0, k1 = k((t - t0 + ez) / ez), k((t - t1) / ez); w = k0 * k0 * (3 - 2 * k0) * (1 - k1 * k1 * (3 - 2 * k1)); W = Vector(fn(t)) - Vector(v['at']); x = fly.at(t) if fly else None
                    th = math.atan2(x[0] - v['at'][0], v['at'][1] - x[1]) if fly else 0; H = H.lerp(Vector(((W.x * math.cos(th) + W.y * math.sin(th)) / hw, W.z / hw)), w); hy += (W.y * math.cos(th) - W.x * math.sin(th) - hy) * w
                    if w > .99 and (q2 := Vector((H.x - S.x, H.y - S.y, hy / hw + .07)).length) > far[0]: far = [q2, f, a]
                limbs.setdefault(s.arms[a], []).append((S, H, .50, sg * v['e' + a], hy + .015 * hw)); put(s.hands[a], 'location', 0, H.x * hw); put(s.hands[a], 'location', 1, hy); put(s.hands[a], 'location', 2, H.y * hw)
                A = Vector((sg * .155 * (1 + .6 * (s.fat - 1)), hz + .04)); T = Vector((feet[a][0], feet[a][1] + .045)); limbs.setdefault(s.legs[a], []).append((A, T, max(.625, min(.66, (A - T).length / 2 + .004)) if not step else .64, sg if abs(feet[a][0]) > .5 or v['drop'] > .3 else (1 if (step and step[1] > 0) else -1 if step else sg), None))
                d = (step[1] if step else (1 if lx > .15 else -1 if lx < -.15 else sg)); put(s.feet[a], 'location', 0, T.x * hw); put(s.feet[a], 'location', 2, (T.y - .035) * hw); put(s.feet[a], 'scale', 0, d)
        for ob, V in limbs.items(): s._bend(put, ob, V)
        for a in 'LR':          # leg_y = {'R': -.2}: a leg in front of the thing the person sits on (metres toward the camera)
            s.feet[a].location.y = s.leg_y.get(a, .02 * hw)
            if a in s.leg_y: s.legs[a].location.y = s.leg_y[a] + .01
        if far[0] > 1.25: print(f'TOUCH {s.name} {far[2]}: the prop is {far[0]:.2f} arm lengths away at frame {far[1]} (keep it under 1.25: move the person or the prop)')
        for (o, p, i), V in D.items():
            if p == 'hide_render': bake_curve(o, p, 0, F, [float(x) for x in V], True)
            elif p.startswith('splines'): bake_curve(o.data, p, i, F, V)
            else: bake_curve(o, p, i, F, V)

    def _bend(s, put, ob, V):
        """Two-segment limb with a soft joint, for all frames at once. V: (from, to, segment, side the joint points to, depth of the end).
        A joint changes side only when it clearly must, and swings through straight over about 6 frames: it never pops."""
        side, b = None, []
        for A, B, seg, sg, y in V:
            d = B - A; q = -d.y * sg / max(d.length, 1e-4); side = (1 if q >= 0 else -1) if side is None or abs(q) > .34 else side; b.append(side)
        for _ in range(3): b = [(b[max(0, i - 1)] + b[i] + b[min(len(b) - 1, i + 1)]) / 3 for i in range(len(b))]
        y0 = ob.location.y
        for (A, B, seg, sg, y), k in zip(V, b):
            d = B - A; L = max(d.length, 1e-4); dy = 0 if y is None else y - y0; L3 = math.hypot(L, dy / s.hw); h = math.sqrt(max(0, seg * seg - (L3 / 2) ** 2)); E = (A + B) / 2 + Vector((-d.y, d.x)) / L * h * k
            for i, (P, u) in enumerate(((A, 0), (A.lerp(E, .72), .36), (B.lerp(E, .72), .64), (B, 1))):
                put(ob, f'splines[0].points[{i}].co', 0, P.x * s.hw); put(ob, f'splines[0].points[{i}].co', 1, dy * u / ob.scale.y); put(ob, f'splines[0].points[{i}].co', 2, P.y * s.hw)


def bake_all(f0, f1):
    for c in CAST: c.bake(f0, f1)


# ---------------------------------------------------------------- the flying camera
class Fly:
    """keys: (t, eye xyz, look-at xyz, lens mm, roll deg). Passes THROUGH every key without stopping; ends keep their speed,
    so the crossfade into the next scene has both cameras moving. Two keys at least."""

    def __init__(s, keys, name='cam'):
        s.k = sorted(keys, key=lambda q: q[0]); s.K = [[*k[1], *k[2], k[3], k[4] if len(k) > 4 else 0] for k in s.k]; s.T = [k[0] for k in s.k]
        d = bpy.data.cameras.new(name); d.sensor_fit = 'HORIZONTAL'; d.sensor_width = 24; d.clip_start = .03; d.clip_end = 2000
        s.ob = bpy.data.objects.new(name, d); bpy.context.scene.collection.objects.link(s.ob); bpy.context.scene.camera = s.ob; CAMS.append(s)

    def at(s, t):
        T, K = s.T, s.K; n = len(T); i = max(0, min(n - 2, sum(x <= t for x in T) - 1)); h = T[i + 1] - T[i]; u = (t - T[i]) / h; out = []
        for c in range(8):
            sl = lambda j: (K[j + 1][c] - K[j][c]) / (T[j + 1] - T[j])
            m = lambda j: sl(0) if j == 0 else sl(n - 2) if j == n - 1 else (sl(j - 1) * (T[j + 1] - T[j]) + sl(j) * (T[j] - T[j - 1])) / (T[j + 1] - T[j - 1])
            a, b = K[i][c], K[i + 1][c]
            if u < 0: out.append(a + m(i) * (t - T[i])); continue
            if u > 1: out.append(b + m(i + 1) * (t - T[i + 1])); continue
            out.append((2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * h * m(i) + (-2 * u ** 3 + 3 * u * u) * b + (u ** 3 - u * u) * h * m(i + 1))
        return out

    def bake(s, f0, f1):
        F = list(range(f0 - 1, f1 + 2)); L, R, Z = [], [], []; prev = None
        for f in F:
            x = s.at(f / FPS); d = Vector(x[3:6]) - Vector(x[:3]); e = (d.to_track_quat('-Z', 'Y').to_matrix() @ Matrix.Rotation(math.radians(x[7]), 3, 'Z')).to_euler('XYZ', *([prev] if prev else []))
            prev = e; L.append(x[:3]); R.append(tuple(e)); Z.append(x[6])
        for i in range(3): bake_curve(s.ob, 'location', i, F, [q[i] for q in L]); bake_curve(s.ob, 'rotation_euler', i, F, [q[i] for q in R])
        bake_curve(s.ob.data, 'lens', 0, F, Z)

    def focus(s, target, fstop=2.0):
        d = s.ob.data.dof; d.use_dof = True; d.focus_object = target; d.aperture_fstop = fstop


def frame_report(cam, chars, f0, f1, step=10):
    """Head width in % of the frame, and every head that is cut off or sits behind the captions (66-75 % of the height)."""
    from bpy_extras.object_utils import world_to_camera_view as w2c
    sc = bpy.context.scene; bad = 0
    for f in range(f0, f1 + 1, step):
        sc.frame_set(f); row = []
        for c in chars:
            M = c.neck.matrix_world; P = [w2c(sc, cam.ob, M @ Vector((x * c.hw, 0, z * c.hw))) for x, z in ((-.52, .46), (.52, .46), (0, -.02), (0, 1.0))]
            x0, x1 = min(p.x for p in P), max(p.x for p in P); y0, y1 = 1 - max(p.y for p in P), 1 - min(p.y for p in P); w = []
            if min(p.z for p in P) <= 0 or x1 < 0 or x0 > 1 or y1 < 0 or y0 > 1: row.append(f'{c.name} off'); continue
            if x0 < 0 or x1 > 1 or y0 < 0: w.append('CUT')
            if y1 > .665 and y0 < .75: w.append('CAPTION')
            bad += bool(w); row.append(f'{c.name} head {100 * (x1 - x0):.0f}% ' + ' '.join(w))
        print(f'FRAME {f}: ' + ' | '.join(row))
    print(f'frame_report: {bad} warnings'); return bad


# ---------------------------------------------------------------- the world: moods, ink, simple materials
#          key colour, energy, (azimuth, height deg), fill (world) colour, strength, cast ambient, sky top, sky horizon, sky below
MOODS = {
    'court':    ('#ffd9a0', 3.4, (-40, 48), '#7a5cd8', .32, '#b9aeb0', '#6a5e86', '#d8b48a', '#4a3e58'),
    'day':      ('#fff1d0', 3.6, (-35, 52), '#6a63f2', .42, '#c4c6cc', '#2f7be0', '#bfe3ff', '#6f8fc0'),
    'office':   ('#fff6e4', 2.6, (30, 55),  '#a9bdf6', .80, '#cfd4de', '#4a8ae8', '#e6f1ff', '#8fb0e0'),
    'sunset':   ('#ff9a4a', 4.0, (155, 14), '#a04cc8', .42, '#d49a92', '#7a4fb0', '#ffb45e', '#c0507a'),
    'canyon':   ('#ffc07a', 4.0, (-60, 32), '#5a55e8', .40, '#c8a898', '#2a62d0', '#ffd2a0', '#a8481c'),
    'moon':     ('#8fb0ff', 2.0, (40, 50),  '#2f55e0', 1.15, '#6f82c8', '#101c62', '#3f62c8', '#141c50'),
    'storm':    ('#a8c4ff', 1.8, (60, 60),  '#2a5ce0', 1.15, '#7898d8', '#16275e', '#4c78c8', '#0f2260'),
    'lamp':     ('#6f8cff', 1.0, (40, 55),  '#2446e0', 1.15, '#6478c8', '#0c1a60', '#243fb0', '#0a1448'),
    'amber':    ('#ffb050', 3.2, (-30, 40), '#8a3a5c', .32, '#c89868', '#5a2c14', '#e89038', '#3a1c10'),
}


def mood(name, **over):
    """Sets sky, key sun, fill light and the cast's tint together. One key colour + its complement per scene."""
    kc, ke, (az, el), fc, fs, amb, top, hor, low = MOODS[name]; kc, ke, fc, fs, amb = over.get('key', kc), over.get('energy', ke), over.get('fill', fc), over.get('fill_strength', fs), over.get('cast', amb)
    az, el = over.get('sun', (az, el)); sc = bpy.context.scene
    L = bpy.data.lights.new('KEY', 'SUN'); L.energy = ke; L.color = lin(kc); L.angle = math.radians(3); o = bpy.data.objects.new('KEY', L); sc.collection.objects.link(o)
    d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    g = bpy.data.node_groups['CARD_LIGHT'].nodes; g['AMBIENT'].outputs[0].default_value = (*[c * .92 for c in lin(amb)], 1); g['KEYSHARE'].outputs[0].default_value = (.42, .42, .42, 1)
    g['NORMAL'].inputs[0].default_value, g['NORMAL'].inputs[1].default_value, g['NORMAL'].inputs[2].default_value = d.x * .7, d.y * .7 - .3, d.z * .7 + .2
    w = sc.world; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; n.clear()
    tc, sp, ra, lp, a, b, mx, ou = [n.new('ShaderNode' + x) for x in ('TexCoord', 'SeparateXYZ', 'ValToRGB', 'LightPath', 'Background', 'Background', 'MixShader', 'OutputWorld')]
    mr = n.new('ShaderNodeMapRange'); mr.inputs[1].default_value, mr.inputs[2].default_value = -.35, .75; e = ra.color_ramp.elements
    e[0].position, e[0].color = 0, (*lin(low), 1); e[1].position, e[1].color = 1, (*lin(top), 1); m = e.new(.34); m.color = (*lin(hor), 1)
    a.inputs[0].default_value = (*lin(fc), 1); a.inputs[1].default_value = fs
    l.new(tc.outputs['Generated'], sp.inputs[0]); l.new(sp.outputs[2], mr.inputs[0]); l.new(mr.outputs[0], ra.inputs[0]); l.new(ra.outputs[0], b.inputs[0])
    l.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); l.new(a.outputs[0], mx.inputs[1]); l.new(b.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], ou.inputs[0])
    return o


def gobo(ground, width, depth, soft=.6, dist=14):
    """A big soft shadow on the ground from something off screen (a roof, a sail, a tree). Call after mood().
    Every reference frame owns a deep shadow: without one the picture turns pale and flat. ground = (x, y, z) centre of the shade."""
    d = (bpy.data.objects['KEY'].matrix_basis.to_3x3() @ Vector((0, 0, 1))).normalized(); c = Vector(ground)
    def up(x, y): return c + Vector((x, y, 0)) + d * dist
    n = 10; e = [(-width / 2 + width * i / n, depth / 2 + .10 * depth * math.sin(i * 2.1)) for i in range(n + 1)]; P = e + [(width / 2, -depth / 2), (-width / 2, -depth / 2)]
    me = bpy.data.meshes.new('gobo'); me.from_pydata([up(*p) for p in P], [], [tuple(range(len(P)))]); o = bpy.data.objects.new('gobo', me); bpy.context.scene.collection.objects.link(o)
    o.visible_camera = False; bpy.data.objects['KEY'].data.angle = max(bpy.data.objects['KEY'].data.angle, soft / dist * 1.5); return o


def tones(folder):
    """Dark / middle / bright of rendered stills (0-255), next to the references: 11-42 / 40-144 / 177-231."""
    import numpy as np, glob, os
    for f in sorted(glob.glob(os.path.join(folder, '*.png'))):
        im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a); a = a.reshape(-1, im.channels)[::7, :3] * 255; y = a @ np.array([.299, .587, .114]); bpy.data.images.remove(im)
        p = np.percentile(y, [5, 50, 95]); print(f'TONES {os.path.basename(f)} {p[0]:.0f}/{p[1]:.0f}/{p[2]:.0f}' + ('  <- no deep shadow' if p[0] > 45 else ''))


def paint(col, col2=None, scale=4., rough=.85, light=0.):
    """Matt painted set material; col2 adds soft hand-painted patches (never one dead flat colour on a big surface);
    light .2-.5 makes a thing glow a little by itself (ice, lamps, screens, the magic object)."""
    def mk(k):
        m = bpy.data.materials.new(k); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; p.inputs['Roughness'].default_value = rough; p.inputs['Base Color'].default_value = (*lin(col), 1); p.inputs['Specular IOR Level'].default_value = .2; p.inputs['Emission Strength'].default_value = light; p.inputs['Emission Color'].default_value = (*lin(col), 1)
        if col2:
            tc, ns, mr, mx = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; ns.inputs['Scale'].default_value = scale; ns.inputs['Detail'].default_value = 3
            mr.inputs[1].default_value, mr.inputs[2].default_value = .44, .58; mr.interpolation_type = 'SMOOTHSTEP'; mx.inputs[6].default_value, mx.inputs[7].default_value = (*lin(col), 1), (*lin(col2), 1)
            l.new(tc.outputs['Object'], ns.inputs['Vector']); l.new(ns.outputs[0], mr.inputs[0]); l.new(mr.outputs[0], mx.inputs[0]); l.new(mx.outputs[2], p.inputs['Base Color']); l.new(mx.outputs[2], p.inputs['Emission Color'])
        return m
    return _cached('PAINT', f'{col}{col2}{scale}{rough}{light}', mk)


def glow(col, strength=3.):
    def mk(k):
        m = bpy.data.materials.new(k); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); e, o = n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*lin(col), 1); e.inputs[1].default_value = strength; l.new(e.outputs[0], o.inputs[0]); return m
    return _cached('GLOW', f'{col}{strength}', mk)


def ink(ob, w=.012):
    """Black drawn edge around a 3D prop (inverted hull). w in metres: about .010-.020 for things near people."""
    def mk(k):
        m = ink_mat().copy(); m.name = k; m.use_backface_culling = True; m.use_backface_culling_shadow = True; return m
    if not ob.data.materials: ob.data.materials.append(paint('#cccccc'))
    ob.data.materials.append(_cached('INKHULL', '0', mk)); m = ob.modifiers.new('ink', 'SOLIDIFY'); m.thickness = w; m.offset = 1; m.use_flip_normals = True; m.use_rim = False; m.material_offset = len(ob.data.materials) - 1
    return ob


def solid(kind, size, loc, mat, rot=(0, 0, 0), bevel=.012, w=.012, seg=32, name=None):
    """kind 'box' (x,y,z size) | 'cyl' (r, r2, h) | 'ball' (r,). Bevelled, shaded smooth by angle, ink edge when w > 0."""
    if kind == 'box': bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = size
    elif kind == 'cyl': bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=size[0], radius2=size[1], depth=size[2]); o = bpy.context.object
    else: bpy.ops.mesh.primitive_uv_sphere_add(radius=size[0], segments=seg, ring_count=seg // 2); o = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.location = loc; o.rotation_euler = [math.radians(r) for r in rot]; o.name = name or kind; o.data.materials.append(mat)
    if bevel and kind != 'ball': b = o.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'; b.use_clamp_overlap = True
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return ink(o, w) if w else o


def render(out, f0, f1, pct=100, samples=32, step=1):
    """PNG frames named by global frame number (00000.png). Existing frames are kept, so a stopped render continues."""
    import os
    os.makedirs(out, exist_ok=True); s = bpy.context.scene; s.render.resolution_percentage = pct; s.eevee.taa_render_samples = samples; s.frame_start, s.frame_end, s.frame_step = f0, f1, step
    s.render.image_settings.file_format = 'PNG'; s.render.use_overwrite = False; s.render.use_placeholder = False; s.render.filepath = os.path.join(out, '#####.png'); bpy.ops.render.render(animation=True)
    if step > 1: tones(out)
