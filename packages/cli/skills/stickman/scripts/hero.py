"""hero.py - the default hero. The HEAD stays the same from film to film: always-standing hair, brown skin, ears, button nose,
white half-closed eyes. The clothes change with the story: pass body colour, trousers, a hat, then draw ONE loud idea on the body.

  from hero import hero, lineman, rope
  h = hero(cam.ob, body='#2f6fd0')          # plain
  h = lineman(cam.ob)                       # the costume of the first film, as an example of a loud idea"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cutout_kit import *

OURS = dict(eyes='white', hands='skin', ears=True)          # everybody in our films shares these three
HEAD = dict(hair='static', hair_col='#2b1c22', skin='#dba271', nose='button')


def hero(cam=None, name='hero', body='#12a39a', trousers='#43324a', shoes='#6b3f2a', hat=None, hat_col='#ffc42e'):
    return Cutout(name, body=body, trousers=trousers, shoes=shoes, hat=hat, hat_col=hat_col, cam=cam, **HEAD, **OURS)


def rope(pts, col, w=.052, edge=.026):
    """A drawn cable: ink line under a coloured one."""
    return [('line', pts, w + edge), ('line', pts, w, col)]


def lineman(cam=None, name='lineman', hat=None):
    h = hero(cam, name, hat=hat); GOLD = '#f6c945'
    # the one loud idea: a thick orange coil of wire across the chest
    for i, d in enumerate((-.085, 0, .085)):
        h.body_shape(*rope(smooth([(-.285 + d * .5, .80 + d * .55), (-.08 + d * .6, .58 + d * .7), (.12 + d * .5, .42 + d * .8), (.33, .30 + d * .85)]), ('#ff7a1c', '#ff962e', '#ff7a1c')[i]), name=f'wire{i}', layer=2 + i * .4)
    h.body_shape(*rope(smooth([(.30, .30), (.37, .16), (.34, -.02), (.40, -.14)]), '#ff7a1c'), ('fill', [(.35, -.30), (.45, -.30), (.46, -.13), (.34, -.13)], '#2b2733'), ('line', [(.375, -.31), (.375, -.37)], .024, GOLD), ('line', [(.425, -.31), (.425, -.37)], .024, GOLD), name='plug', layer=6)
    h.body_shape(('fill', [(-.352, .155), (.352, .155), (.352, .245), (-.352, .245)], '#8a5530'), ('fill', [(-.055, .150), (.055, .150), (.055, .250), (-.055, .250)], GOLD), name='belt', layer=4)
    h.body_shape(('fill', [(-.29, .07), (-.13, .07), (-.13, .215), (-.29, .215)], '#a96a3c'), ('fill', [(-.255, .20), (-.215, .20), (-.215, .335), (-.255, .335)], '#e23d3d'), ('line', [(-.175, .21), (-.175, .30)], .026), name='tools', layer=5)
    return h
