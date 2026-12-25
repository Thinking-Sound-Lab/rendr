#!/usr/bin/env python3
"""assemble.py - rendered scenes -> finished Short: moving crossfades, word captions, voice + quiet bed, -14 LUFS.

  assemble.py scenes.json frames_root words.json --voice voice.wav [--bed music.wav] [--fx fx.wav] --out final.mp4 [--no-captions]

frames_root/<scene id>/00000.png ... : global frame numbers, rendered over the "render" range that scenes.py printed.
--bed is the music (48 kHz); it is set 22 dB under the voice and not ducked, as measured. --fx is the effects track, written against a
voice at -20 dB RMS (a clip meant to sit 10 dB under the voice peaks at -30 dB RMS); it is moved to the real voice level.
A frame that is missing stops the run (it is never replaced by a repeated one). Needs numpy, opencv, pillow, soundfile, ffmpeg."""
import argparse, atexit, json, os, subprocess, sys, shutil, tempfile
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); FONT = os.path.join(HERE, '..', 'fonts', 'LibreFranklin-Black.ttf')


def ff():
    for p in (os.environ.get('FFMPEG'), '.venv/bin/ffmpeg', shutil.which('ffmpeg')):
        if p and os.path.exists(p): return p
    sys.exit('ffmpeg not found: set FFMPEG=/path/to/ffmpeg')


def cards(W):
    """One word per card; a very short word joins its neighbour. Measured: 1.27-1.36 words per card, ~.35 s, never over a comma or full stop."""
    out = []; i = 0; L = lambda w: len(w.strip('.,?!;:"“”\''))
    while i < len(W):
        g = [W[i]]
        if i + 1 < len(W):
            a, b = W[i], W[i + 1]
            if a['w'][-1] not in '.,?!;:"”' and b['start'] - a['end'] < .12 and len(a['w']) + len(b['w']) <= 8 and min(L(a['w']), L(b['w'])) <= 3 and b['end'] - a['start'] <= .60: g.append(b)
        out.append([' '.join(x['w'] for x in g), g[0]['start'], g[-1]['end']]); i += len(g)
    for a, b in zip(out, out[1:]): a[2] = b[1] if b[1] - a[2] < .45 else a[2] + .15          # hold to the next card, clear in a real pause
    out[-1][2] += .3; return out


class Caption:
    """White heavy grotesque, black edge, hard drop to the lower right, centred at 70.5 % of the height, no animation."""
    def __init__(s, w, h): s.w, s.h, s.k, s.c = w, h, h / 1920, {}

    def __call__(s, f, text):
        if text not in s.c:
            size = 75
            while True:
                fn = ImageFont.truetype(FONT, max(8, round(size * s.k))); wd = fn.getlength(text)
                if wd <= .62 * s.w or size < 40: break
                size -= 3
            im = Image.new('RGBA', (s.w, round(170 * s.k)), (0, 0, 0, 0)); d = ImageDraw.Draw(im); c = (s.w / 2, im.height * .62); st = max(1, round(6 * s.k)); o = 4 * s.k
            d.text((c[0] + o, c[1] + o), text, font=fn, anchor='ms', fill='black', stroke_width=st, stroke_fill='black'); d.text(c, text, font=fn, anchor='ms', fill='white', stroke_width=st, stroke_fill='black')
            a = np.asarray(im).astype(np.float32); s.c[text] = (a[..., 2::-1], a[..., 3:] / 255, round(.705 * s.h + 26 * s.k - c[1]))
        rgb, al, y = s.c[text]; z = f[y:y + len(rgb)]; f[y:y + len(rgb)] = (z * (1 - al) + rgb * al + .5).astype(np.uint8); return f


def loud(x, sr):
    """Gated RMS in dB: only the parts that carry sound count."""
    m = x.mean(1) if x.ndim > 1 else x; h = sr // 10; r = np.sqrt((m[:len(m) // h * h].reshape(-1, h) ** 2).mean(1) + 1e-12); d = 20 * np.log10(r); return 10 * np.log10((r[d > d.max() - 35] ** 2).mean())


def mix(voice, bed, dur, gap, tmp, fx=None):
    import soundfile as sf, librosa
    SR = 48000; N = round(dur * SR)
    def rd(p):
        x, r = sf.read(p, always_2d=True); x = x.T.astype(np.float32)
        x = librosa.resample(x, orig_sr=r, target_sr=SR) if r != SR else x; x = (np.repeat(x, 2, 0) if len(x) == 1 else x[:2]).T; o = np.zeros((N, 2), np.float32); o[:min(N, len(x))] = x[:N]; return o
    v = rd(voice); out = v
    if bed:
        b = rd(bed); g = loud(v, SR) - gap - loud(b, SR); b *= 10 ** (g / 20); n = int(.12 * SR); b[-n:] *= np.linspace(1, 0, n)[:, None]; out = v + b; print(f'bed moved {g:+.1f} dB to sit {gap} dB under the voice')
    if fx: out = out + rd(fx) * 10 ** ((loud(v, SR) + 20) / 20)
    p = os.path.join(tmp, 'mix.wav'); sf.write(p, out, SR, subtype='FLOAT'); return p


def main():
    a = argparse.ArgumentParser(); a.add_argument('scenes'); a.add_argument('frames'); a.add_argument('words'); a.add_argument('--voice', required=True); a.add_argument('--bed'); a.add_argument('--fx'); a.add_argument('--gap', type=float, default=22); a.add_argument('--lufs', type=float, default=-14); a.add_argument('--out', required=True); a.add_argument('--no-captions', action='store_true'); a.add_argument('--crf', default='16')
    a = a.parse_args(); P = json.load(open(a.scenes)); W = json.load(open(a.words)); W = W.get('words', W) if isinstance(W, dict) else W; W = [dict(w=(x.get('w') or x.get('word')).strip(), start=x['start'], end=x['end']) for x in W]
    fps, xf, S, n = P['fps'], P['crossfade'], P['scenes'], P['frames']; FF = ff(); C = cards(W); path = lambda s, f: os.path.join(a.frames, s['id'], f'{f:05d}.png')
    miss = [path(s, f) for s in S for f in range(s['render'][0], min(s['render'][1], n - 1) + 1) if not os.path.exists(path(s, f))]
    if miss: sys.exit(f'{len(miss)} frames missing, first {miss[0]}')
    h, w = cv2.imread(path(S[0], S[0]['render'][0])).shape[:2]; cap = Caption(w, h); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); wav = mix(a.voice, a.bed, n / fps, a.gap, tmp, a.fx)
    m = subprocess.run([FF, '-hide_banner', '-i', wav, '-af', f'loudnorm=I={a.lufs}:TP=-2:LRA=7:print_format=json', '-f', 'null', '-'], capture_output=True, text=True).stderr; j = json.loads(m[m.rindex('{'):m.rindex('}') + 1])
    af = f"loudnorm=I={a.lufs}:TP=-2:LRA=7:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true,aresample=48000"
    E = subprocess.Popen([FF, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-', '-i', wav, '-af', af, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', a.crf, '-preset', 'medium', '-c:a', 'aac', '-b:a', '256k', '-t', f'{n / fps:.4f}', '-movflags', '+faststart', a.out], stdin=subprocess.PIPE)
    k = c = 0
    for f in range(n):
        while k + 1 < len(S) and f >= S[k + 1]['f0'] + xf // 2: k += 1
        im = cv2.imread(path(S[k], f))
        if k + 1 < len(S) and f >= S[k + 1]['f0'] - xf // 2:                       # both scenes keep moving through the fade
            al = (f - (S[k + 1]['f0'] - xf // 2) + 1) / (xf + 1); im = cv2.addWeighted(im, 1 - al, cv2.imread(path(S[k + 1], f)), al, 0)
        if not a.no_captions:
            t = f / fps + .001
            while c < len(C) and t >= C[c][2]: c += 1
            if c < len(C) and C[c][1] <= t: im = cap(im, C[c][0])
        E.stdin.write(im.tobytes())
    E.stdin.close(); sys.exit(E.wait() or print(f'{a.out}: {n} frames, {n / fps:.2f}s, {len(C)} caption cards, {len(W) / len(C):.2f} words a card'))


if __name__ == '__main__': main()
