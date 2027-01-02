"""Find Shorts ideas that already worked, and see how crowded they are now.

  python find_proven.py channel @handle [@handle ...]   most-viewed Shorts of each channel (its "Popular" tab)
  python find_proven.py topic "short search words" ...  Shorts on a topic: the best ever, and how the last month's copies do
Options: --min 3000000 (channel: hide smaller ones)  --top 30  --out list.tsv
         --match "mime|clown" (topic: count only titles with these words; search mixes in unrelated Shorts)

Reads YouTube's public pages; views are rounded the way YouTube shows them. Search is incomplete and leans to new
uploads: it can miss an old hit, and "0 found" means "unknown", not "nobody made it". Use 2-4 plain words, several ways.
"""
import argparse, json, re, statistics, sys, time, urllib.parse, urllib.request

for out in (sys.stdout, sys.stderr): out.reconfigure(encoding='utf-8')  # Windows would stop at the first emoji

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
SCALE = {"": 1, "thousand": 1e3, "million": 1e6, "billion": 1e9}
RECENT = re.compile(r"minute|hour|day|week|^1 month")


def fetch(url, body=None):
    head = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"}
    if body:
        head["Content-Type"] = "application/json"
    for k in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, data=body, headers=head), timeout=30).read().decode("utf-8", "replace")
        except Exception as e:
            err = e
            time.sleep(2 + 3 * k)
    print("  could not load:", err)
    return ""


def page(url):
    m = re.search(r"var ytInitialData = (\{.*?\});</script>", fetch(url))
    return json.loads(m.group(1)) if m else {}


def walk(o, key):
    if isinstance(o, dict):
        if key in o:
            yield o[key]
        for x in o.values():
            yield from walk(x, key)
    elif isinstance(o, list):
        for x in o:
            yield from walk(x, key)


def shorts(data):
    found = {}
    for s in walk(data, "shortsLockupViewModel"):
        vid = s.get("onTap", {}).get("innertubeCommand", {}).get("reelWatchEndpoint", {}).get("videoId", "")
        m = re.search(r"^(.*?),\s*([\d.,]+)\s*(thousand|million|billion)?\s*views?(?:,\s*(.*?))?\s*-\s*play Short",
                      s.get("accessibilityText", ""), re.I | re.S)
        if m and vid:
            found[vid] = (int(float(m.group(2).replace(",", "")) * SCALE[(m.group(3) or "").lower()]), m.group(4) or "", vid, " ".join(m.group(1).split()))
    return sorted(found.values(), reverse=True)


def popular(handle):
    data = page(f"https://www.youtube.com/{handle}/shorts?hl=en&gl=US")
    for chip in walk(data, "chipViewModel"):
        tok = re.search(r'"token": "([^"]+)"', json.dumps(chip))
        if "opular" in str(chip.get("text")) and tok:
            ctx = {"client": {"clientName": "WEB", "clientVersion": "2.20261201.00.00", "hl": "en", "gl": "US"}}
            more = fetch("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", json.dumps({"context": ctx, "continuation": tok.group(1)}).encode())
            got = shorts(json.loads(more)) if more else []
            if got:
                return got, "most viewed"
    return shorts(data), "LATEST ONLY, not its best"


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("mode", choices=["channel", "topic"])
ap.add_argument("what", nargs="+")
ap.add_argument("--min", type=int, default=3_000_000)
ap.add_argument("--top", type=int, default=30)
ap.add_argument("--match")
ap.add_argument("--out")
a = ap.parse_args()
rows = []
for w in a.what:
    if a.mode == "channel":
        R, note = popular(w)
        print(f"== {w}: {note}")
        show = [r for r in R if r[0] >= a.min][:a.top]
    else:
        R = shorts(page(f"https://www.youtube.com/results?search_query={urllib.parse.quote_plus(w)}&sp=EgIQCQ%253D%253D&hl=en&gl=US"))
        n = len(R)
        R = [r for r in R if not a.match or re.search(a.match, r[3], re.I)]
        new = [r for r in R if RECENT.search(r[1])]
        print(f"== {w}: " + (f"{len(R)} found, {len(new)} from the last month (best {max((r[0] for r in new), default=0):,}, median {int(statistics.median([r[0] for r in new] or [0])):,})" if R else f"0 of {n} results on topic = unknown, try other words"))
        show = R[:6]
    for v, age, vid, t in show:
        print(f"  {v / 1e6:8.2f}M  {age:14s} https://youtube.com/shorts/{vid}  {t[:80]}")
    rows += [(w, v, age, vid, t) for v, age, vid, t in R]
    time.sleep(0.8)
if a.out:
    with open(a.out, "w", encoding='utf-8') as f:
        f.writelines("\t".join(map(str, r)) + "\n" for r in rows)
