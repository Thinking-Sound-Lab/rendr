#!/usr/bin/env python3
"""Time a voice recording the user supplied, word by word, for cue-sheet.py. Hears the words with faster-whisper on
this computer, or reads word times another transcriber made (--recognized), then lays the approved script's own words
onto those times, so cues and captions use the script's spelling. Words the recording doesn't match get times
estimated from their neighbours; the report names them. The recording never leaves this computer."""

import argparse
from difflib import SequenceMatcher
import json
from pathlib import Path
import sys

# The shortest time an estimated word is given, in seconds, before it borrows time from its neighbours.
SHORTEST = 0.06


def bare(token):
    """A word as the report names it, without the punctuation around it."""
    return token.strip(".,!?;:…—–-\"'“”‘’()[]")


def clean(text):
    """As cue-sheet.py compares words: letters and numbers only, ignoring case."""
    return "".join(c for c in str(text).casefold() if c.isalnum())


def read_recognized(path):
    """Word times from a file: cue-sheet.py's formats, or Whisper's JSON with word timestamps (segments[].words[])."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, dict) and "segments" in data:
        data = [word for segment in data["segments"] for word in segment.get("words", [])]
    elif isinstance(data, dict):
        data = data["words"]
    words = []
    for item in data:
        if isinstance(item, dict):
            word, start, end = item.get("w", item.get("word", item.get("text"))), item["start"], item["end"]
        else:
            word, start, end = item
        words.append((str(word).strip(), float(start), float(end)))
    return words


def transcribe(voice, model, language):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        raise SystemExit("faster-whisper isn't installed. With the user's OK, run: python3 -m pip install faster-whisper "
                         "(it downloads a speech model the first time). Or give word times another transcriber made "
                         "with --recognized.")
    segments, _ = WhisperModel(model).transcribe(str(voice), word_timestamps=True, language=language)
    return [(word.word.strip(), word.start, word.end) for segment in segments for word in segment.words or []]


def spread(times, weights, first, end, start_s, end_s):
    """Share start_s..end_s among words first..end-1 by how many letters each has."""
    total = sum(weights[first:end])
    at = start_s
    for index in range(first, end):
        span = (end_s - start_s) * weights[index] / total
        times[index] = (at, at + span)
        at += span


def alike(a, b):
    return SequenceMatcher(None, a, b, autojunk=False).ratio()


def pair(script, heard):
    """Where two runs of words differ, pair the words that are spelled alike ("turn" heard as "tern"), in order,
    pairing as much alike as possible."""
    n, m = len(script), len(heard)
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            score = alike(script[i], heard[j])
            best[i][j] = max(best[i + 1][j], best[i][j + 1], score + best[i + 1][j + 1] if score >= 0.5 else 0)
    pairs, i, j = [], 0, 0
    while i < n and j < m:
        score = alike(script[i], heard[j])
        if score >= 0.5 and best[i][j] == score + best[i + 1][j + 1]:
            pairs.append((i, j))
            i, j = i + 1, j + 1
        elif best[i][j] == best[i + 1][j]:
            i += 1
        else:
            j += 1
    return pairs


def align(tokens, recognized):
    """Times for each script token, which were heard as written, and the recording's words the script lacks."""
    script = [clean(token) for token in tokens]
    heard = [clean(word) for word, _, _ in recognized]
    weights = [max(1, len(word)) for word in script]
    times = [None] * len(tokens)
    exact, extra = set(), []
    for op, i1, i2, j1, j2 in SequenceMatcher(None, script, heard, autojunk=False).get_opcodes():
        if op == "equal":
            exact.update(range(i1, i2))
            for offset in range(i2 - i1):
                times[i1 + offset] = recognized[j1 + offset][1:]
            continue
        # Between words heard alike, script words facing other heard words take those words' time ("twenty" heard
        # as "20"); heard words facing none are extra; script words facing none are placed below.
        bounds = [(-1, -1), *pair(script[i1:i2], heard[j1:j2]), (i2 - i1, j2 - j1)]
        for (a, b), (c, d) in zip(bounds, bounds[1:]):
            if c < i2 - i1:
                times[i1 + c] = recognized[j1 + d][1:]
            said, other = range(i1 + a + 1, i1 + c), range(j1 + b + 1, j1 + d)
            if said and other:
                spread(times, weights, said.start, said.stop, recognized[other.start][1], recognized[other.stop - 1][2])
            elif other:
                extra += [recognized[j][0] for j in other]
    if all(time is None for time in times):
        raise SystemExit("None of the script's words were heard in the recording. Check the file and the script.")

    # Script words the recording didn't match go in the gap between their neighbours, or share the neighbours' time.
    index = 0
    while index < len(times):
        if times[index] is not None:
            index += 1
            continue
        stop = index
        while stop < len(times) and times[stop] is None:
            stop += 1
        left = index - 1 if index > 0 else None
        right = stop if stop < len(times) else None
        low = times[left][1] if left is not None else 0.0
        high = times[right][0] if right is not None else low
        if high - low >= SHORTEST * (stop - index):
            spread(times, weights, index, stop, low, high)
        else:
            first = left if left is not None else index
            last = right + 1 if right is not None else stop
            start_s = times[left][0] if left is not None else 0.0
            end_s = times[right][1] if right is not None else times[left][1]
            spread(times, weights, first, last, start_s, end_s)
        index = stop

    words, previous = [], 0.0
    for token, (start, end) in zip(tokens, times):
        start = round(max(start, previous), 3)
        end = round(max(end, start + 0.001), 3)
        words.append({"w": token, "start": start, "end": end})
        previous = end
    return words, exact, extra


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("voice", nargs="?", type=Path, help="The user's recording (WAV, MP3, M4A)")
    parser.add_argument("--transcript", type=Path, help="The approved spoken text, as read in the recording")
    parser.add_argument("--recognized", type=Path, help="Word times another transcriber made, instead of hearing them")
    parser.add_argument("--model", default="small", help="faster-whisper model (default small)")
    parser.add_argument("--language", help="Language code, such as en. Default: detected")
    parser.add_argument("--out", required=True, type=Path, help="words.json for cue-sheet.py")
    args = parser.parse_args()
    if bool(args.voice) == bool(args.recognized):
        parser.error("Give the recording, or --recognized with word times already made.")
    if args.voice and not args.voice.is_file():
        parser.error(f"{args.voice}: no such recording.")

    recognized = read_recognized(args.recognized) if args.recognized else transcribe(args.voice, args.model, args.language)
    recognized = [word for word in recognized if clean(word[0])]
    if not recognized:
        sys.exit("No words were heard in the recording.")
    if not args.transcript:
        # Without the script, the words are as heard. Write the script from them, check it, then run again with it.
        words = [{"w": word, "start": round(start, 3), "end": round(end, 3)} for word, start, end in recognized]
        args.out.write_text(json.dumps(words, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("Heard: " + " ".join(word for word, _, _ in recognized), file=sys.stderr)
        print(f"Wrote {len(words)} words as heard to {args.out}. Save the checked text as spoken.txt and run again "
              "with --transcript.", file=sys.stderr)
        return 0

    tokens = [token for token in args.transcript.read_text(encoding="utf-8").split() if clean(token)]
    if not tokens:
        sys.exit("The transcript has no words.")
    words, exact, extra = align(tokens, recognized)
    args.out.write_text(json.dumps(words, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    unheard = [token for index, token in enumerate(tokens) if index not in exact]
    report = f"Timed {len(tokens)} script words to {args.out}: {len(exact)} heard as written."
    if unheard:
        report += (f" {len(unheard)} weren't, so their times come from what was heard there or from their neighbours: "
                   + " ".join(map(bare, unheard[:20])) + (" ..." if len(unheard) > 20 else "") + ".")
    if extra:
        report += " The recording also has words the script doesn't: " + " ".join(map(bare, extra[:20])) + (
            " ..." if len(extra) > 20 else "") + ". Check whether the user said something else, and fix the script."
    print(report, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
