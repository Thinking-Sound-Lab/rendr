#!/usr/bin/env python3
"""check_video.py - measure a finished Short the way the five reference Shorts were measured and compare.

  check_video.py final.mp4 [--words words.json] [--scenes scenes.json] [--json out.json]
Prints size, length, picture (brightness, colour, movement, hard cuts, black or frozen frames), captions, loudness, and the seconds
kept after the last word. The ranges in references/profile.json came from this same script run on the five references."""
import argparse, json, os, re, subprocess, sys
import numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); PF = os.path.join(HERE, '..', 'references', 'profile.json')
sys.path.insert(0, HERE)
from film import ff


def measure(v, words=None):
    FF = ff(); info = subprocess.run([FF, '-hide_banner', '-i', v], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr; w, h = map(int, re.search(r'Video:.*?(\d{3,5})x(\d{3,5})', info).groups()); fps = float(re.search(r'([\d.]+) fps', info).group(1)); hh, mm, ss = re.search(r'Duration: (\d+):(\d+):([\d.]+)', info).groups(); dur = int(hh) * 3600 + int(mm) * 60 + float(ss)
    P = subprocess.Popen([FF, '-v', 'error', '-i', v, '-vf', 'scale=270:480:flags=area', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
    M = np.ones((480, 270), bool); M[325:350] = False; prev = None; D, mv, lum, sat, col, black, cap = [], [], [], [], [], [], []; n = 0
    while True:
        b = P.stdout.read(270 * 480 * 3)
        if len(b) < 270 * 480 * 3: break
        f = np.frombuffer(b, np.uint8).reshape(480, 270, 3); g = cv2.cvtColor(f, cv2.COLOR_BGR2GRAY); X = f[M].astype(np.float32)
        if n % 6 == 0:
            y = X @ np.array([.114, .587, .299], np.float32); lum.append(np.percentile(y, [5, 50, 95])); hs = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)[M]; sat.append(hs[:, 1].mean() / 255); rg, yb = X[:, 2] - X[:, 1], (X[:, 2] + X[:, 1]) / 2 - X[:, 0]; col.append(np.hypot(rg.std(), yb.std()) + .3 * np.hypot(rg.mean(), yb.mean()))
            z = f[330:350, 40:230]; cap.append(((z.min(2) > 235).mean() > .015) and ((z.max(2) < 45).mean() > .02))
        black.append(g[M].mean() < 12)
        if prev is not None:
            D.append(np.abs(f.astype(np.int16) - pf.astype(np.int16))[M].mean())
            p = cv2.goodFeaturesToTrack(prev, 120, .01, 9, mask=M.astype(np.uint8) * 255)
            if p is not None and len(p) > 8:
                q, st, _ = cv2.calcOpticalFlowPyrLK(prev, g, p, None, winSize=(21, 21)); ok = st.ravel() == 1; d = np.linalg.norm((q - p).reshape(-1, 2)[ok], axis=1); mv.append(np.median(d) if len(d) else 0)
            else: mv.append(0)
        prev, pf = g, f; n += 1
    D, mv = np.array(D), np.array(mv); L = np.median(lum, 0)
    hard = [i + 1 for i in range(2, len(D) - 2) if D[i] > 22 and D[i] > 3.5 * np.median(np.r_[D[max(0, i - 4):i], D[i + 1:i + 5]]) and D[i] > 1.8 * max(D[i - 1], D[i + 1])]
    e = subprocess.run([FF, '-hide_banner', '-i', v, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr; e = e[e.rfind('Summary'):]; num = lambda r: float(re.search(r, e).group(1)) if re.search(r, e) else None
    r = dict(width=w, height=h, fps=round(fps, 2), seconds=round(dur, 2), luma_p5=round(float(L[0])), luma_p50=round(float(L[1])), luma_p95=round(float(L[2])), saturation=round(float(np.mean(sat)), 2), colourfulness=round(float(np.mean(col))),
             moving_pct=round(float((mv > .25).mean() * 100)), flow_pct_width_per_s=round(float(np.median(mv)) / 270 * 100 * fps, 1), hard_cuts=len(hard), frozen_pct=round(float((D < .12).mean() * 100), 1), black_frames=int(sum(black)), captions_pct=round(100 * float(np.mean(cap))),
             lufs=num(r'I:\s+(-?[\d.]+) LUFS'), lra=num(r'LRA:\s+(-?[\d.]+) LU'), true_peak=num(r'Peak:\s+(-?[\d.]+) dBFS'))
    if words: W = json.load(open(words, encoding='utf-8')); W = W.get('words', W) if isinstance(W, dict) else W; r['tail_s'] = round(dur - W[-1]['end'], 2); r['first_word_s'] = round(W[0]['start'], 2)
    return r, [round(x / fps, 2) for x in hard]


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    a = argparse.ArgumentParser(); a.add_argument('video'); a.add_argument('--words'); a.add_argument('--scenes'); a.add_argument('--json'); a = a.parse_args(); r, hard = measure(a.video, a.words); R = json.load(open(PF, encoding='utf-8')).get('video', {}) if os.path.exists(PF) else {}; bad = 0
    for k, v in r.items():
        lo_hi = R.get(k); ok = not lo_hi or v is None or lo_hi[0] <= v <= lo_hi[1]; bad += not ok; print(f'{k:22s}{v!s:>9}' + (f'   references {lo_hi[0]} to {lo_hi[1]}' if lo_hi else '') + ('' if ok else '   <- outside'))
    if hard: print('sudden cuts at', hard)
    if r['black_frames']: print('BLACK FRAMES'); bad += 1
    if a.scenes:
        S = json.load(open(a.scenes, encoding='utf-8')); d = S['frames'] / S['fps'] - r['seconds']; print(f"scenes: {len(S['scenes'])}, planned length differs by {d:+.2f}s")
    print(f'{bad} outside the reference range')
    if a.json: json.dump(dict(r, hard_cut_times=hard), open(a.json, 'w', encoding='utf-8'), indent=1)


if __name__ == '__main__': main()
