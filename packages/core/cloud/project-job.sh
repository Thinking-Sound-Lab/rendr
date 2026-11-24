#!/bin/bash
# A rendr cloud project's GPU machine, booted from rendr's image. rendr fills in {{...}} and passes this script
# as EC2 user data, so it runs once, as root, when the machine boots. The machine has no cloud credentials: it
# reaches the project over a private route from its network. It then does each step rendr records for it, one
# at a time, keeping the scene on its own disk between them. The image's idle timer switches it off, which
# deletes it, after its idle minutes without a step; rendr starts another for the next one. The layout under
# PROJECT_URL is a contract with src/project/projects.ts:
#   project.json                 the project; its latestRun is the step to do
#   scene.blend                  the project's one scene, written by init and replaced by each successful exec,
#                                with every file it uses packed in
#   machine/render-blender.py    cloud/render-blender.py, put by rendr when it starts a machine
#   machines/<machine>.log       this script's log, put after each step
#   runs/<run>/run.json          the step: its action, and machineId, which must be this machine's
#   runs/<run>/status            "running", then "done" or "failed <reason>"
#   runs/<run>/stdout            the end of what Blender printed
#   runs/<run>/cancel            put by rendr to stop the step
#   runs/<run>/script.py         exec: the bpy the agent sent
#   runs/<run>/preview.png       preview: one frame, rendered on the GPU
#   runs/<run>/render.json       render: {"start", "end", "step", "video"}, once Blender knows them
#   runs/<run>/frames/<frame>    render: each frame, as soon as it's written
#   runs/<run>/video.status, video.log, video/<file>   render of a scene that saves a video
set -uo pipefail

PROJECT_URL="{{PROJECT_URL}}"

systemctl start rendr-scratch.service || /usr/local/sbin/rendr-scratch

cat > /opt/rendr-project.py <<'PYTHON'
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
SCENE = os.path.join(WORK, "scene.blend")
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
    for line in process.stdout:
        lines.append(line)
        if on_line:
            on_line(line)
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
        request("GET", "machine/render-blender.py", into=HELPER)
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
    failure = blender(rid, flags(SCENE, helper(), "render", frames_dir, url, *span), {}, "render", on_line=on_line)
    if failure is None and info["video"]:
        put(f"runs/{rid}/video.status", b"encoding")
        os.makedirs(video_dir, exist_ok=True)
        span = [info["start"], info["end"], info["step"]]
        made = blender(rid, flags(SCENE, helper(), "encode", frames_dir, url, *span, video_dir), {}, "video", log=f"runs/{rid}/video.log")
        try:
            for name in [] if made else os.listdir(video_dir):
                put_file(f"runs/{rid}/video/{name}", os.path.join(video_dir, name))
        except Exception as error:
            traceback.print_exc()
            made = f"couldn't upload the video: {error}"
        put(f"runs/{rid}/video.status", (f"failed {made}" if made else "done").encode())
    return failure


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
        failure = blender(rid, flags(SCENE, write("wrap.py", WRAPPER)), {"RENDR_SAVE": out, "RENDR_SCRIPT": script}, "exec")
        if failure is None:
            save_scene(out)
        return failure
    if action == "preview":
        png = os.path.join(WORK, "preview.png")
        frame = run.get("frame")
        failure = blender(rid, flags(SCENE, helper(), "still", WORK, project_url, "-" if frame is None else frame, "-", "-", png, PREVIEW_SAMPLES), {}, "preview")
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
        put(f"runs/{rid}/status", b"running")
        try:
            failure = step(run)
        except Exception as error:
            traceback.print_exc()
            failure = str(error) or type(error).__name__
        put(f"runs/{rid}/status", (f"failed {' '.join(failure.split())}" if failure else "done").encode())
    finally:
        os.remove(BUSY)
        if os.path.exists(LOG):
            try:
                put_file(f"machines/{me}.log", LOG)
            except Exception:
                traceback.print_exc()


me = machine_id()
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
PYTHON

python3 /opt/rendr-project.py "$PROJECT_URL" >/var/log/rendr-project.log 2>&1
# Only a crash gets here: keep its log, and switch off rather than wait for the idle timer.
curl -s --retry 3 -T /var/log/rendr-project.log "$PROJECT_URL/machines/crashed.log" || true
shutdown -h now
