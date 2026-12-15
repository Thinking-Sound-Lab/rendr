#!/usr/bin/env python3
"""Decode an exported movie and check it against optional delivery requirements."""

import argparse
from fractions import Fraction
import json
import math
import os
from pathlib import Path
import subprocess
import sys


def run(command):
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if result.returncode or result.stderr.strip():
        raise ValueError(result.stderr.strip()[-2000:] or f"{command[0]} failed")
    return result.stdout


def audio_digest(path):
    return run([
        os.getenv("FFMPEG") or "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file",
        "-i", str(path), "-map", "0:a", "-c", "copy", "-f", "hash", "-hash", "sha256", "-",
    ]).strip()


def verify(args):
    path = args.file.resolve(strict=True)
    if not path.is_file():
        raise ValueError("Expected a local video file.")
    streams = json.loads(run([
        os.getenv("FFPROBE") or "ffprobe", "-v", "error", "-protocol_whitelist", "file",
        "-show_streams", "-of", "json", str(path),
    ]))["streams"]
    videos = [s for s in streams if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")]
    audio = [s for s in streams if s["codec_type"] == "audio"]
    if not videos:
        raise ValueError("No video stream found.")
    video = videos[0]
    fps = Fraction(video["avg_frame_rate"])
    if fps <= 0:
        raise ValueError("Invalid average frame rate.")
    # Count actual decoded frames with timestamp passthrough, including the final frame.
    progress = run([
        os.getenv("FFMPEG") or "ffmpeg", "-nostdin", "-v", "error", "-xerror",
        "-protocol_whitelist", "file", "-i", str(path), "-map", f"0:{video['index']}",
        "-map", "0:a?", "-fps_mode", "passthrough", "-progress", "pipe:1", "-nostats", "-f", "null", "-",
    ])
    fields = dict(line.split("=", 1) for line in progress.splitlines() if "=" in line)
    frames = int(fields["frame"])
    if fields.get("progress") != "end" or frames <= 0:
        raise ValueError("Full video decode did not complete.")
    duration = float(video.get("duration", frames / fps))
    width, height = video["width"], video["height"]
    errors = []
    if args.frames is not None and args.frames != frames:
        errors.append(f"Expected {args.frames} frames, decoded {frames}.")
    if args.size and args.size != f"{width}x{height}":
        errors.append(f"Expected {args.size}, found {width}x{height}.")
    if args.fps and abs(float(fps - Fraction(args.fps))) > 0.001:
        errors.append(f"Expected {args.fps} fps, found {fps}.")
    if args.duration is not None and (not math.isfinite(args.duration) or abs(duration - args.duration) > float(1 / fps) + 1e-6):
        errors.append(f"Duration differs from {args.duration}s by more than one frame.")
    if args.audio == "required" and not audio:
        errors.append("Expected an audio stream.")
    if args.audio == "none" and audio:
        errors.append("Expected a silent export with no audio streams.")
    comparison = None
    if args.master is not None:
        reference = args.master.resolve(strict=True)
        if reference == path:
            raise ValueError("Supply a separate story master.")
        source = verify(argparse.Namespace(file=reference, frames=None, size=None, fps=None,
                                           duration=None, audio=args.audio, master=None))
        errors.extend(source["errors"])
        if [width, height, str(fps)] != [source["width"], source["height"], source["fps"]]:
            errors.append("Dimensions or average frame rate differ from the story master.")
        if frames != source["frames"] + args.tail_frames:
            errors.append("Output frame count differs from the master plus the requested tail.")
        if source["audio_channels"] != [a.get("channels") for a in audio]:
            errors.append("Audio channel counts differ from the story master.")
        same = audio_digest(reference) == audio_digest(path) if audio and source["audio_channels"] else None
        if same is False:
            errors.append("Encoded audio differs from the story master.")
        comparison = {"master_frames": source["frames"], "added_frames": frames - source["frames"],
                      "encoded_audio_matches": same}
    return {
        "ok": not errors, "comparison": comparison, "file": str(path), "frames": frames, "fps": str(fps),
        "width": width, "height": height, "duration_seconds": duration,
        "audio_channels": [s.get("channels") for s in audio], "errors": errors,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--size", help="Expected stored dimensions, e.g. 1080x1920")
    parser.add_argument("--frames", type=int)
    parser.add_argument("--fps", help="Expected rate, e.g. 24 or 30000/1001")
    parser.add_argument("--duration", type=float, help="Expected video seconds, tolerance one frame")
    parser.add_argument("--audio", choices=["required", "none", "optional"], default="optional")
    parser.add_argument("--master", type=Path, help="Compare stream-copied audio and timing to this story cut")
    parser.add_argument("--tail-frames", type=int, default=0, help="Expected extra frames after the master")
    args = parser.parse_args()
    if args.tail_frames < 0 or (args.tail_frames and not args.master):
        parser.error("Use a nonnegative --tail-frames with --master.")
    try:
        report = verify(args)
    except (OSError, ValueError, KeyError, ZeroDivisionError) as error:
        report = {"ok": False, "errors": [str(error)]}
    print(json.dumps(report, indent=2))
    sys.exit(0 if report["ok"] else 1)
