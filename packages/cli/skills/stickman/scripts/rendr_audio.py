"""rendr_audio.py - the narrator's voice and the music, both made on Rendr. Without --pay it only prints the price and sends nothing.

  python rendr_audio.py voice spoken.txt OUT [--voice jeremy] [--hold "stops=.36,rules#2=.5"] [--rate 4.9] [--brief "..."] [--pay]
  python rendr_audio.py music score.txt OUT --scenes scenes.json --words words.fixed.json [--stop click] [--level "out=-14,bills=1"] [--pay]
  python rendr_audio.py fit song.mp3 OUT --scenes ... --words ... [--stop ...] [--level ...]       refit a song you already have (free)

voice -> OUT/voice_raw1.mp3, voice.wav (gaps trimmed, pace set, last word lifted) and words.json on the clock of voice.wav.
  spoken.txt is the script with acting notes in [brackets]; notes are not spoken. --hold = about how many seconds of silence follow a word (rules#2 = the second "rules"), only where the user wants one.
music -> OUT/score_raw1.mp3 and OUT/bed_score_raw1.wav, exactly as long as the film. score.txt: instruments, tempo and arc, at most 450 characters, no names.
  --stop word: silence from that word to the next scene, then the song comes back so that its own ending lands on the film's last word.
    Only if the user asks: most people hear it as a hole.
  --level: dB per scene id, for a thin night or a full turn. sound.py puts it under the voice.
OUT/production keeps the Rendr record: use one OUT folder per film. Every paid take keeps its own number; nothing is overwritten.
ASK FIRST: show the user the price and get a yes before --pay."""
import argparse, json, os, re, shutil, subprocess, sys
import numpy as np, soundfile as sf, librosa

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); SR = 48000
from check_script import syl, spoken
from film import ff
A = argparse.ArgumentParser(); A.add_argument('kind', choices=['voice', 'music', 'fit']); A.add_argument('file'); A.add_argument('out'); A.add_argument('--voice', default='jeremy'); A.add_argument('--hold', default=''); A.add_argument('--rate', type=float, default=4.9, help='syllables a second over the whole take')
A.add_argument('--scenes'); A.add_argument('--words'); A.add_argument('--stop'); A.add_argument('--level', default=''); A.add_argument('--brief', default='A one-minute vertical true story told by one fast, lively narrator. Flat ink-outlined cartoon people in a lit 3D world. The script is locked.'); A.add_argument('--pay', action='store_true')
nz = lambda q: re.sub(r"[^a-z0-9']", '', q.lower().replace('’', "'")); pairs = lambda t: [(k.strip(), float(v)) for k, v in (q.split('=') for q in t.split(',') if q.strip())]
db = lambda x: 20 * np.log10(np.sqrt(np.mean(np.square(x)) + 1e-12))


def rendr(*q):
    r = subprocess.run(['rendr', *q], capture_output=True, text=True, encoding='utf-8', errors='replace'); i = r.stdout.find('{')
    try: return json.loads(r.stdout[i:]) if i >= 0 else sys.exit((r.stderr or r.stdout).strip()[-700:])
    except json.JSONDecodeError: sys.exit((r.stderr or r.stdout).strip()[-700:])


def production(a, stage):
    """The film's Rendr record, with the step that makes this audio claimed. The claim is kept in OUT/claim.json: only it can hand the step in."""
    f = f'{a.out}/production'
    if os.path.exists(f): p = rendr('production', 'status', open(f, encoding='utf-8').read().strip())
    else: p = rendr('production', 'start', a.brief, '--narration', '--sound'); open(f, 'w', encoding='utf-8').write(p['productionId'])
    here = p.get('next') and stage in [c['stage'] for c in p['next']['checkpoints']]
    if here and p['phase'] == 'ready': c = rendr('production', 'claim', p['productionId'], str(p['revision']), p['next']['stage']); json.dump(c, open(f'{a.out}/claim.json', 'w', encoding='utf-8'), indent=1)
    elif not here or p['phase'] != 'working': sys.exit(f"Nothing sent. Rendr makes {'music' if stage == 'sound' else 'the voice'} at the {stage} step; this film is at {(p.get('next') or {}).get('stage', 'its end')} ({p['phase']}). Hand in the steps before it: references/sound.md, \"Music\".")
    return p['productionId']


def take(a, kind, *extra):
    """Price without --pay; with it, one new clip, copied to OUT under the next free number."""
    n = len(open(a.file, encoding='utf-8').read().strip()); lim = 2000 if kind == 'narration' else 450
    if n > lim: sys.exit(f'{a.file} has {n} characters, Rendr takes {lim}: ' + ('split the script in two files' if kind == 'narration' else 'shorten the prompt'))
    if not a.pay:          # in what the account pays in: a plan's credits, or dollars
        q = rendr('whoami', '--json')['audioRates']; c = -(-n // 600) * q['narrationPer600Characters'] if kind == 'narration' else -(-int(extra[1]) // 30) * q['musicPer30Seconds']
        sys.exit(f"{kind}: {n} characters{' for ' + extra[1] + ' s' if kind == 'music' else ''}, {f'{c:g} credits' if q['unit'] == 'credits' else f'${c:.2f}'}. Nothing sent. Get the user's yes, then add --pay.")
    r = rendr('audio', kind, production(a, 'narration' if kind == 'narration' else 'sound'), '--file', a.file, *extra, '--yes'); base = 'voice_raw' if kind == 'narration' else 'score_raw'; k = 1
    while os.path.exists(f'{a.out}/{base}{k}.mp3'): k += 1
    shutil.copy(r['file'], f'{a.out}/{base}{k}.mp3'); shutil.copy(a.file, f'{a.out}/{base}{k}.txt'); print('saved', f'{base}{k}.mp3')
    if r.get('wordsFile'): shutil.copy(r['wordsFile'], f'{a.out}/{base}{k}.words.json')
    json.dump({q: r.get(q) for q in ('productionId', 'kind', 'voice', 'profile')}, open(f'{a.out}/{base}{k}.json', 'w', encoding='utf-8'), indent=1); return f'{a.out}/{base}{k}.mp3'


def load(f, ch):
    r = subprocess.run([ff(), '-v', 'error', '-i', f, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True); y = np.frombuffer(r.stdout, 'f4').astype('f8'); return y if ch == 1 else y.reshape(-1, ch)


def check(a):
    if a.kind == 'voice' and not a.file.endswith('.mp3'):
        L = [nz(q) for q in re.sub(r'\[[^\]]*\]', ' ', open(a.file, encoding='utf-8').read()).split()]
        for k, _ in pairs(a.hold):
            q, _, n = k.partition('#')
            if L.count(nz(q)) < int(n or 1): sys.exit(f'--hold: "{k}" is not in {a.file}')
    if a.kind != 'voice':
        if not (a.scenes and a.words): sys.exit('music needs --scenes and --words')
        S = {s['id'] for s in json.load(open(a.scenes, encoding='utf-8'))['scenes']}; at = next((w['start'] for w in json.load(open(a.words, encoding='utf-8')) if a.stop and nz(w['w']) == nz(a.stop)), None)
        if a.stop and at is None: sys.exit(f'--stop: "{a.stop}" is not in the narration')
        if a.stop and not any(s['start'] > at + .1 for s in json.load(open(a.scenes, encoding='utf-8'))['scenes']): sys.exit(f'--stop: "{a.stop}" is in the last scene, so the song has no scene to come back in. Choose an earlier word')
        for k, _ in pairs(a.level):
            if k not in S: sys.exit(f'--level: no scene "{k}"')


def finish_voice(a, mp3):
    W = json.load(open(mp3[:-4] + '.words.json', encoding='utf-8')); W = W.get('words', W) if isinstance(W, dict) else W; out, note = [], False
    for w in W:          # the notes come back as words: drop them
        note |= '[' in w['w']; out += [] if note else [dict(w)]; note &= ']' not in w['w']
    W = out; y = load(mp3, 1); h = SR // 200; e = np.array([db(y[i:i + 4 * h]) for i in range(0, len(y) - 4 * h, h)]); sil = e < np.percentile(e, 95) - 40; on = np.where(~sil)[0]; a0, a1 = on[0], on[-1]
    hold = {}
    for k, v in pairs(a.hold):
        k, _, n = k.partition('#'); q, n = nz(k), int(n or 1); L = [w for w in W if nz(w['w']) == q]; hold[L[n - 1]['end'] if len(L) >= n else sys.exit(f'--hold: "{k}" #{n} is not in the narration')] = v
    cuts, k, on = [], a0, {a0 * h / SR: 0.}          # {second a sound starts: second the silence before it began}
    while k <= a1:
        if not sil[k]: k += 1; continue
        z = k
        while sil[z]: z += 1
        g, t0, t1 = (z - k) * h / SR, k * h / SR, z * h / SR; on.update({t1 + .01: t0} if g > .06 else {})
        if g > .12:
            H = [v for t, v in hold.items() if t0 - .20 < t < t1 + .05]; keep = H[0] if H else min(.28, .13 + (g - .12) * .28)          # the format's gaps: .14-.28 s
            if (c := int((g - keep) * SR)) > 0: m = (k + z) // 2 * h; cuts.append((m - c // 2, m + c - c // 2))
        k = z
    first = {min(range(len(W)), key=lambda i: abs(W[i]['start'] - t)): t for t in on}          # Rendr's word times run about .08 s late, up to .25 after a pause: put them back on the sound
    for i, w in enumerate(W): t = first.get(i); w['start'], w['end'] = t if t is not None and abs(t - w['start']) < .35 else max(0., w['start'] - .07), w['end'] - .05
    for i, t in first.items():
        if i and W[i]['start'] == t: W[i - 1]['end'] = min(W[i - 1]['end'], on[t] + .02)          # a word stops where its sound stops, not at the next word
    for p, q in zip(W, W[1:]): q['start'] = max(q['start'], p['start'] + .04); p['end'] = min(max(p['end'], p['start'] + .04), q['start'])
    f = int(.008 * SR); up = np.linspace(0, 1, f); pos = max(0, a0 * h - SR // 100); end = min(len(y), a1 * h + int(.12 * SR)); E = [pos] + [b for _, b in cuts]; S = [c for c, _ in cuts] + [end]; buf = y[E[0]:S[0]].copy()
    for b, c in zip(E[1:], S[1:]): nx = y[b - f:c].copy(); buf[-f:] = buf[-f:] * (1 - up) + nx[:f] * up; buf = np.concatenate([buf, nx[f:]])
    n = sum(syl(q) for q in spoken(' '.join(w['w'] for w in W)).split()); L = len(buf) / SR; T = min(1.22, max(1., a.rate * L / n)); tmp = f'{a.out}/_t.wav'; sf.write(tmp, buf, SR, subtype='FLOAT')
    slow = 'rubberband' if 'rubberband' in subprocess.run([ff(), '-hide_banner', '-filters'], capture_output=True, text=True, encoding='utf-8', errors='replace').stdout else 'atempo'
    af = (f'rubberband=tempo={T}:pitchq=quality:transients=crisp:formant=preserved' if slow == 'rubberband' else f'atempo={T}') + ',highpass=f=70,loudnorm=I=-16:TP=-2:LRA=7'
    subprocess.run([ff(), '-v', 'error', '-y', '-i', tmp, '-af', af, '-ar', str(SR), '-c:a', 'pcm_f32le', f'{a.out}/voice.wav'], check=True); os.remove(tmp)

    def clock(t):          # raw second -> second in voice.wav
        s = t * SR; gone = sum(min(max(0, s - c), b - c) for c, b in cuts); return max(0., (s - gone - pos) / SR / T)
    W = [dict(w=w['w'], start=round(clock(w['start']), 3), end=round(max(clock(w['end']), clock(w['start']) + .04), 3)) for w in W]; W[0]['start'] = 0.
    for p, q in zip(W, W[1:]): q['start'] = max(q['start'], round(p['start'] + .03, 3)); p['end'] = min(p['end'], q['start'])
    v, _ = sf.read(f'{a.out}/voice.wav'); cut = lambda w: v[int(w['start'] * SR):int(w['end'] * SR) + 1]; lv = [db(cut(w)) for w in W if w['end'] - w['start'] > .15]; low = float(np.median(lv) - db(cut(W[-1])))
    if low > 1.5: g = np.ones(len(v)); i, r = int(W[-1]['start'] * SR), int(.05 * SR); G = 10 ** (min(low, 5) / 20); g[i:i + r] = np.linspace(1, G, r)[:len(g) - i]; g[i + r:] = G; v = np.clip(v * g, -.89, .89)          # the payoff word is never the quiet one
    sf.write(f'{a.out}/voice.wav', v, SR, subtype='PCM_16'); json.dump(W, open(f'{a.out}/words.json', 'w', encoding='utf-8'), indent=0)
    try:          # the ranges below were measured with this tracker; another one gives other numbers
        import parselmouth; f0 = parselmouth.Sound(v, sampling_frequency=SR).to_pitch_ac(time_step=.01, pitch_floor=75, pitch_ceiling=450).selected_array['frequency']; f0 = f0[f0 > 0]; st = 12 * np.log2(f0 / np.median(f0)); mel = float(np.percentile(st, 95) - np.percentile(st, 5)); hz = float(np.median(f0))
    except ImportError: mel = hz = None; print('  pitch not checked: pip install praat-parselmouth')
    D = len(v) / SR; gaps = [q['start'] - p['end'] for p, q in zip(W, W[1:])]
    print(f'{len(cuts)} gaps trimmed, tempo x{T:.3f} ({slow}), last word {"lifted " + format(min(low, 5), ".1f") + " dB" if low > 1.5 else "fine"}')
    for nm, x, lo, hi in (('seconds', D, 39, 66), ('syllables a second', n / D, 4.8, 5.15), ('pitch Hz', hz, 170, 200), ('melody semitones', mel, 16, 19.5), ('longest gap', max(gaps), .14, .7)): x is None or print(f'  {nm:20s}{x:7.2f}   format {lo}-{hi}{"" if lo <= x <= hi else "   <- outside"}')
    print('Listen once for skipped or doubled words, then: scenes.py words.json plan.txt --script draft.txt --out scenes.json')


def bar_jump(y, need):
    """Two beats at least `need` seconds apart whose surroundings sound alike: where a short song can go round once more."""
    m = librosa.resample(y.mean(1), orig_sr=SR, target_sr=22050); _, B = librosa.beat.beat_track(y=m, sr=22050, units='time'); C = librosa.feature.chroma_cqt(y=m, sr=22050); fr = lambda t: int(t * 22050 / 512); best = (-9, None)
    for p in B:
        for q in B:
            if need <= p - q <= need + 9 and q > 1 and p < len(m) / 22050 - 3: u, w = C[:, fr(q):fr(q) + 86], C[:, fr(p):fr(p) + 86]; k = min(u.shape[1], w.shape[1]); s = float((u[:, :k] * w[:, :k]).sum() / (np.linalg.norm(u[:, :k]) * np.linalg.norm(w[:, :k]) + 1e-9)) - .02 * (p - q - need); best = max(best, (s, (p, q)))
    return best[1]


def fit(a, song):
    from scipy.signal import butter, sosfiltfilt
    J = json.load(open(a.scenes, encoding='utf-8')); W = json.load(open(a.words, encoding='utf-8')); S = J['scenes']; T = J['frames'] / J['fps']; N = round(T * SR); y = load(song, 2); r = np.abs(y).max(1); i = np.where(r > .05 * r.max())[0]; y = y[max(0, i[0] - 480):i[-1] + 1]          # first note on the first word
    ck = next((w['start'] for w in W if nz(w['w']) == nz(a.stop)), None) if a.stop else None; join = 'as it is'; x = int(.05 * SR); up = np.linspace(0, 1, x)[:, None]
    if ck is not None:
        back = next(s['start'] for s in S if s['start'] > ck + .1); c, b = max(0, int((ck - .06) * SR)), int(back * SR); k = min(x, c); out = np.zeros((N, 2)); p = y[:c]; out[:len(p)] = p; q = y[-(N - b):] if len(y) >= N - b else np.concatenate([np.zeros((N - b - len(y), 2)), y])
        if len(p) < c: sys.exit('the song is shorter than the part before the stop: ask for more seconds')
        out[c - k:c] *= up[::-1][x - k:]; out[b:] = q; out[b:b + x] *= up; y = out; join = f'stops at {ck:.2f}, returns at {back:.2f}, ends with the film'
    elif len(y) > N: f = int(.4 * SR); y = y[:N].copy(); y[-f:] *= np.linspace(1, 0, f)[:, None]; join = 'song longer than the film: faded at the end'
    elif len(y) < N - SR // 4:
        j = bar_jump(y, (N - len(y)) / SR) or sys.exit('no clean place to repeat: use --stop, or a longer take'); p, q = (int(t * SR) for t in j); s = y[q:].copy(); s[:x] = s[:x] * up + y[p:p + x] * (1 - up); y = np.concatenate([y[:p], s]); y = np.concatenate([np.zeros((max(0, N - len(y)), 2)), y])[-N:] if len(y) < N else y[:N]; join = f'goes round once: {j[0]:.1f} -> {j[1]:.1f} s'
    if len(y) < N: y = np.concatenate([y, np.zeros((N - len(y), 2))])
    y = y - .5 * sosfiltfilt(butter(2, [900, 3800], 'bandpass', fs=SR, output='sos'), y, axis=0)          # 6 dB less where the voice speaks
    lv = dict(pairs(a.level)); K = []
    for s in S: v = lv.get(s['id'], 0.); K += [(s['start'] + .10, v), (s['end'] - .10, v)]
    y *= 10 ** (np.interp(np.arange(N) / SR, *zip(*K)) / 20)[:, None]; pk = np.abs(y).max(); y *= .7 / max(pk, 1e-9); o = f'{a.out}/bed_{os.path.splitext(os.path.basename(song))[0]}.wav'; sf.write(o, y, SR, subtype='FLOAT'); print(f'{o}  {T:.2f} s, {join}')


if __name__ == '__main__':
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    a = A.parse_args(); check(a); os.makedirs(a.out, exist_ok=True)
    if a.kind == 'voice': finish_voice(a, take(a, 'narration', '--voice', a.voice) if not a.file.endswith('.mp3') else a.file)          # a raw .mp3 with its .words.json is finished again for free
    else:
        J = json.load(open(a.scenes, encoding='utf-8')); sec = min(60, int(np.ceil(J['frames'] / J['fps']))); fit(a, a.file if a.kind == 'fit' else take(a, 'music', '--seconds', str(sec)))
