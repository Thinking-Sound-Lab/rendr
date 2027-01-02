#!/usr/bin/env python3
"""sound.py - the film's sound: voice, one tune from the first frame to the last, air, effects, and all of it put on the pictures at -14 LUFS.

  sound.py mix sound.json --film build/film-silent.mp4 --out film.mp4     (without --film: only the sound, as a .wav)
  sound.py list                                                           the effects, airs and moods of the tune it can make

sound.json, times in seconds of the film, files relative to it:
  { "voice": "voice.wav", "seconds": 62.4,                                "seconds" only where there is no --film
    "tune": "bed_score_raw1.wav"                                          a finished track, from rendr_audio.py or the user
         or { "key": "D minor", "bpm": 124, "seed": 3, "plan": [[0, "full"], [9.8, "strut"], [20.3, "night"], [44.5, "proud", 1.5]] },
    "air": [["sea", 0, 12], ["fire", 12, 20]],
    "effects": [["thud", 0.81], ["coins", 1.6, {"for": 1.2, "db": -4}], ["sounds/saw.wav", 3.2]] }

The tune never stops: under a joke it gets thin. Its plan says which mood starts when (and dB more or less). Another seed is another melody.
While a word is said no effect comes closer to it than 8.5 dB. Needs numpy and ffmpeg. Everything is made here: nothing is downloaded."""
import argparse, json, os, re, subprocess, sys, wave
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from film import ff

SR = 48000
rng = np.random.default_rng(125)
rms = lambda x: float(np.sqrt(np.mean(np.square(x)) + 1e-18))
db = lambda x: 20 * np.log10(max(x, 1e-9))
tt = lambda d: np.arange(int(SR * d)) / SR
norm = lambda x: x / max(1e-9, np.max(np.abs(x)))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR); X = np.fft.rfft(x); X *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(X, len(x))


def put(track, t, x, g=1.0):
    """Whatever rings on past the last frame rings on in the first: a Short runs in a circle."""
    n = len(track); i = int(round(t * SR)) % n; k = 0
    while k < len(x): m = min(len(x) - k, n - i); track[i:i + m] += x[k:k + m] * g; k += m; i = 0


# ------------------------------------------------------------------------------------------------ effects: (sound, how loud, seconds before the hit)
hiss = lambda d, lo, hi, decay: band(rng.normal(size=len(tt(d))), lo, hi) * np.exp(-tt(d) * decay)
gate = lambda d, p=.5: np.sin(np.pi * np.clip(tt(d) / d, 0, 1)) ** p


def mouth(f0, forms, d, rough=.0, rate=26):
    """Something alive: a buzzing voice through a throat. f0(u): its pitch over its length; forms: [(Hz, how strong), ...]."""
    t = tt(d); ph = 2 * np.pi * np.cumsum(f0(t / d) * np.ones(len(t))) / SR; s = sum(np.sin(k * ph) / k for k in range(1, 30))
    return norm(sum(a * band(s, c * .82, c * 1.2) for c, a in forms) * gate(d) * (1 - rough * (.5 + .5 * np.sin(2 * np.pi * rate * t))))


def coin(p=1.0, d=.16): t = tt(d); f = p * rng.uniform(2700, 3500); return sum(a * np.sin(2 * np.pi * f * k * t + rng.uniform(0, 6)) * np.exp(-t * c) for k, a, c in ((1, 1, 26), (1.51, .7, 34), (2.32, .5, 48), (2.9, .3, 66))) * np.minimum(1, t / .0006)
def wood(f=210, d=.14): t = tt(d); return norm(np.sin(2 * np.pi * f * t) * np.exp(-t * 38) + .6 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 60) + .5 * band(rng.normal(size=len(t)), 300, 2600) * np.exp(-t * 90))
def thud(f=60, d=.4): t = tt(d); return norm(np.sin(2 * np.pi * (f + 1.6 * f * np.exp(-t * 28)) * t) * np.exp(-t * 11))
def ring(f=1800, d=.5, c=7): t = tt(d); return norm(sum(a * np.sin(2 * np.pi * f * k * t + rng.uniform(0, 6)) * np.exp(-t * c * q) for k, a, q in ((1, 1, 1), (1.48, .8, 1.3), (2.09, .7, 1.7), (2.97, .5, 2.4), (4.2, .35, 3.4))) * np.minimum(1, t / .0008))
def plop(f=220, d=.09): t = tt(d); return np.sin(2 * np.pi * (f + f * 3.2 * (t / d) ** 2) * t) * np.exp(-t * 34) * np.minimum(1, t / .003)


def many(d, n, make, tail=.6):
    """A handful of small sounds scattered over d seconds."""
    y = np.zeros(int((d + tail) * SR))
    for t0 in np.sort(rng.uniform(0, d, n)): x = make(); i = int(t0 * SR); x = x[:len(y) - i]; y[i:i + len(x)] += x * rng.uniform(.4, 1)
    return norm(y)


def add(*parts):
    """Sounds on top of each other: (sound, how loud, second)."""
    y = np.zeros(max(int(t * SR) + len(x) for x, g, t in parts))
    for x, g, t in parts: i = int(t * SR); y[i:i + len(x)] += x * g
    return norm(y)


def gust(d, lo, hi, peak=.5): u = tt(d) / d; return norm(band(rng.normal(size=len(u)), lo, hi) * np.where(u < peak, (u / peak) ** 2, ((1 - u) / (1 - peak)) ** 1.6))
def slide(f0, f1, d, wob=0): t = tt(d); u = t / d; return np.sin(2 * np.pi * np.cumsum(f0 * (f1 / f0) ** u * (1 + wob * np.sin(2 * np.pi * 7 * t))) / SR) * gate(d)
def creak(d, f=95): t = tt(d); u = t / d; p = np.cumsum(f * (1 + .35 * u + .05 * np.sin(2 * np.pi * 13 * t))) / SR; return norm(band((2 * (p % 1) - 1) * (.6 + .2 * rng.normal(size=len(t))), 260, 3200) * gate(d))
def ha(f=230, d=.11): return add((mouth(lambda u: f * (1.1 - .24 * u), ((760, 1), (1220, .85), (2700, .3)), d, .12, 40), 1, 0), (norm(hiss(d, 700, 2600, 14)), .13, 0))
def laugh(d, people=1):
    parts = []
    for _ in range(people):
        f, t0, step = rng.uniform(150, 330), rng.uniform(0, .25) if people > 1 else 0, rng.uniform(.13, .17)
        while t0 < d: parts.append((ha(f * rng.uniform(.95, 1.05) * (1 - .15 * t0 / d), .11), rng.uniform(.6, 1), t0)); t0 += step * rng.uniform(.92, 1.08)
    return add(*parts)


EFFECTS = {  # name: seconds it lasts by default, then what it is, how loud, and how much of it comes before the moment it is written at
    'coin': (.16, lambda d: coin(1, d), .05, 0), 'coins': (1., lambda d: many(d, int(60 * d) + 4, lambda: coin(rng.uniform(.8, 1.35), rng.uniform(.07, .17))), .13, 0),
    'knock': (.14, lambda d: wood(210, d), .13, 0), 'thud': (.4, lambda d: thud(60, d), .24, 0), 'boom': (.9, lambda d: add((thud(44, d), 1, 0), (norm(hiss(d, 60, 900, 6)), .5, 0)), .34, 0),
    'step': (.2, lambda d: add((thud(74, d), 1, 0), (norm(hiss(.06, 260, 1900, 46)), .4, 0)), .1, 0), 'steps': (1.2, lambda d: add(*[(add((thud(74, .2), 1, 0), (norm(hiss(.06, 260, 1900, 46)), .4, 0)), rng.uniform(.75, 1), i * .333) for i in range(max(1, int(d / .333)))]), .09, 0),
    'pop': (.09, lambda d: norm(plop(260, d)), .12, 0), 'plop': (.09, lambda d: norm(plop(150, d)), .12, 0),
    'splash': (.6, lambda d: add((norm(hiss(d, 500, 5200, 7)), 1, 0), (norm(hiss(.3, 120, 700, 12)), .7, 0), *[(norm(plop(rng.uniform(240, 520))), .35, t) for t in rng.uniform(.1, d, 8)]), .2, 0),
    'splat': (.6, lambda d: add((thud(62, .42), 1, 0), (norm(hiss(.34, 180, 1500, 13)), .8, 0), (norm(hiss(.2, 1500, 5200, 26)), .25, .01), *[(norm(plop(rng.uniform(140, 320))), .25, t) for t in rng.uniform(.08, .5, 7)]), .26, 0),
    'whoosh': (.4, lambda d: gust(d, 170, 1500), .08, .5), 'swish': (.24, lambda d: gust(d, 900, 5200, .6), .06, .6), 'cloth': (.5, lambda d: norm(band(rng.normal(size=len(tt(d))), 240, 2600) * np.abs(np.sin(np.pi * 9 * tt(d))) ** 3 * gate(d)), .07, 0),
    'clang': (.6, lambda d: ring(1180, d, 6), .11, 0), 'sword': (.6, lambda d: add((norm(band(rng.normal(size=int(.16 * SR)), 2600, 9000) * (tt(.16) / .16) ** 1.4), .6, 0), (ring(2650, d - .1, 7), 1, .1)), .1, .17), 'clatter': (.5, lambda d: many(d, 14, lambda: ring(rng.choice([1180, 1420, 1760, 2100, 2480]) * rng.uniform(.95, 1.05), .3, 11)), .13, 0),
    'hammer': (.3, lambda d: add((ring(1500, d, 14), 1, 0), (wood(170), .8, 0)), .13, 0), 'glass': (.7, lambda d: add((norm(hiss(.12, 2500, 9000, 30)), .8, 0), (many(d - .1, 22, lambda: ring(rng.uniform(2600, 5200), .16, 22), .3), 1, .02)), .12, 0), 'bell': (1.4, lambda d: ring(880, d, 2.2), .09, 0),
    'creak': (.7, lambda d: creak(d), .05, 0), 'door': (.6, lambda d: add((creak(.4), .35, 0), (thud(82, .3), 1, .34), (wood(150), .6, .34)), .18, .57), 'paper': (.4, lambda d: norm(band(rng.normal(size=len(tt(d))), 900, 7000) * (np.abs(np.sin(2 * np.pi * 17 * tt(d))) ** 4 + .25) * gate(d)), .045, 0),
    'crack': (.5, lambda d: add((wood(420, .1), 1, 0), (norm(hiss(.08, 800, 6000, 40)), .9, 0), (creak(d - .1, 60), .4, .05)), .16, 0), 'click': (.04, lambda d: norm(hiss(d, 1400, 7000, 160)), .07, 0),
    'honk': (.17, lambda d: mouth(lambda u: 430 + 130 * np.sin(np.pi * np.minimum(1, u * 1.5)) - 80 * u, ((900, 1), (1650, .95), (2900, .4)), d, .3, 62), .12, 0), 'oink': (.3, lambda d: add((mouth(lambda u: 118 - 26 * u, ((420, 1), (1050, .7), (2300, .25)), .11, .85, 34), 1, 0), (mouth(lambda u: 112 - 22 * u, ((420, 1), (1050, .7), (2300, .25)), .15, .85, 34), 1, .135)), .12, 0),
    'moo': (1.1, lambda d: mouth(lambda u: 112 + 34 * np.sin(np.pi * np.minimum(1, u * 1.5)) - 26 * u, ((330, 1), (720, .55), (2100, .12)), d, .12, 24), .13, 0), 'gull': (.7, lambda d: add(*[(mouth(lambda u: 1250 - 420 * u, ((1500, 1), (2900, .6)), .17, .3, 48), 1 - .22 * i, i * .21) for i in range(3)]), .045, 0),
    'cock': (.8, lambda d: add(*[(mouth(lambda u, f=f: f * (1 + .12 * np.sin(np.pi * u)), ((1400, 1), (2600, .6)), .1 if f < 900 else .4, .2, 45), 1, t) for t, f in ((0, 620), (.11, 760), (.22, 980))]), .05, 0), 'horse': (.9, lambda d: add(*[(wood(260 if i % 2 else 320, .08), .7 + .3 * (i % 2), t) for i, t in enumerate(np.concatenate([np.array([0, .09, .22]) + k * .36 for k in range(max(1, int(d / .36)))]))]), .1, 0),
    'ha': (.11, lambda d: ha(230, d), .1, 0), 'laugh': (.8, lambda d: laugh(d), .1, 0), 'crowd laugh': (1.6, lambda d: laugh(d, 9), .14, 0), 'gasp': (.35, lambda d: add((norm(hiss(d, 900, 4200, 5)[::-1] * gate(d)), 1, 0), (mouth(lambda u: 300 + 160 * u, ((700, 1), (1500, .5)), d, 0), .25, 0)), .06, 0),
    'crowd gasp': (.5, lambda d: add(*[(norm(hiss(.35, rng.uniform(700, 1100), rng.uniform(3200, 4800), 5)[::-1] * gate(.35)), rng.uniform(.5, 1), t) for t in rng.uniform(0, .14, 8)]), .09, 0), 'cheer': (1.6, lambda d: add((norm(band(rng.normal(size=len(tt(d))), 500, 2600) * gate(d)), .6, 0), *[(mouth(lambda u, f=f: f * (1 + .25 * np.sin(np.pi * u)), ((700, 1), (1250, .8), (2600, .3)), rng.uniform(.5, .9), .1, 30), .25, t) for f, t in zip(rng.uniform(180, 420, 10), rng.uniform(0, max(.1, d - .8), 10))]), .13, 0),
    'hum': (.3, lambda d: mouth(lambda u: 150 - 30 * u, ((420, 1), (950, .5), (2300, .15)), d, .15, 32), .08, 0), 'up': (.35, lambda d: slide(300, 900, d), .045, 0), 'down': (.6, lambda d: slide(700, 180, d, .02), .05, 0), 'idea': (.6, lambda d: add((ring(1760, d, 7), .8, 0), (ring(2640, d - .08, 7), 1, .08)), .06, 0),
    'drum': (.24, lambda d: norm(np.sin(2 * np.pi * (80 + 70 * np.exp(-tt(d) * 40)) * tt(d)) * np.exp(-tt(d) * 16)), .2, 0), 'horn': (.8, lambda d: norm(brass(57, d) + .7 * brass(64, d)), .1, 0), 'thunder': (2.2, lambda d: norm(band(rng.normal(size=len(tt(d))), 30, 320) * np.exp(-tt(d) * 1.6) * (1 + .6 * np.sin(2 * np.pi * 5.3 * tt(d)))), .22, 0),
}


# ------------------------------------------------------------------------------------------------ air: under everything, so that it is never nothing
def roar(n, lo, hi): x = band(rng.normal(size=n), lo, hi); return x / rms(x)


def birds(track, a, b, every=.74, lo=2900, hi=4200, g=.0065):
    for t0 in np.arange(a, b, every):
        f, q = rng.uniform(lo, hi), t0 + rng.uniform(0, .4)
        for k in range(rng.integers(2, 5)): t = tt(.07); put(track, q + .09 * k, np.sin(2 * np.pi * (f * (1 + .1 * np.sin(np.pi * t / .07)) - 260 * k) * t) * np.sin(np.pi * t / .07), g)


def grains(track, a, b, rate, make, lo, hi):
    for t0 in np.arange(a, b, 1 / rate): put(track, t0 + rng.uniform(0, 1 / rate), make(), rng.uniform(lo, hi))


def crickets(track, a, b):
    for t0 in np.arange(a, b, .31): t = tt(.13); put(track, t0, np.sin(2 * np.pi * 4300 * t) * (np.sin(2 * np.pi * 34 * t) > 0) * np.sin(np.pi * t / .13), .006)


def murmur(n):
    """People talking, too far away for words."""
    y = np.zeros(n)
    for _ in range(int(n / SR * 7)): f = rng.uniform(95, 230); put(y, rng.uniform(0, n / SR), mouth(lambda u: f * (1 + .2 * np.sin(np.pi * u)), ((520, 1), (1100, .6), (2300, .2)), rng.uniform(.14, .34), .1, 30), rng.uniform(.4, 1))
    return y / rms(y)


AIR = {  # name: (a sound that fills the whole film, how loud) or single sounds from a to b
    'wind': lambda n: (roar(n, 160, 620), .007), 'sea': lambda n: (roar(n, 90, 900) * (.55 + .45 * np.sin(2 * np.pi * np.round(n / SR / 4.6) * np.arange(n) / n) ** 3), .009), 'rain': lambda n: (roar(n, 900, 7000), .008), 'cave': lambda n: (roar(n, 70, 300), .008),
    'room': lambda n: (roar(n, 60, 260), .005), 'crowd': lambda n: (murmur(n), .008), 'machine': lambda n: (roar(n, 50, 210) * (1 + .5 * np.sin(2 * np.pi * np.round(n / SR * 6) * np.arange(n) / n)), .009), 'town': lambda n: (murmur(n), .0045),
}
GRAINS = {'fire': lambda y, a, b: grains(y, a, b, 14, lambda: norm(hiss(.02, 900, 5000, 230)), .004, .016), 'crickets': crickets, 'birds': birds, 'gulls': lambda y, a, b: grains(y, a, b, .5, lambda: EFFECTS['gull'][1](.7), .008, .016), 'drips': lambda y, a, b: grains(y, a, b, 1.1, lambda: norm(plop(700, .06)), .008, .016)}


# ------------------------------------------------------------------------------------------------ the tune
def pluck(m, d=.6, bright=.5):
    p = SR / hz(m); n = int(p); y = np.zeros(int(SR * d * 1.1)); y[:n] = band(rng.uniform(-1, 1, n), 60, 2500 + 5000 * bright)
    for i in range(n, len(y), n - 1): e = min(len(y), i + n - 1); y[i:e] = .498 * (y[i - n:e - n] + y[i - n + 1:e - n + 1])
    y *= np.exp(-np.arange(len(y)) / SR * 2.4); k = np.arange(int(len(y) / 1.06)) * (int(p) - .5) / p  # in tune, and never cut off
    return np.interp(k, np.arange(len(y)), y) * np.minimum(1, (len(k) - np.arange(len(k))) / 900)


def brass(m, d): t = tt(d); return sum(np.sin(2 * np.pi * hz(m) * k * t) / k ** (1.1 + 2 * np.exp(-t * 25)) for k in range(1, 9)) * np.minimum(1, t / .025) * np.minimum(1, (d - t) / .06)
def tuba(m, d=.3): t = tt(d); return sum(np.sin(2 * np.pi * hz(m) * k * t) / k ** 1.5 for k in range(1, 7)) * np.minimum(1, t / .012) * np.exp(-t * 4) * np.minimum(1, (d - t) / .06)
def drum(f): t = tt(.24); return np.sin(2 * np.pi * (f + 70 * np.exp(-t * 40)) * t) * np.exp(-t * 16)
def strings(m, d): t = tt(d); f = hz(m); return sum(np.sin(2 * np.pi * f * k * c * t + rng.uniform(0, 6) + .03 * k * np.sin(2 * np.pi * 4.6 * t)) / k ** 1.5 for k in range(1, 9) if f * k < 5000 for c in (1, 1.0025, .9977)) * np.minimum(1, t / .28) * np.minimum(1, (d - t) / .4)
def chime(m, d=.9): t = tt(d); f = hz(m); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 5) + .35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 8) + .16 * np.sin(2 * np.pi * 4.01 * f * t) * np.exp(-t * 18)) * np.minimum(1, t / .003) * np.minimum(1, (d - t) / .1)


LAYERS = ('pad', 'bass', 'chop', 'kick', 'tap', 'lead', 'horn', 'tense', 'bell', 'march')
MOODS = {  # how far under the voice, in dB, and how much of each layer
    'full': (-16, .5, .9, .5, .9, .4, 1., 0, 0, 0, 0), 'busy': (-16, .5, 1., .4, 1., .5, .55, .9, 0, 0, 0), 'strut': (-16.5, .35, 1.1, 1., .7, .3, .6, 0, 0, 0, 0), 'warm': (-16.5, .6, .7, .7, .45, .45, .8, .25, 0, .2, 0),
    'thin': (-18, .7, .6, .3, .35, .25, .25, 0, 0, .1, 0), 'gentle': (-17.5, .7, .5, .2, .2, .25, 0, 0, 0, 1., 0), 'night': (-17, .7, .6, .1, .3, .4, 0, 0, .1, .8, 0), 'march': (-16, .5, .8, 0, 1.1, .5, 0, 0, .5, 0, .9), 'danger': (-16.5, .7, .9, .1, .8, .2, 0, 0, .9, 0, .3), 'proud': (-14.5, .5, 1., 1., 1., .8, 1., .8, 0, 0, 0)}
STILL = ('march', 'danger')  # these stay on the home chord


def melody(chords, scale, r, end=False):
    """Eight beats in one breath: chord notes on the beats, steps of the scale between them, one long high note in the middle."""
    beats = [[0, .5, 1, 1.5, 2, 2.5, 3], [0, 1, 1.5, 2, 3], [0, .75, 1, 2, 2.5, 3, 3.5], [0, .5, 1, 2, 2.5, 3]][r.integers(4)]; second = [[4, 4.5, 5, 5.5, 6, 6.5, 7], [4, 5, 5.5, 6, 7], [4, 4.5, 5, 6, 6.5, 7, 7.5]][r.integers(3)]; m = int(r.choice([72, 74, 76])); out = []; way = 1
    for b in beats + second:
        tones = [q for q in range(69, 84) if q % 12 in chords[int(b) // 2]]
        if b == 4: m = max(q for q in tones if m < q <= min(82, m + 9)) if any(m < q <= min(82, m + 9) for q in tones) else max(q for q in tones if q <= m)
        elif b % 1 == 0: m = min(tones, key=lambda q: abs(q - (m + way * 2)) + r.uniform(0, 1.5))
        else: near = [q for q in range(68, 84) if q % 12 in scale and q != m]; m = min(near, key=lambda q: abs(q - (m + way * 1.5)))
        if m > 79: way = -1
        elif m < 72 or r.random() < .3: way = -way if m >= 72 else 1
        out.append((b, m))
    if end: out = [q for q in out if q[0] < 7]
    return out


def tune(J, n):
    key = re.fullmatch(r'([A-G])([#b]?)\s*(minor|major)?', J.get('key', 'D minor').strip()) or sys.exit('tune: key is like "D minor" or "F major"'); minor = key[3] != 'major'; home = ('C D EF G A B'.index(key[1]) + {'#': 1, 'b': -1, '': 0}[key[2]]) % 12
    r = np.random.default_rng(J.get('seed', 1)); dur = n / SR; steps = (0, 2, 3, 5, 7, 8, 10) if minor else (0, 2, 4, 5, 7, 9, 11); scale = {(home + s) % 12 for s in steps}
    bars = max(2, round(dur * J.get('bpm', 124) / 60 / 4)); BEATS = bars * 4; B = dur / BEATS  # whole bars, so that the end runs into the beginning
    plan = J.get('plan') or [[0, 'full']]
    for p in plan: p[1] in MOODS or sys.exit(f'tune: there is no mood "{p[1]}"; there are {", ".join(MOODS)}')
    if plan[0][0] > 0: plan = [[0, plan[0][1]]] + plan
    at = lambda t: next(p for p in reversed(plan) if p[0] <= t + .1)

    def chord(deg, sharp=False):
        tri = [steps[(deg + k) % 7] + 12 * ((deg + k) // 7) for k in (0, 2, 4)]; tri[1] += sharp; pcs = [(home + q) % 12 for q in tri]; lo = next(q for q in range(41, 53) if q % 12 == pcs[0]); fifth = next(q for q in range(48, 60) if q % 12 == pcs[2]); up = sorted(next(q for q in range(59, 71) if q % 12 == p) for p in pcs); return lo, fifth, up, pcs
    walks = [((0, 6, 0, 2), (6, 2, 6, 4)), ((0, 3, 6, 2), (5, 2, 3, 4)), ((0, 5, 2, 6), (3, 0, 3, 4))] if minor else [((0, 4, 5, 3), (3, 0, 1, 4)), ((0, 3, 0, 4), (5, 3, 1, 4)), ((0, 2, 3, 4), (3, 0, 5, 4))]
    first, second = ([chord(q) for q in w] for w in walks[r.integers(len(walks))]); last = [first[0], first[1], chord(4), chord(4, minor)]; home_chord = chord(0)
    phrases = max(1, BEATS // 8); shape = lambda p: last if p >= phrases - 1 else second if p % 4 == 2 else first; ONE, TWO, END = (melody([c[3] for c in w], scale, r, e) for w, e in ((first, 0), (second, 0), (last, 1)))
    here = lambda b: home_chord if at(b * B)[1] in STILL else shape(b // 8)[b % 8 // 2]
    L = {k: np.zeros(n) for k in LAYERS}
    for b in range(BEATS):
        t0 = b * B; lo, fifth, up, _ = here(b); low = lo if b % 2 == 0 else fifth
        put(L['bass'], t0, tuba(low), .26); put(L['bass'], t0, pluck(low, .6, .15), .3)
        for m in up: put(L['chop'], t0 + B / 2, pluck(m, .3, .5), .16)
        put(L['kick'], t0, drum((72, 94)[b % 2]), (.34, .22)[b % 2]); b % 4 == 3 and put(L['kick'], t0 + B / 2, drum(104), .12)
        put(L['tap'], t0 + B / 2, norm(hiss(.07, 1400, 6000, 55)), .05); put(L['tap'], t0, norm(hiss(.05, 1800, 6500, 80)), .02)
        a = [up[0], up[1], up[2], up[0] + 12]; put(L['bell'], t0, chime(a[b % 4] + 12), .13); put(L['bell'], t0 + B / 2, chime(a[(b + 2) % 4] + 12, .7), .08)
        if b % 2 == 0:
            for m in (lo, fifth, *up): put(L['pad'], t0 - .16, strings(m, 2 * B + .5), .02 if m > 55 else .03)
            for m in (0, 7, 12, 13, 18): put(L['tense'], t0 - .16, strings(home_chord[0] - 12 + m + (12 if home_chord[0] < 46 else 0), 2 * B + .5), .05)
    for i in range(bars):
        for q, s, d in ((0, 0, .34), (.75, 0, .14), (1, 1, .42), (2, 0, .34), (2.75, 0, .14), (3, 6 if i % 2 else 3, .44)): m = home_chord[0] + s; put(L['march'], (i * 4 + q) * B, brass(m, d), .09); put(L['march'], (i * 4 + q) * B, brass(m - 12, d), .08)
    for p in range(phrases):
        for q, m in (END if p == phrases - 1 else TWO if p % 4 == 2 else ONE): put(L['lead'], (p * 8 + q) * B, pluck(m, .5, .85), .52); put(L['lead'], (p * 8 + q) * B + .013, pluck(m - 12, .45, .4), .26)
        for k, c in enumerate(shape(p)): put(L['horn'], (p * 8 + 2 * k) * B, brass(c[2][k % 3], 1.6 * B), .08); put(L['horn'], (p * 8 + 2 * k) * B, brass(c[2][k % 3] - 12, 1.6 * B), .05)

    def curve(f, slide):
        y = np.zeros(n)
        for i, p in enumerate(plan): y[int(p[0] * SR):int((plan[i + 1][0] if i + 1 < len(plan) else dur) * SR)] = f(p)
        return smooth(y, slide)
    bed = sum(L[k] * curve(lambda p, i=i: MOODS[p[1]][i + 1], .3) for i, k in enumerate(LAYERS))
    return level(bed, curve(lambda p: MOODS[p[1]][0] + (p[2] if len(p) > 2 else 0), .8))


def level(bed, want):
    """As loud as the plan says whichever layers play: measured over a second and a half, so nothing pumps."""
    k = min(int(1.5 * SR), len(bed) // 2); short = envelope(bed, k / SR); return bed * .1 * 10 ** (want / 20) / np.maximum(short, 1e-3 * max(1e-6, short.max()))


# ------------------------------------------------------------------------------------------------ together
def read(path, channels=1):
    r = subprocess.run([ff(), '-v', 'error', '-i', path, '-ac', str(channels), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode: sys.exit(f'{path}: {r.stderr.decode()[-300:]}')
    return np.frombuffer(r.stdout, 'f4').astype(float)


def seconds_of(film):
    t = re.search(r'Duration: (\d+):(\d+):([\d.]+)', subprocess.run([ff(), '-hide_banner', '-i', film], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr); return int(t[1]) * 3600 + int(t[2]) * 60 + float(t[3]) if t else sys.exit(f'{film} is not a film')


def smooth(x, d):
    """A moving average with soft edges. The film runs in a circle, so its end is averaged with its beginning."""
    k = int(d * SR); w = np.zeros(len(x)); h = np.hanning(k); w[:k] = h / h.sum(); return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(np.roll(w, -(k // 2))), len(x))


def average(x, k): c = np.cumsum(np.r_[0., x[-k:], x, x[:k]]); n = len(x); a = k - k // 2; return (c[a + k:a + k + n] - c[a:a + n]) / k
def envelope(x, d): return np.sqrt(np.maximum(0, average(x ** 2, int(d * SR))))


def mix(J, here, dur):
    n = int(round(dur * SR)); near = lambda p: os.path.join(here, p); voice = np.zeros(n); fx = np.zeros(n)
    if J.get('voice'): v = read(near(J['voice'])); v = np.r_[v, np.zeros(max(0, n - len(v)))][:n]; loud = average(np.abs(v), 2400) > .015 * np.abs(v).max(); voice = v / max(1e-6, rms(v[loud])) * .106
    talking = envelope(voice, .1) > .009
    for e in J.get('effects', []):
        name, t, o = e[0], e[1], (e[2] if len(e) > 2 else {}); g = 10 ** (o.get('db', 0) / 20)
        if name in EFFECTS: d, make, loud, lead = EFFECTS[name]; d = o.get('for', d); put(fx, t - d * lead, norm(make(d)), loud * g)
        elif os.path.isfile(near(name)): put(fx, t, norm(read(near(name))), .14 * g)
        else: sys.exit(f'effects: "{name}" is neither a file nor one of {", ".join(EFFECTS)}')
    T = J.get('tune'); file_tune = isinstance(T, str)
    if file_tune:
        x = read(near(T), 2).reshape(-1, 2).mean(1); len(x) >= n - SR // 5 or sys.exit(f'{T} is {len(x) / SR:.1f} s long, the film {dur:.1f} s: fit it first, with rendr_audio.py fit'); x = np.r_[x, np.zeros(max(0, n - len(x)))][:n]; bed = x / rms(x) * .1 * 10 ** ((J.get('tune_db', -17)) / 20)
    else: bed = tune(T or {}, n) if T is not False else np.zeros(n)
    air = roar(n, 90, 520) * .0075 * (1 + .3 * np.sin(2 * np.pi * 7 * np.arange(n) / n)) + roar(n, 400, 2600) * .0022
    time = np.arange(n) / SR; span = lambda a, b: np.clip((time - a) / .5 + .5, 0, 1) * np.clip((b - time) / .5 + .5, 0, 1); whole = {}
    for a in J.get('air', []):
        name, t0, t1 = a[0], a[1], min(a[2], dur); g = 10 ** ((a[3] if len(a) > 3 else 0) / 20)
        if name in AIR: y, loud = whole.setdefault(name, AIR[name](n)); air += y * loud * g * span(t0, t1)
        elif name in GRAINS: y = np.zeros(n); GRAINS[name](y, t0, t1); air += y * g
        else: sys.exit(f'air: there is no "{name}"; there are {", ".join([*AIR, *GRAINS])}')
    # Between two sentences the tune comes up a little, so nothing falls away with the voice.
    word = smooth(talking.astype(float), .1); lift = 10 ** ((-.5 + 4 * (1 - np.clip(smooth((average(talking.astype(float), 10560) > 1e-6).astype(float), .22), 0, 1))) / 20)
    if J.get('voice'): bed = bed * lift; air = air * lift
    # An effect may be loud between the words. On a word it stays 8.5 dB below it.
    fx *= .75 * (1 - .35 * np.clip(word, 0, 1)); fx = np.where(np.abs(fx) > .3, np.sign(fx) * (.3 + .25 * np.tanh((np.abs(fx) - .3) / .25)), fx)
    ev, ef = envelope(voice, .1), envelope(fx, .05); duck = np.where(ev > .009, np.minimum(1, ev * 10 ** (-9 / 20) / np.maximum(ef, 1e-6)), 1.)
    fx *= smooth(np.min([np.roll(duck, int(q * SR)) for q in np.linspace(-.035, .035, 9)], 0), .07)

    def room(x, taps, g):
        y = x.copy()
        for d, a in taps: y += np.roll(x, int(d * SR)) * a * g
        return y
    left, right = ((.013, .22), (.021, .17), (.034, .12), (.055, .08), (.083, .05)), ((.017, .22), (.027, .17), (.041, .12), (.061, .08), (.089, .05))
    out = np.stack([voice + fx + air + (room(bed, s, 1.2) / 1.06 if not file_tune else bed) for s in (left, right)], 1)
    report(voice, fx, bed, air, out, talking); return out


def report(voice, fx, bed, air, out, talking):
    n = len(voice); k = int(.1 * SR); m = n // k; low = np.sqrt((out[:m * k].mean(1) ** 2).reshape(m, k).mean(1)); i = int(low.argmin()); v = rms(voice[talking]) if talking.any() else .106
    under = bed + air; q = np.sqrt((under[:m * k] ** 2).reshape(m, k).mean(1)); j = int(q.argmin())
    print(f'tune {db(rms(bed)) - db(v):+.1f} dB against the voice, air {db(rms(air)) - db(v):+.1f} dB; the quietest tenth of a second is at {i * .1:.1f} s, {db(low[i]) - db(v):+.1f} dB')
    if db(q[j]) - db(v) < -34: print(f'WARN tune and air nearly stop at {j * .1:.1f} s: a listener hears that as a hole')
    if talking.any():
        edge = np.flatnonzero(np.diff(np.r_[1, talking.astype(int), 1])); gaps = sorted(((b - a) / SR, a / SR) for a, b in zip(edge[::2], edge[1::2]) if a > 0 and b < n - SR // 5)[::-1]
        if gaps and gaps[0][0] > .36: print('WARN the voice pauses for', ', '.join(f'{g:.2f} s at {t:.1f} s' for g, t in gaps[:4] if g > .36) + ': voice.py closes pauses')
        ef = envelope(fx, .05); on = talking & (ef > .002)
        if on.any(): print(f'effects stay {np.percentile(db_all(envelope(voice, .1)[on]) - db_all(ef[on]), 2):.1f} dB or more under the words')


db_all = lambda x: 20 * np.log10(np.maximum(x, 1e-9))


def write(path, y):
    w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.tanh(y * 1.1) / 1.1 * 32767).astype(np.int16).tobytes()); w.close()


def join(film, wav, out, lufs=-14):
    run = lambda a: subprocess.run([ff(), *a], capture_output=True, text=True, encoding='utf-8', errors='replace')
    j = json.loads(re.findall(r'\{[^{}]+\}', run(['-hide_banner', '-i', wav, '-af', f'loudnorm=I={lufs}:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']).stderr)[-1]); gain = min(lufs - float(j['input_i']), 24)
    chain = f'volume={gain:.2f}dB,alimiter=limit=0.80:attack=2:release=60:level=false'
    r = run(['-v', 'error', '-y', *(['-i', film] if film else []), '-i', wav, *(['-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest'] if film else []), '-af', chain, '-ar', str(SR), '-ac', '2', out])
    if r.returncode: sys.exit('ffmpeg: ' + r.stderr[-600:])
    e = run(['-hide_banner', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-']).stderr; e = e[e.rfind('Summary'):]
    print(f"{out}  {re.search(r'I: *(-?[0-9.]+) LUFS', e)[1]} LUFS, peak {re.search(r'Peak: *(-?[0-9.]+) dBFS', e)[1]} dB")


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sub = p.add_subparsers(dest='command', required=True); q = sub.add_parser('mix'); q.add_argument('sound'); q.add_argument('--film'); q.add_argument('--out', required=True); sub.add_parser('list'); a = p.parse_args()
    if a.command == 'list': print('effects:', ', '.join(EFFECTS)); print('air:', ', '.join([*AIR, *GRAINS])); print('moods of the tune:', ', '.join(MOODS)); return
    J = json.load(open(a.sound, encoding='utf-8')); here = os.path.dirname(os.path.abspath(a.sound)); dur = seconds_of(a.film) if a.film else J.get('seconds') or sys.exit('how long? give --film, or "seconds" in sound.json')
    wav = os.path.splitext(a.out)[0] + '.mix.wav'; write(wav, mix(J, here, dur)); join(a.film, wav, a.out); os.remove(wav)


if __name__ == '__main__': main()
