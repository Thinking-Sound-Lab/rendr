"""film_runner.py - the last lines of every film script:   from film_runner import run; run(globals())

  Blender -b --factory-startup -P film.py -- <scene id | a,b,c | all> <scenes.json> <frames_root> [percent] [step] [stills]

Scene functions are  def scene_<id>(f0, f1, w): ... return cam, [people]   and take every key time from the narration:
  w('dark')     start of the word "dark" inside this scene (seconds)
  w('and', 1)   the second "and": common words come more than once, and the first is often the wrong one
stills = '.2,.5,.9' renders only those points of the scene. words.fixed.json lies next to scenes.json.
With FILM_BUILD=1 in the environment the scene is built and saved for another machine to render (cloud_render.py uses this)."""
import json, os, random, sys
import bpy
import cutout_kit as K


def run(ns):
    A = sys.argv[sys.argv.index('--') + 1:]; J = json.load(open(A[1])); W = json.load(open(os.path.join(os.path.dirname(os.path.abspath(A[1])), 'words.fixed.json')))
    nz = lambda q: q.lower().strip('.,?!"').replace('’', "'"); ids = [q['id'] for q in J['scenes']] if A[0] == 'all' else A[0].split(','); pct = int(A[3]) if len(A) > 3 else 100
    K.WORDS[:] = [(x['start'], x['end'], x['w']) for x in W]          # talking mouths open on the real syllables
    for sid in ids:
        s = next(q for q in J['scenes'] if q['id'] == sid); f0, f1 = s['render']; random.seed(sid)

        def at(q, k=0, a=s['start'] - .12, b=s['end'] + .02):
            L = [x['start'] for x in W if nz(x['w']) == nz(q) and a <= x['start'] < b]
            if len(L) <= k: raise KeyError(f'"{q}" #{k} is not said in scene {sid}')
            return L[k]
        if 'SPAN' in ns: ns['SPAN'][:] = [f0, f1]          # sets that animate themselves (fans, flags) read their frame range here
        K.reset(); cam, cast = ns['scene_' + sid](f0, f1, at); K.bake_all(f0 - 1, f1 + 1); cam.bake(f0, f1); out = os.path.join(A[2], sid)
        if os.environ.get('FILM_BUILD'):
            q = bpy.context.scene; q.render.resolution_percentage = pct; q.eevee.taa_render_samples = 32; q.frame_start, q.frame_end = f0, f1; i = q.render.image_settings; i.file_format = 'JPEG'; i.quality = 98; i.color_mode = 'RGB'; q.frame_set(f0); print('BUILT', sid, f0, f1, q.render.engine, pct); return
        K.frame_report(cam, cast, f0, f1, 12)
        if len(A) > 5:
            for t in [float(q) for q in A[5].split(',')]: f = round(f0 + 4 + (f1 - f0 - 8) * t); K.render(out, f, f, pct, 32)
        else: K.render(out, f0, f1, pct, 32, int(A[4]) if len(A) > 4 else 1)
