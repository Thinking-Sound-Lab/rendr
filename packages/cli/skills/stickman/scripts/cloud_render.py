"""cloud_render.py - the final render on Rendr. Without --pay it only checks and prints the price.

  python cloud_render.py film.py scenes.json OUT [--with places.py cast.py] [--only a,b] [--project p-...] [--rate N] [--cap N] [--pay]

film.py ends with film_runner's run(globals()); words.fixed.json lies next to scenes.json.
  OUT/film/<scene>/<frame>.png   the frames for assemble.py (links to the downloads)
  OUT/raw/<scene>/               the downloads     OUT/runs/   which run made which scene (delete one to render that scene again)
Run it again after a crash or the cap: finished frames are kept, a run still going is picked up, and one that failed or was stopped is replaced.
To redo a scene after a fix: --only thatscene --again (leave --again out to carry on a redo that stopped).  Start it detached; it takes longer than one tool call.
Prices, --rate and --cap are in what the account pays in: a plan's credits, or dollars.
ASK FIRST: show the user the printed price and get a yes before --pay. The machine is switched off at the end, on errors too."""
import argparse, glob, json, os, re, shutil, signal, subprocess, sys, time
import cv2

HERE = os.path.dirname(os.path.abspath(__file__)); PROJ = re.compile(r'p-\d{8}-\d{6}-[a-f0-9]{4}')
a = argparse.ArgumentParser(); a.add_argument('film'); a.add_argument('scenes'); a.add_argument('out'); a.add_argument('--with', dest='extra', nargs='*', default=[]); a.add_argument('--only'); a.add_argument('--again', action='store_true')
a.add_argument('--project'); a.add_argument('--machine', default='g6.xlarge'); a.add_argument('--rate', type=float, help='credits or dollars an hour (default: what the account pays)'); a.add_argument('--cap', type=float, help='stop at this many credits or dollars (default: 200 credits or $5)'); a.add_argument('--pay', action='store_true'); a = a.parse_args()
O = os.path.abspath(a.out); J = json.load(open(a.scenes)); S = {s['id']: s['render'] for s in J['scenes']}; ids = a.only.split(',') if a.only else list(S); n = {s: S[s][1] - S[s][0] + 1 for s in ids}; words = os.path.join(os.path.dirname(os.path.abspath(a.scenes)), 'words.fixed.json')
[os.makedirs(os.path.join(O, d), exist_ok=True) for d in ('up/job/film', 'up/job/kit/scripts', 'up/job/kit/fonts', 'up/job/data', 'build', 'raw', 'film', 'runs')]
say = lambda *q: print(time.strftime('%T'), *q, flush=True); rec = lambda s: f'{O}/runs/{s}'; got = lambda s: glob.glob(f'{O}/raw/{s}/*.jpg')


def rendr(*q, **kw):
    """One rendr command -> (its JSON or None, everything it printed)."""
    try: r = subprocess.run(['rendr', *q, '--json'], capture_output=True, text=True, timeout=1200, **kw)
    except subprocess.TimeoutExpired: return None, 'rendr did not answer'
    i = r.stdout.find('{')
    try: return json.loads(r.stdout[i:]) if i >= 0 else None, r.stdout + r.stderr
    except json.JSONDecodeError: return None, r.stdout + r.stderr


def account():
    """What this account has left and pays an hour. A plan pays in credits, a prepaid balance in dollars."""
    me, o = rendr('whoami')
    if not me: sys.exit(o.strip()[-600:] or 'rendr is not signed in: run `rendr login`')
    plan = me.get('subscription'); return dict(plan=plan, left=plan['credits'] if plan else me['balanceMicros'] / 1e6)


ME = account(); PLAN = ME['plan']; money = lambda q: f'{q:.0f} credits' if PLAN else f'${q:.2f}'
if a.rate is None: a.rate = PLAN['creditsPerHour'].get(a.machine) if PLAN else {'g6.xlarge': 1.39}.get(a.machine)
if a.rate is None: sys.exit(f'{a.machine} is not in this plan, which has {", ".join(PLAN["creditsPerHour"])}.' if PLAN else f'Give the hourly price of {a.machine} with --rate.')
if a.cap is None: a.cap = 200. if PLAN else 5.


# 1. everything the scenes need, one build script each
for f in [a.film, *a.extra]: shutil.copy(f, f'{O}/up/job/film/')
for f in ('cutout_kit.py', 'film_runner.py', 'example_scene.py', 'hero.py'): shutil.copy(f'{HERE}/{f}', f'{O}/up/job/kit/scripts/')
for f in glob.glob(f'{HERE}/../fonts/*.ttf'): shutil.copy(f, f'{O}/up/job/kit/fonts/')
for f in (a.scenes, words): shutil.copy(f, f'{O}/up/job/data/')
for s in ids: open(f'{O}/build/{s}.py', 'w').write(f"""import bpy, os, sys
B = os.path.join(os.path.dirname(bpy.data.filepath), 'job'); os.environ['FILM_BUILD'] = '1'; sys.path[:0] = [os.path.join(B, 'film'), os.path.join(B, 'kit', 'scripts')]; F = os.path.join(B, 'film', {os.path.basename(a.film)!r})
sys.argv = ['blender', '--', {s!r}, os.path.join(B, 'data', {os.path.basename(a.scenes)!r}), '/tmp/out', '100']
exec(compile(open(F).read(), F, 'exec'), {{'__name__': '__main__', '__file__': F}})
""")
missing = lambda s: [f for f in range(S[s][0], S[s][1] + 1) if a.again and not a.pay or not os.path.exists(f'{O}/raw/{s}/{f:04d}.jpg')]
if a.again and a.pay:          # a price alone never moves finished frames
    for s in ids:
        for q in (rec(s), f'{O}/raw/{s}'): os.path.exists(q) and os.rename(q, f'{q}.old{int(time.time())}')
todo = [s for s in ids if missing(s)]; N = sum(missing(s)[-1] - missing(s)[0] + 1 for s in todo); lo, hi = ((N * k + 45 * len(todo) + 240) * bool(todo) for k in (.5, 1.)); cost = lambda q: q / 3600 * a.rate
print(f'{len(todo)} scenes, {N} frames at 1080x1920 on {a.machine}: about {lo / 60:.0f}-{hi / 60:.0f} min, {money(cost(lo))} to {money(cost(hi))} (measured .5-1 s a frame, 45 s to build a scene, 4 min to start). Stops at {money(a.cap)}. The account has {money(ME["left"])}.')
if not a.pay: sys.exit('Nothing started. Get the user\'s yes to this price, then add --pay.')

# 2. render, one scene at a time. Everything from the first paid step on is inside the try, so the machine is always switched off
b0, t0 = ME['left'], time.time(); pf = f'{O}/project'; P = a.project or (open(pf).read().strip() if os.path.exists(pf) else None); say('balance', money(b0))
spent = lambda: cost(time.time() - t0)
status = lambda s: rendr('project', 'status', P, '--run', open(rec(s)).read().strip(), '--out', f'{O}/raw/{s}')


def fetch(s, running=False):
    """Download all a run has rendered: one that was stopped is over before its frames are here. -> (its last status, whether all are here)
    running: the machine may still be on, so the cap counts."""
    still = 0
    while True:
        if running: budget()
        k = len(got(s)); r, o = status(s)
        if r and r['done'] and not (r.get('render') or {}).get('downloadsPending'): return r, True
        if r and not r['done'] and running: return r, False
        still = 0 if len(got(s)) > k else still + 1
        if still > 5: return r, False
        time.sleep(3)


class Cap(Exception): pass


def budget():
    if spent() >= a.cap: raise Cap


def wait(*q):
    """Ask until a run is done. Status also downloads what is ready, for up to 90 s a call."""
    lost = 0
    while True:
        budget(); r, o = rendr('project', 'status', P, *q)
        if r and r['done']: return r
        lost = 0 if r else lost + 1
        if lost > 20: sys.exit('rendr does not say how the run is going: ' + o.strip()[-400:])
        time.sleep(4)


def build(s):
    for k in range(3):
        budget(); r, o = rendr('project', 'exec', P, '--script', f'{O}/build/{s}.py', '--machine', a.machine, '--yes')
        if r and not r['done']: r = wait('--run', r['runId']); o = json.dumps(r, indent=1)          # a cold machine takes longer than one call
        open(f'{O}/runs/{s}.build.log', 'w').write(o)
        if r: return r['ok'] and 'BUILT ' + s in (r.get('stdout') or '')          # a script that failed once fails again: fix it, don't pay for more tries
        say(s, 'not started:', o.strip().split('\n')[-1][:200]); wait()
    return False


def stop():
    for k in range(3):
        r, o = rendr('project', 'stop', P)
        if r: return say('machine off')
        time.sleep(3)
    say(f'COULD NOT SWITCH THE MACHINE OFF. Run `rendr project stop {P}` now:', o.strip()[-300:])


signal.signal(signal.SIGTERM, lambda *q: sys.exit('stopped'))          # so that the finally below runs
try:
    if todo and not P:          # not interruptible: the machine is on before its project's name is known here
        old = [(g, signal.signal(g, signal.SIG_IGN)) for g in (signal.SIGINT, signal.SIGTERM)]
        r, o = rendr('project', 'init', '--machine', a.machine, '--yes', '--no-wait', start_new_session=True); m = PROJ.search(o); P = r['projectId'] if r else m[0] if m else None
        for g, h in old: signal.signal(g, h)
        if not r: sys.exit(o.strip()[-600:])
    if P: open(pf, 'w').write(P); say('project', P)
    for s in list(todo):          # what became of the runs of last time
        if not os.path.exists(rec(s)): continue
        r, here = fetch(s, running=True)
        if not r or r['done'] and not here: sys.exit(f'{s}: its earlier run has frames that could not be downloaded. Nothing new was started: run this again')
        if r['done'] and missing(s): os.rename(rec(s), f'{rec(s)}.old{int(time.time())}'); say(s, 'its earlier run stopped early, rendering the missing frames')
        elif r['done']: todo.remove(s)
    if todo:
        r = wait()          # a run left over from last time blocks the project
        if r['action'] == 'init' and not r['ok']: sys.exit(f"the project was not made: {r.get('failure')}")
        while True:          # an upload stops after 90 s and carries on in the next call
            budget(); r, o = rendr('project', 'upload', P, f'{O}/up')
            if not r: sys.exit('upload failed: ' + o.strip()[-600:])
            if not r['pending']: break
            say(len(r['pending']), 'files still to upload')
    for s in todo:
        if not os.path.exists(rec(s)):
            if not build(s): say(s, 'SKIPPED, see', f'runs/{s}.build.log'); continue
            budget(); f = missing(s); r, o = rendr('project', 'render', P, '--frames', f'{f[0]}-{f[-1]}', '--machine', a.machine, '--yes', '--no-wait')
            if not r: say(s, 'NOT RENDERED:', o.strip()[-300:]); continue
            open(rec(s), 'w').write(r['runId'])
        r = wait('--run', open(rec(s)).read().strip(), '--out', f'{O}/raw/{s}'); say(s, f"{len(got(s))}/{n[s]} here, about {money(spent())}", '' if r['ok'] else f"FAILED: {r.get('failure')}")
except Cap: say(f'CAP of {money(a.cap)} reached. Run the same command again to carry on, after a new yes')
finally: P and stop()

# 3. machine is off: fetch what is missing, open every frame, link for assemble.py
bad = {}
for s in ids:
    if missing(s) and os.path.exists(rec(s)): fetch(s)
    os.makedirs(f'{O}/film/{s}', exist_ok=True)
    for f in range(S[s][0], S[s][1] + 1):
        p, l = f'{O}/raw/{s}/{f:04d}.jpg', f'{O}/film/{s}/{f:05d}.png'; im = cv2.imread(p) if os.path.exists(p) else None
        if im is None or im.shape[:2] != (1920, 1080) or im.mean() < 8: bad.setdefault(s, []).append(f); continue
        os.remove(l) if os.path.lexists(l) else None; os.symlink(p, l)
b1 = account()['left']; say('DONE' if not bad else f'MISSING OR BLACK: { {s: (len(v), v[:3]) for s, v in bad.items()} }', f'spent {money(b0 - b1)}, {money(b1)} left'); sys.exit(1 if bad else 0)
