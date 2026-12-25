"""example_scene.py - two finished scenes on the kit: a man loads a ship with ice for the tropics, and the harbour laughs.

  Blender -b --factory-startup -P example_scene.py -- <scene id | all> <scenes.json> <frames_root> [percent] [step] [stills]

Copy this shape for a real Short: one function per PLACE, one per SCENE, every key time taken from the narration's words."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cutout_kit import *
import cutout_kit
import bmesh


def grid(name, fn, nu, nv, mats, pick=lambda u, v: 0, w=.02):
    """Mesh from a function (u, v in 0..1) -> xyz: hulls, sails, hills, cloth."""
    V = [fn(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]; F, M = [], []
    for i in range(nu):
        for j in range(nv): a = i * (nv + 1) + j; F.append((a, a + nv + 1, a + nv + 2, a + 1)); M.append(pick((i + .5) / nu, (j + .5) / nv))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); [me.materials.append(m) for m in mats]; me.polygons.foreach_set('material_index', M); me.polygons.foreach_set('use_smooth', [True] * len(F)); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return ink(o, w) if w else o


def card(name, shape, loc, size=1., rot=0):
    """A flat drawn card standing in the world (clouds, signs, bushes)."""
    o = shape.build(name, None, size, (0, 0, 0)); o.location = loc; o.rotation_euler[2] = math.radians(rot); o.visible_shadow = False; return o


def text(s, loc, size, col='#241a1c', rot=(90, 0, 0)):
    c = bpy.data.curves.new(s, 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .002
    c.font = bpy.data.fonts.load(os.path.join(os.path.dirname(os.path.abspath(cutout_kit.__file__)), '..', 'fonts', 'LibreFranklin-Black.ttf'), check_existing=True)
    o = bpy.data.objects.new(s, c); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(r) for r in rot]; c.materials.append(flat(col)); return o


def ship(x, y):
    red, cream, wood = paint('#b8321f', '#a32a1c', 1.2), paint('#f3e3c2', '#eedcb8', 1.0), paint('#9a5a30', '#864c28', 2.5)
    def hull(u, v):
        s = u * 2 - 1; wd = 1.9 * (1 - abs(s) ** 3.2) * (.55 + .45 * v ** .6); return (x + 8.2 * s * (1 + .10 * v), y - wd, -.9 + 2.9 * v + .9 * abs(s) ** 2.4)
    grid('hull', hull, 40, 10, [red, cream, wood], lambda u, v: 1 if .62 < v < .74 else 2 if v > .92 else 0, .035)
    grid('deck', lambda u, v: (x + 8.2 * (u * 2 - 1), y + (v * 2 - 1) * 1.8 * (1 - abs(u * 2 - 1) ** 3.2), 1.75 + .9 * abs(u * 2 - 1) ** 2.4), 24, 2, [wood], w=0)
    for i in range(5): solid('cyl', (.17, .17, .05), (x - 5 + 2.5 * i, y - 1.93 + (.18 if i in (0, 4) else 0), 1.02 + (.05 if i in (0, 4) else 0)), paint('#2b2030'), (90, 0, 0), 0, .02, 20)
    for mx, h in ((-3.4, 7.2), (2.4, 8.4)):
        solid('cyl', (.13, .08, h), (x + mx, y, 1.6 + h / 2), wood, bevel=0, w=.022, seg=14)
        for k, (z, hw_, dz) in enumerate(((h * .42, 1.9, h * .36), (h * .82, 1.45, h * .32))):
            solid('cyl', (.06, .06, hw_ * 2.2), (x + mx, y - .16, 1.6 + z + dz / 2), wood, (0, 90, 0), 0, .018, 12)
            grid('sail', lambda u, v, mx=mx, z=z, hw_=hw_, dz=dz: (x + mx + (u * 2 - 1) * hw_ * (1.08 - .12 * v), y - .22 - .55 * math.sin(math.pi * u) * math.sin(math.pi * (.15 + .7 * v)), 1.6 + z - dz / 2 + dz * v + .10 * math.sin(math.pi * u) * (1 - v)), 16, 10, [cream, paint('#e88d3a', '#dd7f30', 2)], lambda u, v: 1 if k and .36 < u < .64 else 0, .024)
        grid('flag', lambda u, v, mx=mx, h=h: (x + mx + .08 + 1.0 * u, y + .10 * math.sin(u * 7), 1.7 + h - .05 + .42 * (v - .5) * (1 - .6 * u)), 10, 2, [paint('#2f7fd6')], w=.018)


def dock():
    """Planks, posts and rope in front; open water, a far town and clouds behind - the set runs to the horizon."""
    rng = random.Random(4); sea = paint('#2d86d8', '#3f9ae8', .35, .5); solid('box', (400, 400, .1), (0, 180, -.95), sea, w=0, bevel=0)
    for i in range(46): x = rng.uniform(-24, 26); solid('box', (rng.uniform(.7, 2.2), .05, .02), (x, rng.uniform(1.8, 26), -.88), glow('#a9dcff', 1.), w=0, bevel=0)
    W = [paint(c, d, 3) for c, d in (('#b06e3c', '#a36434'), ('#a46536', '#965a2e'), ('#ba7844', '#ad6c3b'))]
    for i in range(58): solid('box', (.50, 4.6, .12), (-16 + i * .52, -1.1, -.06), W[rng.randrange(3)], (0, 0, rng.uniform(-.5, .5)), .02, .010)
    for i in range(9):
        x = -14.6 + i * 3.4; solid('cyl', (.17, .17, 2.1), (x, 1.05, -.05), paint('#7d4a2c', '#6d3f25', 3), bevel=.03, w=.018, seg=18); solid('cyl', (.20, .20, .10), (x, 1.05, .98), paint('#f3e3c2'), bevel=.02, w=.014, seg=18)
        if i < 8:
            R = [(x + 3.4 * t / 12, 1.05, .80 - .32 * math.sin(math.pi * t / 12)) for t in range(13)]; c = bpy.data.curves.new('rope', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = .035; p = c.splines.new('POLY'); p.points.add(12)
            for q, z in zip(p.points, R): q.co = (*z, 1)
            c.materials.append(paint('#e7cd92')); o = bpy.data.objects.new('rope', c); bpy.context.scene.collection.objects.link(o)
    cols = ['#e8705a', '#f2c04e', '#57b7a0', '#f0e2c4', '#e58f3c', '#7fa6e0', '#d8566a']; roof, win, tr = paint('#7a3b3f', '#6b3238', 3), paint('#2c3f6e'), paint('#fff3d8')
    solid('box', (34, 3, 1.6), (-19, 9.0, -.35), paint('#a9b0c0', '#98a0b4', 1.5), w=.02)                      # quay of the old town
    for i in range(9):
        x, w, h = -34 + i * 3.45, 3.3, rng.uniform(4.2, 6.2); m = paint(cols[i % 7]); solid('box', (w, 2.4, h), (x, 9.3, .45 + h / 2), m, w=.03)
        grid('roof', lambda u, v, x=x, w=w, h=h: (x + (v * 2 - 1) * (w / 2 + .18), 8.0 + 2.6 * u, .45 + h + 1.5 * (1 - abs(v * 2 - 1))), 1, 2, [roof], w=.03); g = Shape().fill([(-w / 2, 0), (w / 2, 0), (0, 1.36)], flat(cols[i % 7])).stroke(ellipse(.30, .30, 0, .46), .07).fill(ellipse(.27, .27, 0, .46), flat('#2c3f6e')); card('gable', g, (x, 8.09, .45 + h))
        for a in (-1, 0, 1):
            for b in range(int(h // 1.7)): solid('box', (.62, .06, .92), (x + a * .98, 8.08, 1.55 + b * 1.6), tr, w=.014); solid('box', (.44, .06, .74), (x + a * .98, 8.04, 1.55 + b * 1.6), win, w=0)
    puff = lambda n: Shape().fill(ellipse(1.5, .34, 0, .05), flat('#ffffff')).fill(ellipse(.62, .52, -.45, .30), flat('#ffffff')).fill(ellipse(.80, .70, .28, .38), flat('#ffffff')).fill(ellipse(1.25, .16, .05, -.12), flat('#cfe6ff'))
    for i, (x, z, k) in enumerate(((-30, 21, 4.2), (-12, 27, 3.4), (9, 24, 4.6), (28, 19, 5), (-48, 15, 4))): card(f'cloud{i}', puff(i), (x, 90, z), k)


def ice(x, y, z, s=.62, rot=0):
    o = solid('box', (s * 1.15, s * .8, s * .72), (x, y, z), paint('#9fdcff', '#d6f3ff', 2.2, .25, .32), (0, 0, rot), .03, .014); m = Shape(); k = s * 1.15
    for a, b, l in ((-.36, .06, .20), (-.28, -.02, .30), (.22, .10, .14)): m.stroke([(a * k, b * k), ((a + l * .5) * k, (b + l * .42) * k)], .022, flat('#ffffff'))
    g = m.build('glint', o, 1, (0, -s * .405, 0)); return o


def stack():
    for i, (x, z) in enumerate(((2.05, .23), (2.80, .23), (3.55, .23), (2.42, .69), (3.18, .69), (2.80, 1.15))): ice(x, .05, z, rot=(-3, 2, -2, 3, -3, 4)[i])
    s = Shape(); r = random.Random(2); [s.stroke([(a := r.uniform(-1.1, 1.1), 0), (a + r.uniform(-.12, .12), r.uniform(.10, .24))], .022, flat(('#f0c65a', '#d9a63c')[q % 2])) for q in range(60)]; o = s.build('straw', None, 1); o.location = (2.8, -.34, 0)


def hero(cam):
    h = Cutout('loader', body='#1f8a6d', trousers='#4a3340', shoes='#5a3524', hair='side', hair_col='#6a3a20', skin='#fbf3e6', ears=True, cam=cam)
    h.body_shape(('fill', [(-.13, .915), (.13, .915), (.16, .80), (0, .60), (-.16, .80)], '#fff6e2'), ('fill', [(-.05, .86), (.05, .86), (.07, .66), (0, .60), (-.07, .66)], '#e8573f'), ('line', [(0, .60), (0, .19)], .016), *[('plain', ellipse(.022, .022, .07, z), '#f4d06a') for z in (.30, .42, .54)]); return h


def crowd(cam):
    a = Cutout('docker', body='#e6ecf5', trousers='#33507a', hair=None, hat='beanie', hat_col='#d8402f', cam=cam); a.body_shape(*[('band', z, z + .07, '#d8402f') for z in (.28, .43, .58)])
    b = Cutout('captain', body='#23408f', trousers='#e9e2d0', hair='crop', hair_col='#8d8a92', hat='cap', hat_col='#23408f', cam=cam, far='L'); b.body_shape(*[('plain', ellipse(.028, .028, x, z), '#f6cf55') for x in (-.09, .09) for z in (.34, .48, .62)], ('line', [(0, .90), (0, .19)], .016))
    b.head_shape(('fill', smooth([(-.30, .16), (-.16, .25), (0, .22), (.16, .25), (.30, .16), (.24, .03), (0, -.05), (-.24, .03)], True), '#c9c6cc'), layer=2)
    c = Cutout('merchant', body='#d99a2b', trousers='#5b3a68', hair=None, hat='bowler', hat_col='#5b3a68', shoes='#2f2430', cam=cam); c.body_shape(('fill', [(-.12, .90), (.12, .90), (0, .52)], '#fff6e2'), ('fill', [(-.10, .84), (0, .79), (.10, .84), (.10, .72), (0, .77), (-.10, .72)], '#c23b6b'))
    d = Cutout('girl', body='#e0568c', hair='long', hair_col='#7a3b1f', cam=cam); d.body_shape(('band', .22, .34, '#fff0d0')); return a, b, c, d


def scene_dock(f0, f1, w):
    """'He loaded a ship with ice and sent it to the hottest island he could find.' - one flight: ice, man, ship, sign, horizon."""
    mood('day', sun=(-52, 40), energy=3.8, key='#ffe2b0'); dock(); ship(6.0, 4.3); stack(); gobo((1, -3.0, 0), 34, 3.6)
    cam = Fly([(0, (2.5, -2.7, 1.0), (1.45, 0, 1.04), 27, -5), (.8, (1.1, -3.7, 1.25), (1.35, 0, 1.22), 27, -1), (1.8, (-.5, -4.6, 1.45), (1.55, 1, 1.85), 24, 3), (2.7, (-1.9, -5.0, 1.75), (1.5, 2, 2.35), 23, 4), (3.7, (-2.7, -5.6, 2.7), (2.4, 4, 3.5), 23, 0)])
    h = hero(cam.ob); block = ice(0, 0, 0, .50); h.hold('R', block, (-.57, .56, .04)); h.reach(.34)
    h.key(0, at=(1.05, -.35, 0), pose='hold', L=(-.57, 1.48), R=(.57, 1.48), face='calm', look=(.55, -.15)); h.key(w('ice') - .1, face='smirk', look=(.1, .1), tilt=5); h.key(w('hottest') - .05, face='smug', look=(.6, .3), lean=-4)
    solid('box', (.12, .12, 2.7), (-.75, .55, 1.35), paint('#8a5230', '#774527', 3), w=.014); solid('box', (1.75, .08, .78), (-.75, .47, 2.35), paint('#fff0cf', '#f7e2b4', 2), (0, -3, 0), .02, .016)
    text('ICE', (-.75, .42, 2.50), .34, '#2f7fd6', (90, -3, 0)); text('TO THE TROPICS', (-.75, .42, 2.19), .17, '#d8402f', (90, -3, 0)); return cam, [h]


def scene_laugh(f0, f1, w):
    """'The whole harbour burst out laughing.' - sweep along the laughing faces and end on the one that does not care."""
    mood('day', sun=(-52, 34), energy=4.0, key='#ffd08a'); dock(); gobo((-10, -3.3, 0), 30, 4.4); t0 = f0 / FPS
    cam = Fly([(t0, (-11.6, -4.6, 1.15), (-11.2, 0, 1.38), 31, 5), (t0 + .75, (-10.2, -4.1, 1.35), (-9.75, 0, 1.36), 31, 2), (f1 / FPS, (-8.3, -3.0, 1.42), (-8.25, 0, 1.28), 31, -2)])
    a, b, c, d = crowd(cam.ob); h = hero(cam.ob); L = w('burst') - .08
    a.key(t0, at=(-12.25, -.1, 0), pose='crossed', face='bored', look=(.6, 0)); a.key(L, pose='laugh', face='laugh'); c.key(t0, at=(-11.15, .35, 0), pose='akimbo', face='shock', look=(.6, 0)); c.key(L + .08, pose='point_R', face='laugh', tilt=-7)
    b.key(t0, at=(-10.15, -.05, 0), pose='akimbo', face='angry', look=(.6, 0)); b.key(L + .03, pose='laugh', face='joy'); d.key(t0, at=(-9.30, .50, 0), pose='stand', face='warm', look=(.6, 0)); d.key(L + .12, pose='cheer', face='laugh')
    for q in (a, c, d): q.talk(L + .1, f1 / FPS)
    h.key(t0, at=(-8.15, -.35, 0), pose='hold', L=(-.57, 1.48), R=(.57, 1.48), face='calm', look=(.2, 0)); h.key(w('out'), eyes='closed', tilt=-3, ease=.3); h.key(w('laughing') + .1, face='smirk', look=(-.5, .1), tilt=3); block = ice(0, 0, 0, .50); h.hold('R', block, (-.57, .56, .04)); h.reach(.34); return cam, [a, b, c, d, h]


if __name__ == '__main__':
    from film_runner import run; run(globals())
