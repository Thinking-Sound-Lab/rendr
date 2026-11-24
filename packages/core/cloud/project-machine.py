"""Does each step rendr records for this machine: init, exec, preview and render, one at a time."""
import collections
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request

project_url = sys.argv[1]
WORK = "/scratch/project"
SCENE = os.path.join(WORK, "scene.blend")  # As storage has it: only a saved step replaces it.
# Each step's Blender opens STEP/scene.blend, not SCENE, so a script saving it can't change SCENE. Caches a step bakes
# next to it (//blendcache_scene/, geometry-nodes bakes) stay in STEP for the next steps on this machine.
STEP = os.path.join(WORK, "step")
MACHINE_ENV = "/etc/rendr/machine.env"  # The image's idle and max-hours limits.
HELPER = os.path.join(WORK, "render-blender.py")
BUSY = "/run/rendr-busy"
LOG = "/var/log/rendr-project.log"
PREVIEW_SAMPLES = 128
# Tests only: stop after this long without a step. A machine is switched off by the image's idle timer.
EXIT_IDLE = float(os.environ.get("RENDR_EXIT_IDLE_SECONDS", "0"))
os.makedirs(WORK, exist_ok=True)

SAVER = """
import os
import bpy
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
"""

# Runs the agent's script, then saves. A SystemExit(0) still saves; any other error does not. Files the
# script loaded from disk (an HDRI it downloaded, a texture) are packed in first, so a later machine has them.
WRAPPER = """
import os
import runpy
import bpy
try:
    runpy.run_path(os.environ["RENDR_SCRIPT"], run_name="__main__")
except SystemExit as error:
    if error.code not in (None, 0):
        raise
packs = [("files", bpy.ops.file.pack_all)]
if bpy.data.libraries:
    packs.append(("linked .blend files", bpy.ops.file.pack_libraries))
for name, pack in packs:
    try:
        pack()
    except RuntimeError as error:
        print(f"rendr: couldn't pack all of the scene's {name} into it: {error}")
unpacked = [image.filepath for image in bpy.data.images if image.source in {"FILE", "SEQUENCE", "MOVIE"} and image.filepath and not image.packed_file]
if unpacked:
    print("rendr: these images aren't in the saved scene, so later steps won't find them: " + ", ".join(unpacked))
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
"""


def request(method, key, data=None, into=None, headers=None):
    """Returns the body (None with `into`) and the response's headers. Retries what storage may answer next time."""
    for attempt in range(6):
        try:
            req = urllib.request.Request(f"{project_url}/{key}", data=data, method=method, headers=headers or {})
            with urllib.request.urlopen(req, timeout=300) as response:
                if into is None:
                    return response.read(), response.headers
                with open(into, "wb") as file:
                    shutil.copyfileobj(response, file)
                return None, response.headers
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 5:
                raise
        except Exception:
            if attempt == 5:
                raise
        time.sleep(2**attempt)


def put(key, data):
    request("PUT", key, data)


def stored(key):
    """The text at key, or None. Without permission to list, storage answers 403 for a missing file."""
    try:
        return request("GET", key)[0].decode()
    except urllib.error.HTTPError as error:
        if error.code in (403, 404):
            return None
        raise


def put_file(key, path):
    """Uploads path without reading it into memory, and returns its version. Storage rejects a chunked body."""
    size = os.path.getsize(path)
    for attempt in range(6):
        try:
            with open(path, "rb") as file:
                req = urllib.request.Request(f"{project_url}/{key}", data=file, method="PUT", headers={"Content-Length": str(size)})
                with urllib.request.urlopen(req, timeout=300) as response:
                    response.read()
                    return response.headers.get("ETag")
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 5:
                raise
        except Exception:
            if attempt == 5:
                raise
        time.sleep(2**attempt)


scene_version = None


def fetch_scene():
    """The scene, downloaded only if it changed since this machine last had it."""
    global scene_version
    headers = {"If-None-Match": scene_version} if scene_version and os.path.exists(SCENE) else {}
    try:
        _, response = request("GET", "scene.blend", into=SCENE + ".part", headers=headers)
    except urllib.error.HTTPError as error:
        if error.code == 304:
            return
        if error.code != 400 or not headers:
            raise
        _, response = request("GET", "scene.blend", into=SCENE + ".part")
    os.replace(SCENE + ".part", SCENE)
    scene_version = response.get("ETag")


def save_scene(path):
    global scene_version
    scene_version = put_file("scene.blend", path)
    os.replace(path, SCENE)


def machine_id():
    if os.environ.get("RENDR_MACHINE_ID"):
        return os.environ["RENDR_MACHINE_ID"]
    for attempt in range(10):
        try:
            token = urllib.request.Request("http://169.254.169.254/latest/api/token", method="PUT", headers={"X-aws-ec2-metadata-token-ttl-seconds": "300"})
            token = urllib.request.urlopen(token, timeout=10).read().decode()
            ask = urllib.request.Request("http://169.254.169.254/latest/meta-data/instance-id", headers={"X-aws-ec2-metadata-token": token})
            return urllib.request.urlopen(ask, timeout=10).read().decode()
        except Exception:
            if attempt == 9:
                raise
            time.sleep(3)


def flags(blend, script, *args):
    """Headless Blender, no add-ons and no scripts saved in the scene."""
    command = ["blender", "-b", "--factory-startup", "-noaudio", "--disable-autoexec"]
    if blend:
        command.append(blend)
    command += ["--python-exit-code", "3", "--python", script]
    return command + (["--", *map(str, args)] if args else [])


def working_copy(writable):
    """The scene for this step's Blender, named like it, so a video is named after the scene. A step that runs the
    agent's script gets a copy. Previews and renders get a hard link: Blender saves by writing a new file and renaming
    it over the old, which leaves SCENE as it was, and a link costs no copying."""
    os.makedirs(STEP, exist_ok=True)
    path = os.path.join(STEP, "scene.blend")
    if os.path.lexists(path):
        os.remove(path)
    if not writable:
        try:
            os.link(SCENE, path)
            return path
        except OSError:
            pass
    shutil.copyfile(SCENE, path)
    return path


def blender(run, command, extra, label, log=None, on_line=None):
    """Runs Blender, stopping it if rendr asks. Returns None if it worked, or why it didn't."""
    log = log or f"runs/{run}/stdout"
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=WORK, env=dict(os.environ, **extra))
    cancelled = threading.Event()

    def watch():
        while process.poll() is None:
            try:
                if stored(f"runs/{run}/cancel") is not None:
                    cancelled.set()
                    process.terminate()
                    return
            except Exception:
                traceback.print_exc()
            time.sleep(2)

    threading.Thread(target=watch, daemon=True).start()
    lines = collections.deque(maxlen=4000)
    try:
        for line in process.stdout:
            lines.append(line)
            if on_line:
                try:
                    on_line(line)
                except Exception:
                    traceback.print_exc()  # Keep reading, or Blender blocks on a full pipe.
    finally:
        if process.poll() is None and sys.exc_info()[0] is not None:
            process.kill()
    process.wait()
    try:
        put(log, b"".join(lines)[-32_000:])
    except Exception:
        traceback.print_exc()
    if cancelled.is_set():
        return "cancelled"
    if process.returncode == 0:
        return None
    reasons = [line[13:].decode(errors="replace").strip() for line in lines if line.startswith(b"RENDR_FAILED ")]
    return reasons[-1] if reasons else f"Blender stopped with code {process.returncode} during {label}; see {log}"


def write(name, source):
    path = os.path.join(WORK, name)
    with open(path, "w", encoding="utf-8") as file:
        file.write(source)
    return path


def helper():
    if not os.path.exists(HELPER):
        request("GET", "machine/render-blender.py", into=HELPER + ".part")
        os.replace(HELPER + ".part", HELPER)
    return HELPER


def render(run):
    rid, frames = run["id"], run.get("frames") or {}
    folder = os.path.join(WORK, "runs", rid)
    frames_dir, video_dir = os.path.join(folder, "frames"), os.path.join(folder, "video")
    os.makedirs(frames_dir, exist_ok=True)
    info = {"video": False}

    def on_line(line):
        if line.startswith(b"RENDR_FRAMES "):
            info["start"], info["end"], info["step"] = map(int, line.split()[1:4])
        elif line.startswith(b"RENDR_VIDEO"):
            info["video"] = True
        else:
            return
        put(f"runs/{rid}/render.json", json.dumps(info).encode())

    url = f"{project_url}/runs/{rid}"
    span = [frames.get(name, "-") for name in ("start", "end", "step")]
    scene = working_copy(False)
    try:
        failure = blender(rid, flags(scene, helper(), "render", frames_dir, url, *span), {}, "render", on_line=on_line)
        if failure is None and info["video"]:
            put(f"runs/{rid}/video.status", b"encoding")
            os.makedirs(video_dir, exist_ok=True)
            span = [info["start"], info["end"], info["step"]]
            made = blender(rid, flags(scene, helper(), "encode", frames_dir, url, *span, video_dir), {}, "video", log=f"runs/{rid}/video.log")
            try:
                for name in [] if made else os.listdir(video_dir):
                    put_file(f"runs/{rid}/video/{name}", os.path.join(video_dir, name))
            except Exception as error:
                traceback.print_exc()
                made = f"couldn't upload the video: {error}"
            put(f"runs/{rid}/video.status", (f"failed {made}" if made else "done").encode())
            if made == "cancelled":
                failure = made  # The run was cancelled, not just its video.
        return failure
    finally:
        shutil.rmtree(folder, ignore_errors=True)  # Uploaded: the disk is kept for the next steps.


def step(run):
    rid, action = run["id"], run["action"]
    out = os.path.join(WORK, "scene-out.blend")
    if action == "init":
        failure = blender(rid, flags(None, write("save.py", SAVER)), {"RENDR_SAVE": out}, "init")
        if failure is None:
            save_scene(out)
        return failure
    fetch_scene()
    if action == "exec":
        script = os.path.join(WORK, "script.py")
        request("GET", f"runs/{rid}/script.py", into=script)
        failure = blender(rid, flags(working_copy(True), write("wrap.py", WRAPPER)), {"RENDR_SAVE": out, "RENDR_SCRIPT": script}, "exec")
        if failure is None:
            save_scene(out)
        return failure
    if action == "preview":
        png = os.path.join(WORK, "preview.png")
        frame = run.get("frame")
        failure = blender(rid, flags(working_copy(False), helper(), "still", WORK, project_url, "-" if frame is None else frame, "-", "-", png, PREVIEW_SAMPLES), {}, "preview")
        if failure is None:
            put_file(f"runs/{rid}/preview.png", png)
        return failure
    if action == "render":
        return render(run)
    return f"unknown action {action}"


def do(run):
    rid = run["id"]
    open(BUSY, "w").close()  # The idle timer leaves the machine on while this exists.
    try:
        try:
            put(f"runs/{rid}/status", b"running")
            failure = step(run)
        except Exception as error:
            traceback.print_exc()
            failure = str(error) or type(error).__name__
        try:
            put(f"runs/{rid}/status", (f"failed {' '.join(failure.split())}" if failure else "done").encode())
        except Exception:
            # Storage is out of reach, so rendr would wait on this run while the machine stays on. Switching off ends
            # the run as failed at once (rendr sees the machine go) and stops the billing.
            traceback.print_exc()
            raise SystemExit("couldn't record how the run ended")
    finally:
        os.remove(BUSY)
        if os.path.exists(LOG):
            try:
                put_file(f"machines/{me}.log", LOG)
            except Exception:
                traceback.print_exc()


def limits():
    """The image's idle and max-hours limits, which rendr reads before handing this machine a step."""
    try:
        with open(MACHINE_ENV) as file:
            values = dict(line.strip().split("=", 1) for line in file if "=" in line)
        return {"idleMinutes": int(values["IDLE_MINUTES"]), "maxHours": int(values["MAX_HOURS"])}
    except (OSError, KeyError, ValueError):
        return None


me = machine_id()
try:
    if limits():
        put(f"machines/{me}.json", json.dumps(limits()).encode())
except Exception:
    traceback.print_exc()
seen = set()
idle_since = time.time()
while True:
    try:
        rid = json.loads(stored("project.json") or "{}").get("latestRun")
        if rid and rid not in seen:
            run = json.loads(stored(f"runs/{rid}/run.json") or "{}")
            owner = run.get("machineId")
            if owner and owner != me:
                seen.add(rid)  # Another machine's step.
            elif owner == me:
                seen.add(rid)
                if stored(f"runs/{rid}/status") is not None:
                    pass  # Already finished, or rendr marked it failed.
                elif stored(f"runs/{rid}/cancel") is not None:
                    put(f"runs/{rid}/status", b"failed cancelled")
                else:
                    do(run)
                idle_since = time.time()
                continue
            # No owner yet: rendr is still starting this machine and will name it.
    except Exception:
        traceback.print_exc()
    if EXIT_IDLE and time.time() - idle_since > EXIT_IDLE:
        break
    time.sleep(1)
