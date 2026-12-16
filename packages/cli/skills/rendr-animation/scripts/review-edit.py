#!/usr/bin/env python3
"""Review a story cut against an edit.json using FFmpeg, ffprobe and Pillow. Never edit the input."""

import argparse
import csv
from fractions import Fraction
import json
import os
from pathlib import Path
import subprocess
import sys

try:
    from PIL import Image, ImageChops, ImageDraw, ImageStat
except ImportError:
    sys.exit("Review needs Pillow in the Python environment running this script.")


def sections(edit):
    rows = edit["timeline"]
    if not rows or type(edit["frames"]) is not int or edit["frames"] < 1:
        raise ValueError("An edit needs frames and a nonempty timeline.")
    base = rows[0]["start_frame"]
    if base not in (0, 1):
        raise ValueError("The first output frame must be 0 or 1.")
    expected = base
    for number, row in enumerate(rows, 1):
        start, stop = row["start_frame"], row["end_exclusive"]
        if type(start) is not int or type(stop) is not int or start != expected or stop <= start:
            raise ValueError(f"Gap, overlap or empty segment at row {number}. Expected frame {expected}.")
        expected = stop
    if expected - base != edit["frames"]:
        raise ValueError("Timeline length differs from the declared story frame count.")
    return base, rows


def read_map(path, count):
    # A revision can replace isolated frames, hold an exposure or reverse a shot.
    # Never derive original render ids by interpolating two source endpoints.
    if path is None:
        return None
    with path.open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    if len(rows) != count or int(rows[0]["output"]) not in (0, 1):
        raise ValueError("Frame map must cover every output frame from 0 or 1.")
    base = int(rows[0]["output"])
    for i, row in enumerate(rows):
        if int(row["output"]) != base + i or int(row["source"]) < 0:
            raise ValueError(f"Invalid frame map entry at output {base + i}.")
    return rows


def measure(movie, edit, samples):
    source = str(movie.resolve(strict=True))
    probe = subprocess.check_output([
        os.getenv("FFPROBE") or "ffprobe", "-v", "error", "-protocol_whitelist", "file",
        "-select_streams", "V:0", "-show_entries", "stream=width,height,avg_frame_rate,index",
        "-of", "json", source,
    ])
    stream = json.loads(probe)["streams"][0]
    fps = Fraction(str(edit["fps"]))
    if fps <= 0 or abs(float(fps - Fraction(stream["avg_frame_rate"]))) > 0.001:
        raise ValueError("The edit and movie frame rates disagree.")
    size = [stream["width"], stream["height"]]
    if edit.get("size", size) != size:
        raise ValueError("The movie dimensions differ from edit.json.")
    w, h = [max(1, round(240 * d / max(size))) for d in size]
    command = [
        os.getenv("FFMPEG") or "ffmpeg", "-nostdin", "-v", "error", "-xerror",
        "-protocol_whitelist", "file", "-noautorotate", "-i", source, "-map", f"0:{stream['index']}",
        "-vf", f"scale={w}:{h}:flags=area", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    images, flags, jumps = {}, [], []
    previous = previous_mean = still = None
    count = 0
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        while True:
            data = process.stdout.read(w * h * 3)
            if not data:
                break
            frame = Image.frombytes("RGB", (w, h), data)
            if count in samples:
                images[count] = frame
            gray = frame.convert("L")
            mean = ImageStat.Stat(gray).mean[0]
            dark = sum(gray.histogram()[:25]) / (w * h)
            drop = 0 if previous_mean is None else previous_mean - mean
            if mean < 60 or dark > 0.25 or drop > 40:
                flags.append({"frame": count + 1, "check": "exposure", "mean": round(mean, 1),
                              "near_black_share": round(dark, 3), "drop": round(drop, 1)})
            previous_mean = mean
            if previous is not None:
                diff = ImageStat.Stat(ImageChops.difference(previous, gray)).mean[0]
                jumps.append((round(diff, 2), count + 1))
                if diff < 0.25 and still is None:
                    still = count
                if diff >= 0.25 and still is not None:
                    if count - still + 1 >= 0.5 * fps:
                        flags.append({"frame": still, "through": count, "check": "possible hold"})
                    still = None
            previous = gray
            count += 1
    if process.returncode or count != edit["frames"]:
        raise ValueError(f"Expected {edit['frames']} frames, decoded {count}. Check the story cut and exclude cover frames.")
    if still is not None and count - still + 1 >= 0.5 * fps:
        flags.append({"frame": still, "through": count, "check": "possible hold"})
    return images, flags, [{"frame": n, "change": d} for d, n in sorted(jumps, reverse=True)[:10]]


def review(args):
    edit = json.loads(args.edit.read_text(encoding="utf-8"))
    base, rows = sections(edit)
    mapping = read_map(args.frame_map, edit["frames"])
    strips = []
    for row in rows:
        first, end = row["start_frame"] - base, row["end_exclusive"] - base
        strips.append([first - 2, first - 1, first, min(first + 1, end - 1), (first + end - 1) // 2, end - 1])
    images, flags, jumps = measure(args.movie, edit, {i for strip in strips for i in strip if i >= 0})
    w, h = images[0].size
    cell = max(w, 96) + 6
    report = {"numbering": "one-based output frames", "edit_origin": base, "frames": edit["frames"],
              "review_flags": flags, "largest_changes": jumps, "segments": []}
    args.out.mkdir(parents=True, exist_ok=False)
    for offset in range(0, len(rows), 8):
        page = strips[offset:offset + 8]
        sheet = Image.new("RGB", (6 * cell, len(page) * (h + 44)), "#16191d")
        draw = ImageDraw.Draw(sheet)
        for j, strip in enumerate(page):
            y = j * (h + 44)
            index = offset + j
            sample = []
            for k, n in enumerate(strip):
                if n < 0:
                    continue
                x = cell * k + 3
                label = ["prev -2", "prev -1", "IN", "next", "middle", "OUT"][k]
                draw.text((x, y + 2), f"{index + 1:02} {label}", fill="#ffb75d" if k == 2 else "#dddddd")
                sheet.paste(images[n], (x, y + 18))
                source = int(mapping[n]["source"]) if mapping else None
                text = f"F{n + 1}" + (f" / S{source}" if source is not None else "")
                draw.text((x, y + h + 20), text, fill="white")
                sample.append({"frame": n + 1, "source": source, "folder": mapping[n].get("folder") if mapping else None})
            report["segments"].append({"segment": index + 1, "samples": sample})
        sheet.save(args.out / f"cuts-{offset // 8 + 1:02}.jpg", quality=94)
    (args.out / "review.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"segments": len(rows), "frames": edit["frames"], "flags_to_review": len(flags), "folder": str(args.out)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", type=Path)
    parser.add_argument("edit", type=Path)
    parser.add_argument("--frame-map", type=Path, help="Optional output,source,folder CSV")
    parser.add_argument("--out", required=True, type=Path, help="New review folder")
    try:
        review(parser.parse_args())
    except (OSError, ValueError, KeyError, IndexError, TypeError, ZeroDivisionError, subprocess.CalledProcessError) as error:
        sys.exit(f"Review failed: {error}")
