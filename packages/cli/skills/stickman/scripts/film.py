#!/usr/bin/env python3
"""film.py - draws a stickman film on this computer: opens an unseen browser, draws every frame with three.js and encodes them.

  film.py sheet people.js lineup            who is in it (also: faces, moves, wardrobe; --who hero, --moves walk,laugh)
  film.py look film.js 0.5 2.1 4            stills at these seconds, side by side
  film.py look film.js --scene dock         eight stills through one scene (--count 12 for more)
  film.py look film.js --joins              five stills through every camera trip from one scene to the next
  film.py look film.js --cuts               five stills through every cut inside a scene
  film.py still film.js 2.4                 one picture at full size without words, for the cover
  film.py speeds film.js                    how fast the camera is, and where it is too fast
  film.py draft film.js                     the whole film small and quick, to watch it move
  film.py render film.js                    the finished pictures, 1080x1920, without sound
     both: --scene dock or --from 3 --to 5 draws only that part again and keeps the rest;
           --seconds 500 stops after so long: run the same command again and it goes on

Everything it makes goes into `build/` beside the film. It needs Chrome, Edge, Brave or Chromium (or BROWSER_PATH) and, for draft and
render, ffmpeg (or FFMPEG). It only uses Python's own library. Nothing leaves this computer."""
import argparse, hashlib, http.server, json, os, pathlib, queue, shutil, subprocess, sys, tempfile, threading, time, urllib.parse

HERE = pathlib.Path(__file__).resolve().parent
SKILL = HERE.parent
TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.txt': 'text/plain'}
PAGE = '''<!doctype html><meta charset="utf-8"><title>film</title>
<script type="importmap">{"imports":{"kit":"/kit/index.js","kit/":"/kit/","three":"/kit/vendor/three.module.js","three/addons/utils/BufferGeometryUtils.js":"/kit/vendor/BufferGeometryUtils.js"}}</script>
<style>@font-face{font-family:Franklin;src:url(/fonts/LibreFranklin-Black.ttf)}body{margin:0;font-family:Franklin}</style>
<body><script>addEventListener('error',(e)=>fetch('/error',{method:'POST',body:(e.message||'a file could not be read')+' '+(e.filename||e.target?.src||'')+':'+(e.lineno||'')}),true)</script>
<script type="module" src="/kit/runner.js"></script></body>'''


def ff():
    """The ffmpeg to use: FFMPEG, a .venv here, the one on the PATH, or the one the imageio-ffmpeg package brings."""
    for p in (os.environ.get('FFMPEG'), '.venv/bin/ffmpeg', '.venv/Scripts/ffmpeg.exe', shutil.which('ffmpeg')):
        if p and os.path.exists(p): return p
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        sys.exit('ffmpeg not found: install it, or set FFMPEG=/path/to/ffmpeg')


def browser():
    given = os.environ.get('BROWSER_PATH')
    if given: return given if os.path.exists(given) else sys.exit(f'BROWSER_PATH is {given}, which is not there')
    apps = [('Google Chrome',) * 2, ('Microsoft Edge',) * 2, ('Brave Browser',) * 2, ('Chromium',) * 2, ('Google Chrome for Testing',) * 2]
    mac = [f'{top}/Applications/{a}.app/Contents/MacOS/{b}' for top in ('', str(pathlib.Path.home())) for a, b in apps]
    win = [os.path.join(os.environ.get(k, ''), *p) for k in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA') for p in (('Google', 'Chrome', 'Application', 'chrome.exe'), ('Microsoft', 'Edge', 'Application', 'msedge.exe'), ('BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')) if os.environ.get(k)]
    for p in mac + win:
        if os.path.exists(p): return p
    for n in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'):
        if shutil.which(n): return shutil.which(n)
    sys.exit('no browser found: install Chrome, Edge, Brave or Chromium, or set BROWSER_PATH to one')


class Stop(Exception):
    pass


class Session:
    """A small web server for one job and the browser that does it."""

    def __init__(self, folder, job, frames=(), on_frame=None):
        self.folder, self.job, self.frames, self.on_frame = pathlib.Path(folder), job, list(frames), on_frame
        self.events, self.about, self.served = queue.Queue(), None, set()

    def file_of(self, path):
        """The file behind an address: the kit, the fonts or the film's folder, and nothing outside them."""
        for top, root in (('/kit/', SKILL / 'kit'), ('/fonts/', SKILL / 'fonts'), ('/film/', self.folder)):
            if path.startswith(top):
                root = root.resolve(); f = (root / path[len(top):]).resolve()
                return f if root in f.parents and f.is_file() else None

    def handler(self):
        me = self

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'
            def log_message(self, *a): pass

            def answer(self, code, body=b'', kind='text/plain'):
                self.send_response(code); self.send_header('content-type', kind); self.send_header('content-length', str(len(body))); self.send_header('cache-control', 'no-store'); self.end_headers(); self.wfile.write(body)

            def ours(self):  # no other page on this computer may ask for files or send pictures
                here = f'127.0.0.1:{self.server.server_address[1]}'
                return self.headers.get('host') == here and self.headers.get('origin') in (None, 'http://' + here)

            def do_GET(self):
                if not self.ours(): return self.answer(403)
                path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
                if path == '/': return self.answer(200, PAGE.encode(), 'text/html; charset=utf-8')
                if path == '/job': return self.answer(200, json.dumps(me.job).encode(), 'application/json')
                if path == '/frames': return self.answer(200, json.dumps(me.pick()).encode(), 'application/json')
                f = me.file_of(path)
                if f: me.served.add(f); return self.answer(200, f.read_bytes(), TYPES.get(f.suffix.lower(), 'application/octet-stream'))
                if path not in ('/favicon.ico', '/film/direction.json'): me.events.put(('log', f'{path} is not there'))
                self.answer(404)

            def do_POST(self):
                body = self.rfile.read(int(self.headers.get('content-length') or 0))
                if not self.ours(): return self.answer(403)
                what, _, rest = self.path.strip('/').partition('/')
                if what == 'about': me.about = json.loads(body)
                elif what == 'frame': me.on_frame(int(rest), body)
                me.events.put((what, body if what == 'picture' else rest if what == 'frame' else body.decode('utf-8', 'replace')))
                self.answer(204)

        return Handler

    def pick(self):
        """Which frames to draw, once the film has said how long it is."""
        if callable(self.job.get('_pick')): return self.job['_pick'](self.about)
        return self.frames

    def run(self, seconds=None, on_event=None):
        exe, server = browser(), http.server.ThreadingHTTPServer(('127.0.0.1', 0), self.handler())
        server.daemon_threads = True; threading.Thread(target=server.serve_forever, daemon=True).start()
        profile, quiet = tempfile.mkdtemp(prefix='film-browser-'), float(os.environ.get('FILM_TIMEOUT', 300))
        args = [exe, '--headless=new', f'--user-data-dir={profile}', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--hide-scrollbars', '--force-device-scale-factor=1',
                '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--window-size=1080,1920']
        if sys.platform == 'darwin': args.append('--use-angle=metal')
        if hasattr(os, 'geteuid') and os.geteuid() == 0: args.append('--no-sandbox')
        log = open(os.path.join(profile, 'browser.log'), 'w+', errors='replace', encoding='utf-8')
        p = subprocess.Popen(args + [f'http://127.0.0.1:{server.server_address[1]}/'], stdout=log, stderr=log); began = heard = time.time(); result = None
        try:
            while True:
                if seconds and time.time() - began > seconds: raise Stop()
                try: what, body = self.events.get(timeout=1)
                except queue.Empty:
                    if p.poll() is not None or time.time() - heard > quiet:
                        log.flush(); log.seek(0); tail = '\n'.join(log.read().splitlines()[-12:])
                        sys.exit(f"the browser {'closed by itself' if p.poll() is not None else f'said nothing for {quiet:.0f} s'} ({exe})\n{tail}")
                    continue
                heard = time.time()
                if what == 'done': return result
                if what == 'error': sys.exit('the film stopped: ' + body.replace(f'http://127.0.0.1:{server.server_address[1]}', ''))
                if what == 'log': print('[film]', body, file=sys.stderr)
                elif what == 'about':
                    g = self.about['graphics']; print('drawn by', g, file=sys.stderr)
                    if any(k in g.lower() for k in ('swiftshader', 'llvmpipe', 'software', 'basic render')): print('WARN the browser has no graphics card here: this takes many times longer. Draw drafts, or use another computer.', file=sys.stderr)
                elif what in ('picture', 'speeds'): result = body
                if on_event: on_event(what, body)
        finally:
            p.terminate()
            try: p.wait(5)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
            log.close(); server.shutdown(); shutil.rmtree(profile, ignore_errors=True)


def split(path):
    f = pathlib.Path(path).resolve()
    if not f.is_file(): sys.exit(f'{path} is not there')
    return f.parent, '/film/' + urllib.parse.quote(f.name)


def out_of(args, folder, name):
    p = pathlib.Path(args.out) if getattr(args, 'out', None) else folder / 'build' / name
    p.parent.mkdir(parents=True, exist_ok=True); return p


def scene_of(about, name):
    s = next((s for s in about['scenes'] if s['id'] == name), None)
    if not s: raise ValueError(f"there is no scene \"{name}\"; there are {', '.join(s['id'] for s in about['scenes'])}")
    return s


def sheet(a):
    folder, film = split(a.film)
    png = Session(folder, dict(kind='sheet', what=a.what, film=film, who=a.who, names=a.moves.split(',') if a.moves else None)).run()
    out = out_of(a, folder, f'{a.what}.png'); out.write_bytes(png); print(out)


def look(a):
    folder, film = split(a.film)

    def pick(about):
        fps, n = about['fps'], about['frames']; at = [float(x) for x in a.seconds]
        if a.scene: s = scene_of(about, a.scene); at += [s['start'] + (s['end'] - s['start']) * (i + .5) / a.count for i in range(a.count)]
        if a.joins: at += [s['start'] + d for s in about['scenes'][1:] if not s.get('on') for d in (-.4, -.15, 0, .15, .4)]
        if a.cuts: at += [c['t'] + d for c in about['cuts'] for d in (-.4, -.12, 0, .12, .5)]
        return [min(n - 1, max(0, round(x * fps))) for x in at or [n / fps * (i + .5) / 10 for i in range(10)]]

    job = dict(kind='look', film=film, scale=1 if a.full else .5, samples=a.samples, wide=1080 if a.full else None, cols=5 if a.joins or a.cuts else None, text=not a.clean)
    s = Session(folder, job); s.pick = lambda: pick(s.about)
    jpg = s.run(); out = out_of(a, folder, 'look.jpg'); out.write_bytes(jpg); print(out)


def still(a):
    folder, film = split(a.film); out = out_of(a, folder, 'cover.jpg')
    s = Session(folder, dict(kind='frames', film=film, scale=1, samples=a.samples, text=a.captions), on_frame=lambda i, jpg: out.write_bytes(jpg))
    s.pick = lambda: [min(s.about['frames'] - 1, max(0, round(a.second * s.about['fps'])))]; s.run(); print(out)


def speeds(a):
    folder, film = split(a.film); s = Session(folder, dict(kind='speeds', film=film, scale=.25)); v = json.loads(s.run()); fps = s.about['fps']
    for q in s.about['scenes']:
        part = v[round(q['start'] * fps):max(round(q['start'] * fps) + 1, round(q['end'] * fps))]; mid = sorted(part)[len(part) // 2]
        first, runs = round(q['start'] * fps), []
        for i, x in enumerate(part):
            if x > 6 and runs and i - runs[-1][1] < 4: runs[-1][1] = i
            elif x > 6: runs.append([i, i])
        fast = ', '.join(f'{(first + a) / fps:.2f}-{(first + b + 1) / fps:.2f}' for a, b in runs)
        print(f"{q['id']:12s} {q['start']:6.2f}-{q['end']:6.2f}  usually {mid:4.1f} %, at most {max(part):4.1f} % of the picture a frame" + (f'   <- faster than 6 %, too fast to follow, at {fast} s' if fast else '') + ('   <- stands still' if mid < .03 else ''))


    cuts = [c['t'] for c in s.about['cuts']]
    if cuts:
        ends = [0] + cuts + [s.about['frames'] / fps]; long = [b - a for a, b in zip(ends, ends[1:])]
        print(f"{len(cuts)} cuts, the first at {cuts[0]:.1f} s; shots of " + ', '.join(f'{x:.1f}' for x in long) + ' s (the references: the opening 3-12 s, then 3-4 s on average)')


def directed(f):
    """What changes the pictures in what the desk wrote: not the comments, and not which shots are right as they are. Empty if nothing does."""
    try: changed = {i: q for i, s in json.loads(f.read_bytes())['shots'].items() if (q := {k: v for k, v in s.items() if k != 'ok'})}; return json.dumps(changed, sort_keys=True).encode() if changed else b''
    except (ValueError, KeyError, AttributeError): return f.read_bytes()


def fingerprint(folder, options, served=()):
    """Changes when the film would look different: with its code, its numbers, or a picture or font it has asked for."""
    h = hashlib.sha256(json.dumps(options, sort_keys=True).encode())
    for root in (SKILL / 'kit', folder):
        for f in sorted(root.rglob('*')):
            if f.is_file() and f.suffix in ('.js', '.json', '.mjs') and 'build' not in f.relative_to(root).parts and 'node_modules' not in f.parts:
                raw = directed(f) if f.name == 'direction.json' else f.read_bytes()
                if raw or f.name != 'direction.json': h.update(str(f.relative_to(root)).encode()); h.update(raw)
    for f in sorted(served):
        if f.suffix.lower() not in ('.js', '.json', '.mjs') and f.is_file(): h.update(f.name.encode()); h.update(f.read_bytes())
    return h.hexdigest()


def encode(frames, fps, out):
    r = subprocess.run([ff(), '-v', 'error', '-y', '-framerate', str(fps), '-i', str(frames / '%06d.jpg'), '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-tune', 'animation', '-pix_fmt', 'yuv420p',
                        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', str(out)], capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode: sys.exit('ffmpeg: ' + r.stderr[-800:])


def draw(a):
    small = a.command == 'draft'; folder, film = split(a.film); ff()
    options = dict(film=film, scale=.5 if small else 1, samples=a.samples or (8 if small else None))
    store = folder / 'build' / ('draft-frames' if small else 'frames'); store.mkdir(parents=True, exist_ok=True); note = store / 'drawn-from.json'
    known = json.loads(note.read_text(encoding='utf-8')) if note.exists() else {}; old = known.get('mark'); part = a.scene or a.start is not None or a.stop is not None
    began, todo, done = time.time(), [], []

    def pick(about):
        mark = fingerprint(folder, options, list(s.served)); n, fps = about['frames'], about['fps']; want = range(n)
        if part:
            lo, hi = (0 if a.start is None else a.start), (n / fps if a.stop is None else a.stop)
            if a.scene: q = scene_of(about, a.scene); lo, hi = q['start'] - .5, q['end'] + .5  # the trips into it and out of it, too
            want = range(max(0, round(lo * fps)), min(n, round(hi * fps)))
        elif old != mark or a.again:
            for f in store.glob('*.jpg'): f.unlink()
        for f in store.glob('*.jpg'):
            if int(f.stem) >= n: f.unlink()
        # Drawing a part again after a change: those frames go first, so that stopping and going on works the same way. The rest is kept, and noted as drawn before the change, so that the next part is drawn again too.
        kept = ({int(f.stem) for f in store.glob('*.jpg')} if old != mark else set(known.get('older', []))) if part or old == mark and not a.again else set()
        if part:
            for i in set(want) if a.again else kept & set(want): (store / f'{i:06d}.jpg').unlink(missing_ok=True)
            kept -= set(want)
        note.write_text(json.dumps(dict(mark=mark, older=sorted(kept))), encoding='utf-8')
        todo[:] = [i for i in want if not (store / f'{i:06d}.jpg').exists()]
        print(f'{n} frames, {n - len(todo)} are there already' if len(todo) < n else f'{n} frames', file=sys.stderr); return todo

    def save(i, jpg):
        t = store / f'{i:06d}.part'; t.write_bytes(jpg); t.replace(store / f'{i:06d}.jpg'); done.append(i)
        if len(done) in (3, 10) or len(done) % 100 == 0: per = (time.time() - began) / len(done); print(f'{len(done)}/{len(todo)}  {per:.2f} s a frame, about {per * (len(todo) - len(done)) / 60:.0f} min left', file=sys.stderr, flush=True)

    s = Session(folder, dict(kind='frames', **options), on_frame=save); s.pick = lambda: pick(s.about)
    try: s.run(seconds=a.seconds)
    except Stop: print(f'{len(done)} frames drawn, {len(todo) - len(done)} to go: run the same command again' + (', without --again' if a.again else ''), file=sys.stderr); sys.exit(3)
    n, fps = s.about['frames'], s.about['fps']; missing = [i for i in range(n) if not (store / f'{i:06d}.jpg').exists()]
    if missing: print(f'this part is drawn. {len(missing)} of {n} frames were never drawn: run it without --scene, --from and --to', file=sys.stderr); return
    out = out_of(a, folder, 'draft.mp4' if small else 'film-silent.mp4'); encode(store, fps, out); print(f'{out}  {n / fps:.2f} s, {len(done)} frames drawn in {(time.time() - began) / 60:.1f} min')


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sub = p.add_subparsers(dest='command', required=True)
    q = sub.add_parser('sheet'); q.add_argument('film', metavar='people.js'); q.add_argument('what', nargs='?', default='lineup', choices=('lineup', 'faces', 'moves', 'wardrobe')); q.add_argument('--who'); q.add_argument('--moves'); q.add_argument('--out'); q.set_defaults(run=sheet)
    q = sub.add_parser('look'); q.add_argument('film'); q.add_argument('seconds', nargs='*'); q.add_argument('--scene'); q.add_argument('--count', type=int, default=8); q.add_argument('--joins', action='store_true'); q.add_argument('--cuts', action='store_true'); q.add_argument('--full', action='store_true', help='full size'); q.add_argument('--clean', action='store_true', help='without captions'); q.add_argument('--samples', type=int, default=12); q.add_argument('--out'); q.set_defaults(run=look)
    q = sub.add_parser('still'); q.add_argument('film'); q.add_argument('second', type=float); q.add_argument('--captions', action='store_true'); q.add_argument('--samples', type=int, default=48); q.add_argument('--out'); q.set_defaults(run=still)
    q = sub.add_parser('speeds'); q.add_argument('film'); q.set_defaults(run=speeds)
    for name in ('draft', 'render'):
        q = sub.add_parser(name); q.add_argument('film'); q.add_argument('--scene'); q.add_argument('--from', dest='start', type=float); q.add_argument('--to', dest='stop', type=float); q.add_argument('--again', action='store_true', help='draw it again even if nothing changed'); q.add_argument('--samples', type=int); q.add_argument('--seconds', type=float); q.add_argument('--out'); q.set_defaults(run=draw)
    a = p.parse_args(); a.run(a)


if __name__ == '__main__': main()
