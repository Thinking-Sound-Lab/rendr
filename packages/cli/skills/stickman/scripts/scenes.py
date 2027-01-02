#!/usr/bin/env python3
"""scenes.py - put the scenes on the narration's own words, before anything is built.

  scenes.py words.json plan.txt --out scenes.json [--script draft.txt]     (--script also writes words.fixed.json)

words.json : [{"w","start","end"}, ...] or {"words":[...]}: the word times of the FINAL voice file (rendr_audio.py or voice.py writes them).
plan.txt   : one scene per line:  id | first words of the scene | place | what we see (free text)
             The first words must appear in the narration in order; two or three words are enough.
--script puts the SCRIPT's spelling on the recogniser's times (it hears "hardest" for "hottest"); use words.fixed.json for captions.
Writes id, start and end seconds and frames, and warns when the rhythm leaves the measured range of the five reference
Shorts (scene 0.9-11.8 s, median 3.0-4.7 s, 10-18 joins a minute, join on the start of a clause 72-100 % of the time).
A join is no cut: the camera travels from one place into the next around it (film.js, "leave" and "arrive")."""
import json, re, sys, argparse, statistics as st

FPS = 30
norm = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())


def load_words(p):
    d = json.load(open(p, encoding='utf-8')); d = d.get('words', d) if isinstance(d, dict) else d
    return [dict(w=(x.get('w') or x.get('word')).strip(), start=float(x['start']), end=float(x['end'])) if isinstance(x, dict) else dict(w=x[0].strip(), start=float(x[1]), end=float(x[2])) for x in d]


def respell(W, text):
    """Script words on the recogniser's clock; where the two disagree the script wins and shares the time out evenly."""
    import difflib
    T = text.split(); m = difflib.SequenceMatcher(None, [norm(x['w']) for x in W], [norm(t) for t in T], autojunk=False); out = []
    for op, i0, i1, j0, j1 in m.get_opcodes():
        if i1 - i0 == j1 - j0: out += [dict(x, w=t) for x, t in zip(W[i0:i1], T[j0:j1])]; continue
        if j1 == j0: continue
        a = W[i0]['start'] if i1 > i0 else (out[-1]['end'] if out else 0.); b = W[i1 - 1]['end'] if i1 > i0 else (W[i0]['start'] if i0 < len(W) else a + .3)
        out += [dict(w=t, start=round(a + (b - a) * q / (j1 - j0), 3), end=round(a + (b - a) * (q + 1) / (j1 - j0), 3)) for q, t in enumerate(T[j0:j1])]
        print('respelled:', ' '.join(x['w'] for x in W[i0:i1]) or '(missed)', '->', ' '.join(T[j0:j1]))
    for x, y in zip(out, out[1:]):
        if x['end'] - x['start'] < .06: x['end'] = x['start'] + .06; y['start'] = max(y['start'], x['end'])
    return out


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    a = argparse.ArgumentParser(); a.add_argument('words'); a.add_argument('plan'); a.add_argument('--out', default='scenes.json'); a.add_argument('--script'); a.add_argument('--tail', type=float, default=.45, help='seconds kept after the last word (measured .16-.59)')
    a = a.parse_args(); W = load_words(a.words)
    if a.script: W = respell(W, open(a.script, encoding='utf-8').read()); json.dump(W, open(a.words.rsplit('.', 1)[0] + '.fixed.json', 'w', encoding='utf-8'), indent=0)
    N = [norm(x['w']) for x in W]; S = []; at = 0
    for ln in open(a.plan, encoding='utf-8'):
        if not ln.strip() or ln.lstrip().startswith('#'): continue
        c = [q.strip() for q in ln.split('|')] + ['', '', '']; key = [norm(q) for q in c[1].split() if norm(q)]
        hit = next((i for i in range(at, len(N) - len(key) + 1) if N[i:i + len(key)] == key), None)
        if hit is None: sys.exit(f'scene "{c[0]}": "{c[1]}" is not in the narration after word {at} ({" ".join(x["w"] for x in W[at:at + 8])} ...)')
        S.append(dict(id=c[0], word=hit, says=c[1], place=c[2], see=c[3])); at = hit + 1
    if S[0]['word'] != 0: sys.exit('the first scene must start on the first word')
    end = W[-1]['end'] + a.tail; T = [0.] + [round(W[s['word']]['start'] + .07, 3) for s in S[1:]] + [end]          # joins land just after the word starts
    for i, s in enumerate(S):
        s['start'], s['end'] = round(T[i], 3), round(T[i + 1], 3); s['f0'], s['f1'] = round(T[i] * FPS), round(T[i + 1] * FPS)
        s['line'] = ' '.join(x['w'] for x in W[s['word']:(S[i + 1]['word'] if i + 1 < len(S) else None)])
    json.dump(dict(fps=FPS, duration=round(end, 3), frames=S[-1]['f1'], scenes=S), open(a.out, 'w', encoding='utf-8'), indent=1)
    D = [s['end'] - s['start'] for s in S]; cl = [W[s['word'] - 1]['w'][-1] in '.?!,;:"' for s in S[1:]]
    for s, d in zip(S, D): print(f"{s['id']:10s} {s['start']:6.2f}-{s['end']:6.2f} {d:5.2f}s  frames {s['f0']}-{s['f1']}  {s['line'][:70]}" + ('   <- LONG: plan 2-4 places or events inside this one flight' if d > 6 else '   <- under 0.9 s' if d < .9 else ''))
    jpm = len(cl) / end * 60; med = st.median(D); print(f'\n{len(S)} scenes, median {med:.1f}s, {jpm:.0f} joins/min, {100 * sum(cl) / max(1, len(cl)):.0f}% of the joins start a clause, video {end:.1f}s')
    if not 8 <= jpm <= 20: print('WARN joins/min outside 10-18')
    if cl and sum(cl) / len(cl) < .5: print('WARN fewer than half of the joins start a clause')


if __name__ == '__main__': main()
