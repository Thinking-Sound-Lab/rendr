"""Join a Crimson Studio edit with FFmpeg: shots in order, transparent graphics over them, narration, examples and music."""

import argparse
import json
import re
import subprocess as sp
import tempfile
from pathlib import Path

FPS, RATE = 30, 48000
TAGS = ["-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709"]
# A live room falls to near-black, skin stays warm, and the edges close in.
STUDIO = (
    "curves=all='0/0 0.25/0.11 0.5/0.42 0.8/0.8 1/0.98',eq=saturation=1.04:contrast=1.03,"
    "colorbalance=rm=.03:bm=-.03,vignette=PI/4.2"
)


def run(cmd):
    done = sp.run(["ffmpeg", "-nostdin", "-hide_banner", "-y", *map(str, cmd)], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit("FFmpeg failed:\n" + done.stderr[-900:])
    return done.stderr


def streams(file):
    out = sp.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(file)], capture_output=True, text=True)
    if out.returncode:
        raise SystemExit(f"Can't read {file}")
    return out.stdout.split()


def checked(edit, folder):
    """The edit with whole paths, or what is wrong with it."""
    wrong = []

    def path(item, name):
        file = Path(item.get("file", "")).expanduser()
        file = file if file.is_absolute() else folder / file
        if not file.is_file():
            wrong.append(f"{name}: no file at {file}")
        item["file"] = file

    if not edit.get("shots"):
        raise SystemExit("The edit has no shots")
    for i, shot in enumerate(edit["shots"], 1):
        path(shot, f"shot {i}")
        if "under" in shot:
            path(shot["under"], f"shot {i}, under")
        if not isinstance(shot.get("frames"), int) or shot["frames"] < 1:
            wrong.append(f"shot {i}: frames must be a whole number")
        zoom = shot.get("zoom", [1, 1])
        if shot.get("speed", 1) <= 0 or shot.get("from", 0) < 0 or len(zoom) != 2 or min(zoom) < 1:
            wrong.append(f"shot {i}: wrong speed, from or zoom")
    length = sum(shot["frames"] for shot in edit["shots"] if isinstance(shot.get("frames"), int))
    for i, layer in enumerate(edit.get("layers", []), 1):
        path(layer, f"layer {i}")
        if not 0 <= layer.get("at", -1) < length:
            wrong.append(f"layer {i}: at must be a frame from 0 to {length - 1}")
    if edit.get("music"):
        path(edit["music"], "music")
    if wrong:
        raise SystemExit("Fix the edit first:\n  " + "\n  ".join(wrong))
    return length


def picture(shot, out, height):
    width, n = height * 9 // 16, shot["frames"]
    speed, start = shot.get("speed", 1), shot.get("from", 0)
    first, last = shot.get("zoom", [1, 1])
    x, y = shot.get("eyes", [0.5, 0.33])
    ease = shot.get("ease", n)
    # Drawn at twice the size, since zoompan moves in whole pixels.
    zoom = f"{last}+({first}-{last})*pow(max(0,1-on/{ease}),{2.9 if 'ease' in shot else 1})"
    chain = [
        f"setpts=(PTS-STARTPTS)/{speed}",
        f"fps={FPS}",
        f"scale={width * 2}:{height * 2}:force_original_aspect_ratio=increase:flags=lanczos",
        f"crop={width * 2}:{height * 2}",
        "setsar=1",
        f"tpad=stop_mode=clone:stop_duration={n / FPS}",
    ]
    if shot.get("grade") == "studio":
        chain.append(STUDIO)
    chain.append(f"zoompan=z='{zoom}':x='clip(iw*{x}-iw/zoom/2,0,iw-iw/zoom)':y='clip(ih*{y}-ih/zoom*.31,0,ih-ih/zoom)':d=1:s={width}x{height}:fps={FPS}")
    run(["-ss", start, "-t", n / FPS * speed + 0.3, "-i", shot["file"], "-an", "-vf", ",".join(chain), "-frames:v", n,
         "-c:v", "libx264", "-preset", "veryfast", "-crf", 10, "-pix_fmt", "yuv420p", *TAGS, out])


def sound(shot, out):
    """This shot's sound at exactly its length, with fades short enough not to be heard."""
    length = shot["frames"] / FPS
    source = shot.get("under", shot)
    if shot.get("sound") is False or "audio" not in streams(source["file"]):
        run(["-f", "lavfi", "-i", f"anullsrc=r={RATE}:cl=stereo", "-t", length, "-c:a", "pcm_f32le", out])
        return
    speed, start = source.get("speed", shot.get("speed", 1)), source.get("from", 0)
    chain = f"atempo={speed},aresample={RATE},apad,atrim=0:{length},afade=t=in:d=0.006,afade=t=out:st={max(0, length - 0.012)}:d=0.012"
    run(["-ss", start, "-t", length * speed + 0.2, "-i", source["file"], "-vn", "-ac", 2, "-af", chain, "-c:a", "pcm_f32le", out])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("edit", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--draft", action="store_true", help="Half size and quick")
    a = p.parse_args()
    if a.output.exists():
        p.error("Choose an unused output path")
    edit = json.loads(a.edit.read_text(encoding="utf-8"))
    length = checked(edit, a.edit.resolve().parent)
    height = 960 if a.draft else 1920
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for kind, make in (("mp4", lambda s, o: picture(s, o, height)), ("wav", sound)):
            for i, shot in enumerate(edit["shots"]):
                make(shot, tmp / f"{i:03}.{kind}")
            names = "".join(f"file '{i:03}.{kind}'\n" for i in range(len(edit["shots"])))
            (tmp / f"{kind}.txt").write_text(names)
            run(["-f", "concat", "-i", tmp / f"{kind}.txt", "-c", "copy", tmp / f"all.{kind}"])
        # Picture: every graphic over the shots, from its own first frame.
        inputs, graph, last = ["-i", tmp / "all.mp4"], [], "0:v"
        for i, layer in enumerate(edit.get("layers", []), 1):
            inputs += ["-i", layer["file"]]
            graph.append(f"[{i}:v]scale=-2:{height},setpts=PTS-STARTPTS+{layer['at']}/{FPS}/TB[g{i}];[{last}][g{i}]overlay=eof_action=pass:format=yuv444[v{i}]")
            last = f"v{i}"
        graph.append(f"[{last}]format=yuv420p[v]")
        run([*inputs, "-filter_complex", ";".join(graph), "-map", "[v]", "-frames:v", length, "-c:v", "libx264",
             "-preset", "veryfast" if a.draft else "slow", "-crf", 20 if a.draft else 14, *TAGS, tmp / "picture.mp4"])
        # Sound: music under the words, then the whole mix at one loudness.
        seconds, music = length / FPS, edit.get("music")
        inputs, graph = ["-i", tmp / "all.wav"], "[0:a]anull[m]"
        if music:
            inputs += ["-ss", music.get("from", 0), "-i", music["file"]]
            graph = (f"[0:a]asplit[a][key];[1:a]aresample={RATE},apad,atrim=0:{seconds},volume={music.get('db', -20)}dB,"
                     f"afade=t=out:st={max(0, seconds - 0.6)}:d=0.6[b];[b][key]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=350[d];"
                     "[a][d]amix=inputs=2:duration=first:normalize=0[m]")
        run([*inputs, "-filter_complex", graph, "-map", "[m]", "-c:a", "pcm_f32le", tmp / "mix.wav"])
        report = run(["-i", tmp / "mix.wav", "-af", "ebur128", "-f", "null", "-"])
        heard = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", report)[-1])
        gain = edit.get("lufs", -17) - heard if heard > -69 else 0  # -70 is silence
        run(["-i", tmp / "picture.mp4", "-i", tmp / "mix.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af",
             f"volume={gain:.2f}dB,aresample=192000,alimiter=limit=0.84:level=disabled,aresample={RATE}",
             "-c:a", "aac", "-b:a", "256k", "-t", seconds, "-movflags", "+faststart", a.output])
    print(f"{a.output}: {length} frames, {seconds:.2f} s, {'no sound' if heard <= -69 else f'{heard + gain:.1f} LUFS'}")


if __name__ == "__main__":
    main()
