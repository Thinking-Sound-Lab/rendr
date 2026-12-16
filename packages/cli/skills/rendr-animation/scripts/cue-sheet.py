#!/usr/bin/env python3
"""Map aligned speech and sound transients onto the output clock. All output frames start at one."""

import argparse
from fractions import Fraction
import json
import math
from pathlib import Path
import sys
import wave


def peak_offset(path):
    # For short effects with a distinct attack. Allow a manually spotted transient instead.
    with wave.open(str(path), "rb") as wav:
        if wav.getsampwidth() != 2 or wav.getcomptype() != "NONE":
            raise ValueError(f"{path}: use 16-bit PCM WAV or specify peak_seconds.")
        best, offset, count = 0, 0, 0
        while True:
            data = wav.readframes(8192)
            if not data:
                break
            for i in range(0, len(data), 2):
                value = abs(int.from_bytes(data[i:i + 2], "little", signed=True))
                if value > best:
                    best, offset = value, count
                count += 1
        if not best:
            raise ValueError(f"{path}: silent effect.")
        return (offset // wav.getnchannels()) / wav.getframerate()


def spoken_lines(transcript, words):
    """Use original line breaks and measured word boundaries, even with split contractions."""
    def clean(text):
        return "".join(c for c in text.casefold() if c.isalnum())

    expected = clean(transcript)
    if not expected or expected != "".join(clean(word["w"]) for word in words):
        raise ValueError("Spoken text differs from the approved transcript. Check the alignment before captioning.")
    lines = []
    cursor = 0
    previous_end = 0
    for number, text in enumerate(transcript.splitlines(), 1):
        remaining = len(clean(text))
        if not remaining:
            continue
        first = words[cursor]
        while remaining > 0:
            last = words[cursor]
            remaining -= len(clean(last["w"]))
            cursor += 1
        if remaining < 0:
            raise ValueError(f"Line {number} ends inside an aligned word. Check the line break.")
        start, end = first["start"], last["end"]
        lines.append({"line": number, "text": text.strip(), "start": start, "end": end,
                      "duration_seconds": round(end - start, 4),
                      "gap_before_seconds": round(start - previous_end, 4)})
        previous_end = end
    return lines


def build(args):
    rate = Fraction(args.fps)
    if rate <= 0 or args.frames < 1:
        raise ValueError("Set a positive rate and frame count.")
    duration = float(args.frames / rate)
    result = {"fps": str(rate), "frames": args.frames, "words": [], "events": []}
    if args.words:
        data = json.loads(args.words.read_text(encoding="utf-8"))
        words = data["words"] if isinstance(data, dict) else data
        last = 0
        for index, item in enumerate(words, 1):
            word, start, end = (item["w"], item["start"], item["end"]) if isinstance(item, dict) else item
            if not str(word).strip() or not 0 <= last <= start < end <= duration + 1e-6:
                raise ValueError(f"Word {index}: inspect overlapping, empty or out-of-range alignment.")
            first = math.floor(Fraction(str(start)) * rate) + 1
            final = min(args.frames, math.ceil(Fraction(str(end)) * rate))
            result["words"].append({"index": index, "w": word, "start": start, "end": end,
                                    "first": first, "last": final})
            last = end
        if not words:
            raise ValueError("Empty word file.")
    if args.transcript:
        result["lines"] = spoken_lines(args.transcript.read_text(encoding="utf-8"), result["words"])
    if args.events:
        for event in json.loads(args.events.read_text(encoding="utf-8")):
            frame = event["frame"]
            if type(frame) is not int or not 1 <= frame <= args.frames:
                raise ValueError(f"Contact frame {frame} is outside the story.")
            peak = event.get("peak_seconds")
            if peak is None:
                peak = peak_offset(args.events.parent / event["wav"])
            if not math.isfinite(peak) or peak < 0:
                raise ValueError("The transient offset must be nonnegative.")
            contact = float((frame - 1) / rate)
            result["events"].append({"name": event["name"], "frame": frame, "contact_seconds": contact,
                                     "clip_start_seconds": max(0, contact - peak),
                                     "trim_head_seconds": max(0, peak - contact)})
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--words", type=Path)
    parser.add_argument("--transcript", type=Path, help="Check spoken text and report line timings and gaps")
    parser.add_argument("--events", type=Path, help="JSON array of name, frame and either wav or peak_seconds")
    parser.add_argument("--frames", required=True, type=int)
    parser.add_argument("--fps", required=True)
    args = parser.parse_args()
    if not (args.words or args.events) or (args.transcript and not args.words):
        parser.error("Supply --words or --events. Transcript checks require --words.")
    try:
        print(json.dumps(build(args), indent=2, ensure_ascii=False))
    except (OSError, EOFError, KeyError, TypeError, ValueError, ZeroDivisionError, wave.Error) as error:
        sys.exit(f"Cue sheet failed: {error}")
