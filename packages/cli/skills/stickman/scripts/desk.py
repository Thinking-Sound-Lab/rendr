#!/usr/bin/env python3
"""desk.py - the director's desk for a stickman film: a page on this computer where cameras, people and poses are changed by hand.

  desk.py open   FOLDER [--port 4747]      serves the desk at http://127.0.0.1:4747 and opens it in the browser (--quiet: doesn't open it)
  desk.py notes  FOLDER [--open]           what the user has changed and written, for whoever works on the film (--open: only what isn't answered)
  desk.py answer FOLDER COMMENT "text"     says what was done about a comment and marks it as done; the open page shows it within three seconds

FOLDER holds the film.js, which ends with `export default directed({ ... })`. Whatever is done at the desk goes into FOLDER/direction.json, which
film.js reads, so film.py draws exactly what the desk showed. Only this computer can reach it, and it writes no other file (the last twenty
versions are kept in build/direction/). It needs nothing but Python and a browser."""
import argparse, contextlib, hashlib, http.server, json, os, pathlib, subprocess, sys, threading, time, urllib.parse, urllib.request, webbrowser

SKILL = pathlib.Path(__file__).resolve().parent.parent
PAGE = SKILL / 'studio'
TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg'}
EMPTY = {'shots': {}, 'comments': []}


def mark(data): return hashlib.sha256(data).hexdigest()[:16]


def merge(base, mine, theirs):
    """Two directions changed from the same one: what only one of them touched is taken from it; where both did, mine stays. The same as merge() in studio/edit.js."""
    pick = lambda b, m, t: t if m == b else m; by = lambda d: {c['id']: c for c in d.get('comments', [])}; B, M, T = by(base), by(mine), by(theirs)
    shots = {i: pick(base['shots'].get(i), mine['shots'].get(i), theirs['shots'].get(i)) for i in {**mine['shots'], **theirs['shots']}}
    comments = [pick(B.get(i), M.get(i), T.get(i)) for i in {**M, **T}]
    return {**theirs, **mine, 'shots': {i: s for i, s in shots.items() if s is not None}, 'comments': sorted((c for c in comments if c), key=lambda c: c['t'])}


class Desk:
    def __init__(self, folder):
        self.folder, self.file, self.old, self.lock, self.last = folder, folder / 'direction.json', folder / 'build/direction', threading.Lock(), None

    def read(self):
        """What the file says. A file that is there but can't be read is never taken for an empty one: the page would throw away everything in it."""
        for again in range(20):
            try: raw = self.file.read_bytes(); json.loads(raw); return raw
            except FileNotFoundError: return json.dumps(EMPTY).encode()
            except (OSError, ValueError):  # somebody is writing it at this moment
                if again == 19: raise
                time.sleep(.05)

    @contextlib.contextmanager
    def alone(self):
        """One writer at a time: the page through the server, and `desk.py answer`, which is another process. If one dies, the system lets go of its lock."""
        self.old.mkdir(parents=True, exist_ok=True)
        with self.lock, open(self.old / 'lock', 'a+b') as f:
            if os.name == 'nt':
                import msvcrt
                f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_LOCK, 1)
                try: yield
                finally: f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_EX); yield

    def write(self, raw, known, save=None, after=None, closing=False):
        """Saves only on top of the version the page has seen, so that nothing anybody else wrote is lost.
        save: the page's own name for this save. after: the one before it, whose answer a page that is being closed can't wait for.
        closing: nobody is there any more to put two versions together, so that is done here."""
        with self.alone():
            now = self.read()
            if after and self.last and self.last[0] == after: known = self.last[1]
            d = json.loads(raw)
            if not isinstance(d.get('shots'), dict) or not isinstance(d.get('comments'), list): return 400, b'not a direction'
            if known != mark(now):
                base = next((b for b in (f.read_bytes() for f in sorted(self.old.glob('*.json'), reverse=True)) if mark(b) == known), None) if closing else None
                if base is None: return 409, now
                d = merge(json.loads(base), d, json.loads(now))
            (self.old / f'{int(time.time() * 1000)}.json').write_bytes(now)
            for f in sorted(self.old.glob('*.json'))[:-20]: f.unlink()
            out = json.dumps(d, indent=1).encode(); part = self.file.with_suffix('.part'); part.write_bytes(out)
            for again in range(20):
                try: part.replace(self.file); break
                except PermissionError:  # Windows, while somebody reads it
                    if again == 19: raise
                    time.sleep(.05)
            self.last = (save, mark(out)); return 200, out

    def film(self):
        """Changes when the page would show another film: with its code, its words, its voice, a picture, or the kit. What the desk itself writes doesn't count."""
        h = hashlib.sha256()
        for root in (self.folder, SKILL / 'kit', PAGE):
            for top, folders, names in os.walk(root):
                folders[:] = sorted(f for f in folders if f not in ('build', 'node_modules') and not f.startswith('.'))
                for f in (pathlib.Path(top, n) for n in sorted(names)):
                    if f.suffix in TYPES and f != self.file: h.update(f'{f}{f.stat().st_mtime_ns}'.encode())
        return h.hexdigest()[:16]


def show(url):
    """In Chrome if it is there: the film is drawn by it too."""
    if sys.platform == 'darwin' and subprocess.run(['open', '-a', 'Google Chrome', url], stderr=subprocess.DEVNULL).returncode == 0: return
    webbrowser.open(url)


def serve(a):
    desk, port = Desk(a.folder), a.port
    roots = {'/studio/': PAGE, '/kit/': SKILL / 'kit', '/fonts/': SKILL / 'fonts', '/film/': a.folder}

    class Handler(http.server.BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        def log_message(self, *_): pass

        def answer(self, code, body=b'', kind='text/plain', **more):
            self.send_response(code); self.send_header('content-type', kind); self.send_header('content-length', str(len(body))); self.send_header('cache-control', 'no-store')
            for k, v in more.items(): self.send_header(k, v)
            self.end_headers(); self.wfile.write(body)

        def ours(self):  # no other page on this computer may read or change the film
            here = {f'127.0.0.1:{port}', f'localhost:{port}'}; origin = self.headers.get('origin')
            return self.headers.get('host') in here and (origin is None or origin.removeprefix('http://') in here)

        def do_GET(self):
            if not self.ours(): return self.answer(403)
            path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
            if path == '/': return self.answer(200, (PAGE / 'index.html').read_bytes(), TYPES['.html'])
            if path in ('/direction', '/state'):
                try: raw = desk.read()
                except (OSError, ValueError) as e: return self.answer(500, f'direction.json can\'t be read: {e}'.encode())
                if path == '/direction': return self.answer(200, raw, 'application/json', mark=mark(raw))
                return self.answer(200, json.dumps({'direction': mark(raw), 'film': desk.film(), 'folder': str(a.folder)}).encode(), 'application/json')
            for top, root in roots.items():
                if path.startswith(top):
                    root = root.resolve(); f = (root / path[len(top):]).resolve()
                    if root in f.parents and f.is_file() and f.suffix in TYPES: return self.answer(200, f.read_bytes(), TYPES[f.suffix])
            self.answer(404)

        def do_PUT(self):
            size = int(self.headers.get('content-length') or 0); body = self.rfile.read(size) if size < 4_000_000 else b''
            if not self.ours(): return self.answer(403)
            if self.path != '/direction' or not body: return self.answer(404)
            try: json.loads(body)
            except ValueError: return self.answer(400)
            try: code, out = desk.write(body, self.headers.get('if-match'), self.headers.get('save'), self.headers.get('after'), 'closing' in self.headers)
            except (OSError, ValueError) as e: return self.answer(500, f'direction.json can\'t be written: {e}'.encode())
            self.answer(code, out, 'application/json', mark=mark(out))

    class Server(http.server.ThreadingHTTPServer): allow_reuse_address = os.name != 'nt'  # there it would let two desks have one port
    try: server = Server(('127.0.0.1', port), Handler)
    except OSError:
        try: open_now = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/state', timeout=5)).get('folder')
        except (OSError, ValueError, AttributeError): open_now = None
        if open_now != str(a.folder): sys.exit(f'port {port} is taken{f" by the desk of {open_now}" if open_now else ""}: choose another --port')
        print(f'The desk is open already: http://127.0.0.1:{port}/'); a.quiet or show(f'http://127.0.0.1:{port}/'); return
    server.daemon_threads = True; url = f'http://127.0.0.1:{port}/'; print(f"The director's desk: {url}\n(close this window to stop it)", flush=True)
    if not a.quiet: threading.Timer(0.5, show, [url]).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass


def read(desk):
    try: raw = desk.read(); return raw, json.loads(raw)
    except (OSError, ValueError) as e: sys.exit(f"{desk.file} can't be read: {e}. Earlier versions are in {desk.old}")


def notes(a):
    d = read(Desk(a.folder))[1]; say = lambda v: json.dumps(v, ensure_ascii=False)
    for id, s in d['shots'].items():
        print(f'\n[{id}]' + ('  RIGHT AS IT IS' if s.get('ok') else '') + ''.join(f'  {k}: {say(s[k])}' for k in ('cut', 'shift', 'mood', 'move') if k in s))
        for k in s.get('cam', []): print(f"  camera at {k['u']:.2f}: looks at {[round(x, 2) for x in k['look']]}, {k['dist']:.1f} away, {k['az']:.0f} right, {k['el']:.0f} up, fov {k['fov']:.0f}, roll {k['roll']:.0f}")
        for g in s.get('added', []): print('  added:', say(g))
        for who, q in s.get('cast', {}).items(): print(f'  {who}:', say(q))
    print(f"\n{len(d['comments'])} comments, {sum(not c.get('done') for c in d['comments'])} of them open")
    for c in d['comments']:
        if a.open and c.get('done'): continue
        print(f"  {'[done] ' if c.get('done') else ''}{c['id']}  {c['t']:.2f} s, shot {c['shot']}" + (f", on {c['who']}" if c.get('who') else '') + (f", at {c['x']:.2f}/{c['y']:.2f} of the picture" if c.get('x') is not None else '') + f": {c['text']}" + (f"\n      answered: {c['reply']}" if c.get('reply') else ''))


def answer(a):
    desk = Desk(a.folder)
    for _ in range(5):  # the user may be saving at the same moment
        raw, d = read(desk); c = next((c for c in d['comments'] if c['id'] == a.comment), None)
        if not c: sys.exit(f"there is no comment {a.comment}; `desk.py notes` lists them")
        c.update(done=True, reply=a.text); code, _out = desk.write(json.dumps(d).encode(), mark(raw))
        if code == 200: return print(f"{a.comment} is answered")
    sys.exit('the desk was being written to all the time: try again')


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sub = p.add_subparsers(dest='do', required=True)
    def command(name, run):
        q = sub.add_parser(name); q.add_argument('folder', type=lambda s: pathlib.Path(s).resolve()); q.set_defaults(run=run); return q
    q = command('open', serve); q.add_argument('--port', type=int, default=4747); q.add_argument('--quiet', action='store_true')
    command('notes', notes).add_argument('--open', action='store_true')
    q = command('answer', answer); q.add_argument('comment'); q.add_argument('text')
    a = p.parse_args(); (a.folder / 'film.js').is_file() or sys.exit(f'{a.folder} has no film.js'); a.run(a)


if __name__ == '__main__': main()
