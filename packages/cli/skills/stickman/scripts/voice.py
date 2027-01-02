#!/usr/bin/env python3
"""voice.py - makes a recording ready for the film: no long pauses, an even level, and word times that sit on the sound.

  voice.py recording.mp3 words.json --out OUT [--pause .28] [--speed 1.06] [--hold "stops=.4,rules#2=.5"]

words.json holds the word times of this recording: [{"w","start","end"}, ...] or {"words": [...]}. align-voice.py makes it (references/own-computer.md).
Writes OUT/voice.wav (48 kHz) and OUT/words.json, on the clock of voice.wav; scenes.py comes next. The recording itself is not changed.
A pause longer than --pause is cut in its middle, breath and all, between two sentences as well: a pause where the camera travels sounds like a hole.
--hold leaves about so many seconds after a word, for a reveal, and only where the user wants a silence (rules#2 = the second "rules").
--speed makes the whole reading faster at the same pitch. Up to about 1.12 it still sounds natural. Needs numpy and ffmpeg."""
import argparse, json, os, re, subprocess, sys, wave
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_script import syl, spoken
from film import ff
from scenes import load_words, norm

SR = 48000
STEP = SR // 200          # the level is read every 5 ms
db = lambda x: 20 * np.log10(np.maximum(x, 1e-9))


def read(path, speed=1.0):
    chain = 'highpass=f=62' + (f',atempo={speed}' if speed != 1 else ''); r = subprocess.run([ff(), '-v', 'error', '-i', path, '-af', chain, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    return np.frombuffer(r.stdout, 'f4').astype(float) if not r.returncode else sys.exit(f'{path}: {r.stderr.decode()[-300:]}')


def levels(y):
    m = len(y) // STEP; q = np.sqrt((y[:m * STEP].reshape(m, STEP) ** 2).mean(1)); return db(np.convolve(q, np.ones(3) / 3, 'same'))


def on_sound(W, y):
    """Word times drift by a tenth of a second. Beside a pause, a word starts and stops where its sound does."""
    e = levels(y); quiet = np.percentile(e, 95) - 30; W = [dict(w) for w in W]; at = lambda t: int(np.clip(t * SR / STEP, 0, len(e) - 1))

    def edge(a, b, last):          # where the sound begins, or ends, between two seconds
        a, b = at(a), at(b); loud = np.flatnonzero(e[a:b + 1] > quiet); return None if not len(loud) else (a + (loud[-1] + 1 if last else loud[0])) * STEP / SR
    first = edge(0 if W[0]['start'] < .16 else W[0]['start'] - .16, min(W[0]['start'] + .14, W[0]['end']), False); end = edge(max(W[-1]['start'], W[-1]['end'] - .14), W[-1]['end'] + .2, True)
    W[0]['start'], W[-1]['end'] = W[0]['start'] if first is None else first, end or W[-1]['end']
    for p, q in zip(W, W[1:]):
        if q['start'] - p['end'] <= .08: continue
        a, b = at(p['end'] - .05), at(q['start'] + .05); middle = (a + int(e[a:b + 1].argmin())) * STEP / SR          # the quietest moment is between the two words
        end = edge(max(p['start'], p['end'] - .14), min(p['end'] + .2, middle), True); start = edge(max(q['start'] - .16, middle), min(q['start'] + .14, q['end']), False)
        p['end'], q['start'] = end or p['end'], start or q['start']
    for p, q in zip(W, W[1:]): q['start'] = max(q['start'], p['start'] + .04); p['end'] = min(max(p['end'], p['start'] + .04), q['start'])
    return W


def holds(text, W):
    out = {}
    for part in (q for q in text.split(',') if q.strip()):
        name, _, s = part.partition('='); name, _, nth = name.strip().partition('#'); hits = [i for i, w in enumerate(W) if norm(w['w']) == norm(name)]; nth = int(nth or 1)
        if len(hits) < nth: sys.exit(f'--hold: "{part.strip()}" is not in the recording')
        out[hits[nth - 1]] = float(s)
    return out


def tighten(W, y, pause=.28, hold={}):
    """Cuts the middle out of every pause that is too long. Gives the sound back, and the words on its clock."""
    n = len(y); lead, tail = .05, .3; parts = []; a = W[0]['start'] - lead; clock = -a; out = []; cut = 0
    for i, w in enumerate(W):
        out.append(dict(w=w['w'], start=w['start'] + clock, end=w['end'] + clock)); last = i + 1 == len(W); gap = 0 if last else W[i + 1]['start'] - w['end']; keep = hold.get(i, pause)
        if last: parts.append((a, w['end'] + tail))
        elif gap > keep: parts.append((a, w['end'] + keep * .6)); a = W[i + 1]['start'] - keep * .4; clock -= gap - keep; cut += 1
        elif i in hold: parts.append((a, w['end'] + gap / 2)); parts.append((None, keep - gap)); a = w['end'] + gap / 2; clock += keep - gap
    fade = int(.006 * SR); up = np.sin(np.linspace(0, np.pi / 2, 2 * fade)) ** 2; total = int(round((W[-1]['end'] + tail + clock) * SR)) + 1; film = np.zeros(total); at = 0.
    for a, b in parts:
        if a is None: at += b; continue
        i0, i1 = int(round(a * SR)) - fade, int(round(b * SR)) + fade; k = np.arange(i0, i1); x = np.where((k >= 0) & (k < n), y[np.clip(k, 0, n - 1)], 0.); x[:2 * fade] *= up; x[-2 * fade:] *= up[::-1]
        o = int(round(at * SR)) - fade; s = max(0, -o); e = min(len(x), total - o); film[o + s:o + e] += x[s:e]; at += b - a
    return film, out, cut


def even(y, W):
    """Each sentence goes most of the way to the usual level: shouting stays loud, whispering stays soft, nothing gets lost under the tune."""
    ends = [i for i, w in enumerate(W) if i + 1 == len(W) or w['w'].rstrip('"”’\'')[-1:] in '.?!' or W[i + 1]['start'] - w['end'] > .2]; k, level = 0, []
    for i in ends:
        x = y[int(W[k]['start'] * SR):int(W[i]['end'] * SR) + 1]; x = x[np.abs(x) > .08 * np.abs(x).max()] if len(x) and np.abs(x).max() > 0 else np.array([1e-3]); level.append((k, i, float(db(np.sqrt(np.mean(x ** 2)))))); k = i + 1
    usual = np.median([q[2] for q in level]); t, g = [], []
    for a, b, v in level: q = float(np.clip((usual - v) * .7, -5, 8)); t += [W[a]['start'] - .02, W[b]['end'] + .02]; g += [q, q]
    y = y * 10 ** (np.interp(np.arange(len(y)) / SR, np.maximum.accumulate(t), g) / 20); return y * .7 / max(1e-9, np.abs(y).max())


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('recording'); p.add_argument('words'); p.add_argument('--out', required=True); p.add_argument('--pause', type=float, default=.28); p.add_argument('--speed', type=float, default=1.); p.add_argument('--hold', default=''); a = p.parse_args()
    if not .9 <= a.speed <= 1.25: sys.exit('--speed: between .9 and 1.25. For more than that, ask for a faster reading')
    for given, made in ((a.recording, 'voice.wav'), (a.words, 'words.json')):          # never over what the user gave: a recording can't be made again
        if os.path.realpath(given) == os.path.realpath(f'{a.out}/{made}') or os.path.exists(f'{a.out}/{made}') and os.path.exists(given) and os.path.samefile(given, f'{a.out}/{made}'): sys.exit(f'{given} would be written over: choose another folder for --out')
    y = read(a.recording, a.speed); W = [dict(w, start=w['start'] / a.speed, end=w['end'] / a.speed) for w in load_words(a.words)]
    if not W or W[-1]['start'] > len(y) / SR: sys.exit(f'{a.words} does not belong to {a.recording}: its words run past the end')
    W = on_sound(W, y); was = max([q['start'] - p['end'] for p, q in zip(W, W[1:])] or [0]); y, W, cut = tighten(W, y, a.pause, holds(a.hold, W)); y = even(y, W); os.makedirs(a.out, exist_ok=True)
    o = wave.open(f'{a.out}/voice.wav', 'wb'); o.setnchannels(1); o.setsampwidth(2); o.setframerate(SR); o.writeframes((y * 32767).astype(np.int16).tobytes()); o.close()
    json.dump([dict(w=w['w'], start=round(w['start'], 3), end=round(w['end'], 3)) for w in W], open(f'{a.out}/words.json', 'w', encoding='utf-8'), indent=0)
    T = W[-1]['end']; rate = sum(syl(q) for q in spoken(' '.join(w['w'] for w in W)).split()) / T; gap = max([q['start'] - p['end'] for p, q in zip(W, W[1:])] or [0])
    print(f'{a.out}/voice.wav  {T:.1f} s, {cut} pauses shortened, the longest is {gap:.2f} s (was {was:.2f} s), {rate:.2f} syllables a second (the format: 4.8-5.15)')
    want = a.speed * 4.7 / rate
    if rate < 4.4: print(f'slow for this format: ' + (f'--speed {want:.2f} brings it to the pace' if want <= 1.12 else 'try --speed 1.12, or ask for a faster reading'))


if __name__ == '__main__': main()
