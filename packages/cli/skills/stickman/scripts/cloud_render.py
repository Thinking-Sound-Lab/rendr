"""cloud_render.py - the final render on Rendr. Without --pay it only checks and prints the price.

  python cloud_render.py film.py scenes.json OUT [--with places.py cast.py] [--only a,b] [--project p-...] [--rate N] [--cap N] [--pay]

film.py ends with film_runner's run(globals()); words.fixed.json lies next to scenes.json.
  OUT/film/<scene>/<frame>.png   the frames for assemble.py (links to the downloads)
  OUT/raw/<scene>/               the downloads     OUT/runs/   which run made which scene (delete one to render that scene again)
Run it again after a crash: finished scenes are skipped and a run that was going is picked up, not paid twice.
To redo a scene after a fix: --only thatscene --again.  Start it detached; it takes longer than one tool call.
Prices, --rate and --cap are in what the account pays in: a plan's credits, or dollars.
ASK FIRST: show the user the printed price and get a yes before --pay. The machine is switched off at the end, on errors too."""
import argparse, glob, json, os, re, shutil, subprocess, sys, time
import cv2

HERE = os.path.dirname(os.path.abspath(__file__)); RUN = re.compile(r'r-\d{8}-\d{6}-[a-f0-9]{4}'); PROJ = re.compile(r'p-\d{8}-\d{6}-[a-f0-9]{4}')
a = argparse.ArgumentParser(); a.add_argument('film'); a.add_argument('scenes'); a.add_argument('out'); a.add_argument('--with', dest='extra', nargs='*', default=[]); a.add_argument('--only'); a.add_argument('--again', action='store_true')
a.add_argument('--project'); a.add_argument('--machine', default='g6.xlarge'); a.add_argument('--rate', type=float, help='credits or dollars an hour (default: what the account pays)'); a.add_argument('--cap', type=float, help='stop at this many credits or dollars (default: 200 credits or $5)'); a.add_argument('--pay', action='store_true'); a = a.parse_args()
O = os.path.abspath(a.out); J = json.load(open(a.scenes)); S = {s['id']: s['render'] for s in J['scenes']}; ids = a.only.split(',') if a.only else list(S); n = {s: S[s][1] - S[s][0] + 1 for s in ids}; words = os.path.join(os.path.dirname(os.path.abspath(a.scenes)), 'words.fixed.json')
[os.makedirs(os.path.join(O, d), exist_ok=True) for d in ('up/job/film', 'up/job/kit/scripts', 'up/job/kit/fonts', 'up/job/data', 'build', 'raw', 'film', 'runs')]
say = lambda *q: print(time.strftime('%T'), *q, flush=True); rec = lambda s: f'{O}/runs/{s}'; got = lambda s: glob.glob(f'{O}/raw/{s}/*.jpg')


def rendr(*q, t=1200):
    try: r = subprocess.run(['rendr', *q], capture_output=True, text=True, timeout=t); return r.stdout + r.stderr
    except subprocess.TimeoutExpired: return 'still running (timed out here)'


def account():
    """What this account has left and pays an hour. A plan pays in credits, a prepaid balance in dollars."""
    r = subprocess.run(['rendr', 'whoami', '--json'], capture_output=True, text=True, timeout=120)
    try: me = json.loads(r.stdout)
    except json.JSONDecodeError: sys.exit((r.stderr or r.stdout).strip()[-600:] or 'rendr is not signed in: run `rendr login`')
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
if a.again:
    for s in ids:
        if os.path.exists(rec(s)): os.rename(rec(s), f'{rec(s)}.old{int(time.time())}'); os.rename(f'{O}/raw/{s}', f'{O}/raw/{s}.old{int(time.time())}') if os.path.isdir(f'{O}/raw/{s}') else None
todo = [s for s in ids if len(got(s)) < n[s]]; N = sum(n[s] for s in todo); lo, hi = ((N * k + 45 * len(todo) + 240) * bool(todo) for k in (.5, 1.)); cost = lambda q: q / 3600 * a.rate
print(f'{len(todo)} scenes, {N} frames at 1080x1920 on {a.machine}: about {lo / 60:.0f}-{hi / 60:.0f} min, {money(cost(lo))} to {money(cost(hi))} (measured .5-1 s a frame, 45 s to build a scene, 4 min to start). Stops at {money(a.cap)}. The account has {money(ME["left"])}.')
if not a.pay: sys.exit('Nothing started. Get the user\'s yes to this price, then add --pay.')

# 2. render; one scene at a time, frames download while the next one builds
b0, t0 = ME['left'], time.time(); pf = f'{O}/project'; P = a.project or (open(pf).read().strip() if os.path.exists(pf) else None); say('balance', money(b0))
if not P:
    o = rendr('project', 'init', '--yes', '--machine', a.machine); m = PROJ.search(o); P = m[0] if m else sys.exit(o[-600:])
open(pf, 'w').write(P); say('project', P)
idle = lambda: 'still running' not in rendr('project', 'status', P)
poll = lambda s: rendr('project', 'status', P, '--run', open(rec(s)).read(), '--out', f'{O}/raw/{s}')
spent = lambda: cost(time.time() - t0)
try:
    for i in range(60):          # a run left over from last time blocks the project
        if idle(): break
        time.sleep(5)
    o = rendr('project', 'upload', P, f'{O}/up'); say(o.strip().split('\n')[0][:160])
    for s in todo:
        if spent() > a.cap: say('CAP reached, stopping'); break
        for k in range(5):
            if os.path.exists(rec(s)): break
            o = rendr('project', 'exec', P, '--script', f'{O}/build/{s}.py', '--yes'); open(f'{O}/runs/{s}.build.log', 'w').write(o)
            if 'BUILT ' + s not in o:          # the first step on a cold machine returns before it is done: wait it out, then build again
                say(s, 'not built yet:', o.strip().split('\n')[-1][:140])
                for q in range(60):
                    if idle(): break
                    time.sleep(5)
                continue
            m = RUN.findall(rendr('project', 'render', P, '--yes', '--no-wait', '--json')); open(rec(s), 'w').write(m[-1]) if m else time.sleep(15)
        if not os.path.exists(rec(s)): say(s, 'SKIPPED, see', f'runs/{s}.build.log'); continue
        while spent() < a.cap:          # status downloads for a while and returns: ask again until the machine says it is done
            o = poll(s)
            if re.search('render is done|render failed|was cancelled', o): break
            time.sleep(4)
        say(s, f'{len(got(s))}/{n[s]} here, about {money(spent())}')
finally: say(rendr('project', 'stop', P).strip().split('\n')[-1][:120])

# 3. machine is off: fetch what is missing, open every frame, link for assemble.py
bad = {}
for s in ids:
    for k in range(25):
        if len(got(s)) >= n[s] or not os.path.exists(rec(s)): break
        poll(s)
    os.makedirs(f'{O}/film/{s}', exist_ok=True)
    for f in range(S[s][0], S[s][1] + 1):
        p, l = f'{O}/raw/{s}/{f:04d}.jpg', f'{O}/film/{s}/{f:05d}.png'; im = cv2.imread(p) if os.path.exists(p) else None
        if im is None or im.shape[:2] != (1920, 1080) or im.mean() < 8: bad.setdefault(s, []).append(f); continue
        os.remove(l) if os.path.lexists(l) else None; os.symlink(p, l)
b1 = account()['left']; say('DONE' if not bad else f'MISSING OR BLACK: { {s: (len(v), v[:3]) for s, v in bad.items()} }', f'spent {money(b0 - b1)}, {money(b1)} left'); sys.exit(1 if bad else 0)
