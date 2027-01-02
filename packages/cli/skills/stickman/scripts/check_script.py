#!/usr/bin/env python3
"""check_script.py - compare a draft narration with the 35 Shorts of the format (numbers in references/profile.json).

  check_script.py draft.txt [--type story|you] [--lines]
Plain text in, exactly as spoken. Numbers are a guard rail: the idea decides the views, not the statistics."""
import re, json, os, sys, argparse
PROF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'profile.json'), encoding='utf-8'))
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(); TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split()


def say(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + (' ' + ONES[n % 10] if n % 10 else '')
    if 1100 <= n < 2100 and n % 1000: return say(n // 100) + (' hundred' if n % 100 == 0 else ' ' + ('oh ' if n % 100 < 10 else '') + say(n % 100))
    if n < 1000: return ONES[n // 100] + ' hundred' + (' ' + say(n % 100) if n % 100 else '')
    for v, w in ((10 ** 9, 'billion'), (10 ** 6, 'million'), (1000, 'thousand')):
        if n >= v: return say(n // v) + ' ' + w + (' ' + say(n % v) if n % v else '')


def spoken(t): return re.sub(r'\d[\d,]*', lambda m: say(int(m.group().replace(',', ''))), t)


def syl(w):
    w = re.sub(r'[^a-z]', '', w.lower())
    if not w: return 0
    n = len(re.findall(r'[aeiouy]+', w))
    if w.endswith('e') and not w.endswith(('le', 'ee')) and n > 1: n -= 1
    return max(n, 1)


def measure(t):
    t = ' '.join(re.sub(r'\[.*?\]', '', t).split()); S = [s for s in re.split(r'(?<=[.?!])["”]?\s+', t) if s]; W = t.split(); ys = [round(len(t[:m.start()].split()) / len(W) * 100) for m in re.finditer(r'\bYou see\b', t)]
    sy = sum(syl(w) for w in spoken(t).split())
    return dict(words=len(W), syllables=sy, seconds=round(sy / 4.82, 1), sentences=len(S), words_per_sentence=round(len(W) / len(S), 1), hook_words=len(S[0].split()), last_words=len(S[-1].split()), questions=t.count('?'),
                you_pct=round(len(re.findall(r"\b(you|your|you're|you'd|you'll|yourself)\b", t.lower())) / len(W) * 100, 1), syl_per_word=round(sy / len(W), 2), you_see=ys, first=re.sub(r'\W', '', W[0])), S, W


def main():
    for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji
    a = argparse.ArgumentParser(); a.add_argument('draft'); a.add_argument('--type', default='story', choices=['story', 'you']); a.add_argument('--lines', action='store_true'); a = a.parse_args(); t = open(a.draft, encoding='utf-8').read(); m, S, W = measure(t); warn = 0
    print(f"{'':20s}{'draft':>8s}   measured p10 - median - p90 (35 Shorts)")
    for k, (lo, md, hi) in PROF['script'].items():
        if k == 'you_pct' and a.type == 'you': lo, md, hi = PROF['script_you_pct_second_person']
        ok = lo <= m[k] <= hi; warn += not ok; print(f'{k:20s}{m[k]:>8}   {lo} - {md} - {hi}' + ('' if ok else '   <- outside'))
    f = PROF['first_word_median_views_m'].get(m['first']); print(f"\nfirst word \"{m['first']}\"" + (f': the channel\'s Shorts starting this way have a median of {f[1]}M views ({f[0]} Shorts)' if f else ': not used by the channel as an opener'))
    ys = m['you_see']; print('"You see," at', ys or 'nowhere', '% of the script -', 'fine (early 4-14 sets up, late 64-90 reveals)' if ys and all(4 <= y <= 14 or 60 <= y <= 90 for y in ys) else 'used by 25 of 35, right after the hook or as the reveal' if not ys else 'outside the two slots it is used in')
    if '"' not in t and '“' not in t: print('NOTE no quoted line: the mocker or the authority usually says one short sarcastic sentence')
    if re.search(r'\b(subscribe|follow for|like and|moral of|lesson is|so next time|remember,)', t, re.I): print('NOTE a call to action or moral: the format ends on the payoff itself')
    if re.search(r'\b(1[0-9]{3}|20[0-9]{2})\b', t): print('NOTE a year is spoken: the top five name no year at all')
    longest = max(S, key=lambda s: len(s.split())); print(f'longest sentence {len(longest.split())} words: {longest[:110]}'); print('ends on:', ' '.join(W[-6:]))
    if a.lines:
        c = 0
        for s in S: n = sum(syl(w) for w in spoken(s).split()); print(f'{c / 4.82:5.1f}s  {len(s.split()):2d}w  {s}'); c += n
    print(f'\n{warn} number(s) outside the range')


if __name__ == '__main__': main()
