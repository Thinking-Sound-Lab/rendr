#!/usr/bin/env python3
"""Build, preview and render a production's scene with the Blender on this computer, for a film the user chose to
make there. Each step is a fresh headless Blender with factory settings, no add-ons and no scripts saved in the scene,
as on a rendr project machine, so the skill's scripts work the same way. Nothing is charged, but the computer is busy
while Blender runs.

  check                                   where Blender is, its version, Cycles' GPU and whether MPFB is installed
  init SCENE                              save a new scene (Blender's default one)
  exec SCENE --script S [--out NEW]       run bpy script S on the scene, then save it (to NEW if given)
  exec SCENE --script S --no-save         run a check that changes nothing, such as validate-scene.py
  still SCENE --out PNG [--frame N]       render one frame, Cycles at most 128 samples. The scene is not changed
  render SCENE --out DIR [--frames A-B]   render frames into DIR as the cloud names them, skipping frames already there,
                                          and say how long each took at the scene's full quality

Exit 0 done, 1 failed, 2 wrong usage. With --log, Blender's full output and the step's last line go to that file.
Stopping the helper (Ctrl-C, or SIGTERM to its process) stops its Blender too."""

import argparse
import glob
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile

MAC_BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
PREVIEW_SAMPLES = 128
# Blender's line after each frame it saves: "Time: 00:12.34 (Saving: 00:00.05)", hours first past an hour.
FRAME_TIME = re.compile(r"^\s*Time: (?:(\d+):)?(\d+):(\d+(?:\.\d+)?)")
# What stops the helper from outside: a shell tool's timeout or an agent's kill sends SIGTERM, a closed terminal SIGHUP.
STOP_SIGNALS = [getattr(signal, name) for name in ("SIGTERM", "SIGHUP") if hasattr(signal, name)]

# Shared by the steps that render: use the computer's GPU when Cycles finds one, and name files the scene uses that
# aren't on this computer, since they render pink or not at all. Factory settings start with no GPU chosen.
COMMON = r'''
import json
import os
import sys

import bpy

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
scene = bpy.context.scene
render = scene.render


def use_gpu():
    if render.engine != "CYCLES":
        return  # Eevee and Workbench draw with the GPU Blender opened.
    import _cycles
    if not getattr(_cycles, "with_openimagedenoise", True):
        # Some Linux packages of Blender leave the denoiser out; blender.org's builds have it.
        if scene.cycles.use_denoising or scene.cycles.use_preview_denoising:
            print("rendr: this Blender has no OpenImageDenoise, so it renders without denoising.", flush=True)
        scene.cycles.use_denoising = scene.cycles.use_preview_denoising = False
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "METAL", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue  # Not offered by this Blender on this system.
        (prefs.refresh_devices if hasattr(prefs, "refresh_devices") else prefs.get_devices)()
        if any(device.type == kind for device in prefs.devices):
            for device in prefs.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            print(f"RENDR_LOCAL_DEVICE {kind}", flush=True)
            return
    prefs.compute_device_type = "NONE"
    scene.cycles.device = "CPU"
    print("RENDR_LOCAL_DEVICE CPU", flush=True)
    print("rendr: Cycles found no GPU on this computer, so it renders on the CPU, which is slower.", flush=True)


def report_missing():
    folder = os.path.dirname(os.path.realpath(bpy.data.filepath))
    used = [image for image in bpy.data.images if image.source in {"FILE", "SEQUENCE", "MOVIE"}]
    for items in (bpy.data.libraries, bpy.data.sounds, bpy.data.fonts, bpy.data.volumes, bpy.data.movieclips,
                  bpy.data.cache_files):
        used += list(items)
    missing = set()
    for item in used:
        path = item.filepath
        if not path or path == "<builtin>" or getattr(item, "packed_file", None):
            continue
        base = None if isinstance(item, bpy.types.Library) else item.library
        if not os.path.exists(bpy.path.abspath(path, library=base)):
            missing.add(path)
    if missing:
        names = sorted(missing)
        more = f" and {len(names) - 20} more" if len(names) > 20 else ""
        print("rendr: the scene uses files that aren't on this computer, so they're missing from the render: "
              + ", ".join(names[:20]) + more, flush=True)


def as_frames():
    """Frames, never a video: the edit is made from them, and a stopped render keeps the frames it finished."""
    settings = render.image_settings
    video = settings.media_type == "VIDEO" if hasattr(settings, "media_type") else settings.file_format in {
        "FFMPEG", "AVI_JPEG", "AVI_RAW"}
    if video:
        deep = settings.color_depth not in ("8", "")
        if hasattr(settings, "media_type"):
            settings.media_type = "IMAGE"
        settings.file_format = "PNG"
        settings.color_depth = "16" if deep else "8"
'''

SAVE = r'''
import os
import bpy
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
print("RENDR_LOCAL_SAVED " + os.environ["RENDR_SAVE"], flush=True)
'''

# Runs the agent's script, then saves, as a project machine does: a SystemExit(0) still saves, any other error doesn't.
EXEC = r'''
import os
import runpy
import bpy
try:
    runpy.run_path(os.environ["RENDR_SCRIPT"], run_name="__main__")
except SystemExit as error:
    if error.code not in (None, 0):
        raise
if os.environ.get("RENDR_SAVE"):
    bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
    print("RENDR_LOCAL_SAVED " + os.environ["RENDR_SAVE"], flush=True)
'''

STILL = COMMON + r'''
path, frame, samples = ARGS
report_missing()
use_gpu()
if render.engine == "CYCLES":
    scene.cycles.samples = min(scene.cycles.samples, int(samples))
if frame != "-":
    scene.frame_set(int(frame))
if hasattr(render.image_settings, "media_type"):
    render.image_settings.media_type = "IMAGE"
render.image_settings.file_format = "PNG"
render.use_file_extension = False
render.filepath = path
bpy.ops.render.render(write_still=True)
print("RENDR_LOCAL_STILL " + path, flush=True)
'''

RENDER = COMMON + r'''
folder, first, last = ARGS
start = scene.frame_start if first == "-" else int(first)
end = scene.frame_end if last == "-" else int(last)
report_missing()
use_gpu()
as_frames()
render.use_file_extension = True
render.filepath = folder + "/"
# Skip frames already in the folder, so running the same command again carries on where a stopped render left off.
render.use_overwrite = False
render.use_placeholder = True
scene.frame_start, scene.frame_end = start, end
expected = [render.frame_path(frame=frame) for frame in range(start, end + 1, scene.frame_step)]
print("RENDR_LOCAL_EXPECT " + json.dumps(expected), flush=True)
bpy.ops.render.render(animation=True)
'''

CHECK = COMMON + r'''
import addon_utils
render.engine = "CYCLES"  # The factory scene uses Eevee, which use_gpu leaves alone; this asks Cycles.
use_gpu()
mpfb = any("mpfb" in module.__name__ for module in addon_utils.modules())
print("RENDR_LOCAL_CHECK " + json.dumps({"version": bpy.app.version_string, "mpfb": mpfb}), flush=True)
'''


def find_blender():
    """RENDR_BLENDER, else the usual install on a Mac or Windows, else blender on PATH."""
    named = os.environ.get("RENDR_BLENDER")
    if named:
        if not os.path.exists(named) and not shutil.which(named):
            raise SystemExit(f"RENDR_BLENDER is {named}, which isn't there. Set it to Blender's executable.")
        return named
    if os.path.exists(MAC_BLENDER):
        return MAC_BLENDER
    windows = sorted(glob.glob(r"C:\Program Files\Blender Foundation\Blender*\blender.exe"))
    if windows:
        return windows[-1]
    found = shutil.which("blender")
    if found:
        return found
    raise SystemExit("Blender isn't installed on this computer, or isn't where rendr looks. Ask the user to install it "
                     "from blender.org or set RENDR_BLENDER to its executable, or build the film in rendr's cloud.")


def say(text, log=None, error=False):
    """The step's last line: printed, and added to the log, which an agent watches while a render runs unattended."""
    print(text, file=sys.stderr if error else sys.stdout, flush=True)
    if log:
        with open(log, "a", encoding="utf-8") as file:
            file.write(text + "\n")


def stop_on_signals():
    """Makes SIGTERM and SIGHUP stop the helper as Ctrl-C does, so the Blender it started stops with it."""
    def interrupt(signum, frame):
        raise KeyboardInterrupt
    for signum in STOP_SIGNALS:
        signal.signal(signum, interrupt)


def stop(process):
    """Stops Blender and waits until it has, so nothing keeps the computer busy once the helper ends."""
    for signum in (signal.SIGINT, *STOP_SIGNALS):
        signal.signal(signum, signal.SIG_IGN)
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=20)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


def blender(blend, code, args=(), env=None, log=None, quiet=(), times=None):
    """Runs one headless Blender with the given Python. Prints what matters, not each render sample. Returns its
    exit code and the RENDR_LOCAL_ lines it printed; a script's own lines, such as RENDR_SCENE_CHECK, are shown.
    Each saved frame's time in seconds goes into `times`, when given."""
    with tempfile.TemporaryDirectory(prefix="rendr-blender-") as folder:
        script = os.path.join(folder, "step.py")
        Path(script).write_text(code, encoding="utf-8")
        command = [find_blender(), "-b", "--factory-startup", "-noaudio", "--disable-autoexec"]
        if blend:
            command.append(str(blend))
        command += ["--python-exit-code", "3", "--python", script]
        if args:
            command += ["--", *map(str, args)]
        marks, tail, process = {}, [], None
        # Line by line, so an agent watching the log of a render running unattended sees it as it happens.
        log_file = open(log, "a", encoding="utf-8", buffering=1) if log else None
        try:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                       errors="replace", env={**os.environ, **(env or {})})
            for line in process.stdout:
                if log_file:
                    log_file.write(line)
                line = line.rstrip("\n")
                if line.startswith("RENDR_LOCAL_"):
                    name, _, value = line.partition(" ")
                    marks[name] = value
                    continue
                tail = (tail + [line])[-40:]
                timed = FRAME_TIME.match(line) if times is not None else None
                if timed:
                    hours, minutes, seconds = timed.groups()
                    times.append(int(hours or 0) * 3600 + int(minutes) * 60 + float(seconds))
                # Render progress and Blender's banner are noise for an agent; everything else is shown.
                if line and not line.startswith(("Fra:", "Blender ", "Read blend:", "Read prefs:", "Blender quit",
                                                 *quiet)):
                    print(line, flush=True)
            code = process.wait()
        except KeyboardInterrupt:
            stop(process)
            if log_file:
                log_file.write("Stopped. Run the same command again to carry on.\n")
            raise SystemExit("Stopped. Run the same command again to carry on.")
        finally:
            if log_file:
                log_file.close()
        return code, marks


def scene_path(value, must_exist=True):
    path = Path(value).expanduser().resolve()
    if path.suffix != ".blend":
        raise SystemExit(f"{value}: give the scene's .blend file.")
    if must_exist and not path.is_file():
        raise SystemExit(f"{value}: no such scene. Make one with init, or check the path.")
    return path


def frame_range(value):
    if not value:
        return "-", "-"
    first, _, last = value.partition("-")
    if not (first.isdigit() and last.isdigit()) or int(last) < int(first):
        raise SystemExit("Give --frames as first-last, such as 1-48.")
    return first, last


def failed(code, what, log=None):
    say(f"{what} failed (Blender exited {code}). The lines above say why.", log, error=True)
    return 1


def took(times):
    """How long the frames rendered this time took, for estimating the rest, or nothing when none rendered."""
    if not times:
        return ""
    if len(times) == 1:
        return f" The frame took {times[0]:.1f} s."
    average = sum(times) / len(times)
    return f" The {len(times)} frames rendered now took {average:.1f} s each on average, {max(times):.1f} s at most."


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    steps = parser.add_subparsers(dest="step", required=True)
    steps.add_parser("check")
    init = steps.add_parser("init")
    init.add_argument("scene")
    run = steps.add_parser("exec")
    run.add_argument("scene")
    run.add_argument("--script", required=True)
    save = run.add_mutually_exclusive_group()
    save.add_argument("--out", help="Save the result here and leave SCENE as it was")
    save.add_argument("--no-save", action="store_true", help="Run a check that changes nothing")
    still = steps.add_parser("still")
    still.add_argument("scene")
    still.add_argument("--out", required=True)
    still.add_argument("--frame", type=int)
    frames = steps.add_parser("render")
    frames.add_argument("scene")
    frames.add_argument("--out", required=True)
    frames.add_argument("--frames")
    for step in (init, run, still, frames):
        step.add_argument("--log", help="Append Blender's full output to this file")
    args = parser.parse_args()
    log = getattr(args, "log", None)
    stop_on_signals()

    if args.step == "check":
        code, marks = blender(None, CHECK)
        if code or "RENDR_LOCAL_CHECK" not in marks:
            return failed(code, "The check")
        found = json.loads(marks["RENDR_LOCAL_CHECK"])
        device = marks.get("RENDR_LOCAL_DEVICE", "CPU")
        print(f"Blender {found['version']} at {find_blender()}")
        print(f"Cycles renders on: {device if device != 'CPU' else 'the CPU (no GPU found, so slower)'}")
        print("MPFB (human characters): " + ("installed" if found["mpfb"] else "not installed"))
        return 0

    if args.step == "init":
        scene = scene_path(args.scene, must_exist=False)
        if scene.exists():
            raise SystemExit(f"{scene} already exists. Build on it with exec, or choose a new name.")
        scene.parent.mkdir(parents=True, exist_ok=True)
        code, marks = blender(None, SAVE, env={"RENDR_SAVE": str(scene)}, log=log)
        if code or "RENDR_LOCAL_SAVED" not in marks:
            return failed(code, "init", log)
        say(f"Saved {scene}", log)
        return 0

    if args.step == "exec":
        scene = scene_path(args.scene)
        script = Path(args.script).expanduser().resolve()
        if not script.is_file():
            raise SystemExit(f"{args.script}: no such script.")
        out = None if args.no_save else scene_path(args.out, must_exist=False) if args.out else scene
        if out and out != scene and out.exists():
            raise SystemExit(f"{out} already exists. Save each version under a new name.")
        if out:
            out.parent.mkdir(parents=True, exist_ok=True)
        env = {"RENDR_SCRIPT": str(script), "RENDR_SAVE": str(out) if out else ""}
        code, marks = blender(scene, EXEC, env=env, log=log)
        if code:
            say(f"The script failed (Blender exited {code}), so the scene wasn't saved. The lines above say why.", log,
                error=True)
            return 1
        say(f"Saved {out}" if out else "Ran the script. The scene wasn't saved.", log)
        return 0

    if args.step == "still":
        scene = scene_path(args.scene)
        out = Path(args.out).expanduser().resolve()
        if out.suffix.lower() != ".png":
            raise SystemExit("Give --out a .png path.")
        out.parent.mkdir(parents=True, exist_ok=True)
        frame = "-" if args.frame is None else args.frame
        code, marks = blender(scene, STILL, [out, frame, PREVIEW_SAMPLES], log=log)
        if code or not out.is_file():
            return failed(code, "The preview", log)
        say(f"Preview: {out}", log)
        return 0

    scene = scene_path(args.scene)
    first, last = frame_range(args.frames)
    folder = Path(args.out).expanduser().resolve()
    folder.mkdir(parents=True, exist_ok=True)
    # A render stopped mid-frame leaves that frame's empty placeholder; take it away so it renders again.
    for leftover in folder.iterdir():
        if leftover.is_file() and leftover.stat().st_size == 0:
            leftover.unlink()
    # A long render would print two lines a frame; the summary below counts them instead, and says how long they took.
    times = []
    code, marks = blender(scene, RENDER, [folder, first, last], log=log,
                          quiet=("Saved:", "Time:", "skipping existing frame"), times=times)
    expected = json.loads(marks.get("RENDR_LOCAL_EXPECT", "[]"))
    done = [path for path in expected if os.path.isfile(path) and os.path.getsize(path) > 0]
    missing = [os.path.basename(path) for path in expected if path not in done]
    if code or not expected or missing:
        names = ", ".join(missing[:10]) + (f" and {len(missing) - 10} more" if len(missing) > 10 else "")
        say(f"Rendered {len(done)} of {len(expected)} frames in {folder}." + (f" Missing: {names}." if missing else "")
            + took(times), log, error=True)
        return failed(code, "The render", log) if code else 1
    say(f"Rendered {len(done)} of {len(expected)} frames in {folder}." + took(times), log)
    return 0


if __name__ == "__main__":
    sys.exit(main())
