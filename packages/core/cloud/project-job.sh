#!/bin/bash
# One step of a rendr cloud project, on a CPU machine booted from rendr's image. rendr fills in the
# {{...}} values and passes this script as EC2 user data, so it runs once, as root, when the machine boots.
# The machine has no cloud credentials: it reaches the project over a private route from its network.
# Afterwards it switches itself off, which deletes it. The layout under PROJECT_URL is a contract with
# src/project/projects.ts:
#   project.json                 the project
#   scene.blend                  the project's one scene, written by init and replaced by a successful exec
#   runs/<run>/run.json          what rendr asked for
#   runs/<run>/status            "running", then "done" or "failed <reason>"
#   runs/<run>/stdout            what Blender printed
#   runs/<run>/script.py         exec only: the bpy the agent sent
#   runs/<run>/preview.png       preview only
#   runs/<run>/machine.log       this script's own log, uploaded as the machine switches off
# ACTION is init (save a new scene), exec (run script.py, then save) or preview (one PNG frame).
# FRAME, for a preview, is a frame number or empty for the scene's current frame. The machine has no
# GPU, and EEVEE cannot render without one, so a preview renders as Cycles on the CPU at at most 32
# samples. That change is for the frame only: the preview does not save the .blend.
set -uo pipefail

PROJECT_URL="{{PROJECT_URL}}"
RUN="{{RUN}}"
ACTION="{{ACTION}}"
FRAME="{{FRAME}}"

# The idle timer would switch the machine off while files download, before Blender starts.
touch /run/rendr-busy
systemctl start rendr-scratch.service || /usr/local/sbin/rendr-scratch

cat > /opt/rendr-project.py <<'PYTHON'
"""Makes the project's scene, runs a bpy script and saves, or renders one preview frame."""
import os
import shutil
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request

project_url, run, action, frame = sys.argv[1:5]
WORK = "/scratch/project"
os.makedirs(WORK, exist_ok=True)

SAVER = """
import os
import bpy
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
"""

# Runs the agent's script, then saves. A SystemExit(0) still saves; any other error does not.
WRAPPER = """
import os
import runpy
import bpy
try:
    runpy.run_path(os.environ["RENDR_SCRIPT"], run_name="__main__")
except SystemExit as error:
    if error.code not in (None, 0):
        raise
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
"""

# Cycles on the CPU, for this frame only. The .blend is not saved, so the scene's engine stays as it was.
# EEVEE has no CPU renderer, and a factory scene is EEVEE. Samples are capped so a fresh scene (thousands
# of Cycles samples) cannot run until the machine's max-hours shutdown.
PREVIEW = """
import os
import bpy
scene = bpy.context.scene
frame = os.environ.get("RENDR_FRAME", "")
if frame:
    scene.frame_set(int(frame))
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = min(scene.cycles.samples, 32)
scene.render.image_settings.file_format = "PNG"
scene.render.use_file_extension = False
scene.render.filepath = os.environ["RENDR_PREVIEW"]
bpy.ops.render.render(write_still=True)
"""


def call(method, key, data=None, into=None):
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{project_url}/{key}", data=data, method=method)
            with urllib.request.urlopen(request, timeout=300) as response:
                if into is None:
                    return response.read()
                with open(into, "wb") as file:
                    shutil.copyfileobj(response, file)
                return None
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 5:
                raise
        except Exception:
            if attempt == 5:
                raise
        time.sleep(2**attempt)


def put(key, data):
    call("PUT", key, data)


def put_file(key, path):
    """Uploads path without reading it all into memory. Each attempt reopens it. Storage rejects a chunked body."""
    size = os.path.getsize(path)
    for attempt in range(6):
        try:
            with open(path, "rb") as file:
                request = urllib.request.Request(
                    f"{project_url}/{key}", data=file, method="PUT", headers={"Content-Length": str(size)},
                )
                with urllib.request.urlopen(request, timeout=300) as response:
                    response.read()
            return
        except urllib.error.HTTPError as error:
            if error.code < 500 or attempt == 5:
                raise
        except Exception:
            if attempt == 5:
                raise
        time.sleep(2**attempt)


def status(state):
    put(f"runs/{run}/status", state.encode())


def blender(args, extra, label):
    """Runs Blender. Returns None if it worked, or why it didn't. Uploads what it printed."""
    env = os.environ.copy()
    env.update(extra)
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=WORK, env=env)
    output = result.stdout[-32_000:]
    try:
        put(f"runs/{run}/stdout", output)
    except Exception:
        traceback.print_exc()
    if result.returncode == 0:
        return None
    return f"Blender stopped with code {result.returncode} during {label}; see runs/{run}/stdout"


def flags(blend, scripts):
    """Headless Blender, no add-ons and no scripts saved in the scene. `scripts` run in order."""
    args = ["blender", "-b", "--factory-startup", "-noaudio", "--disable-autoexec"]
    if blend:
        args.append(blend)
    args += ["--python-exit-code", "3"]
    for script in scripts:
        args += ["--python", script]
    return args


def write(name, source):
    path = os.path.join(WORK, name)
    with open(path, "w", encoding="utf-8") as file:
        file.write(source)
    return path


try:
    status("running")
    scene = os.path.join(WORK, "scene.blend")
    failure = None
    if action == "init":
        saver = write("save.py", SAVER)
        out = os.path.join(WORK, "scene-out.blend")
        failure = blender(flags(None, [saver]), {"RENDR_SAVE": out}, "init")
        if failure is None:
            put_file("scene.blend", out)
    elif action == "exec":
        call("GET", "scene.blend", into=scene)
        script = os.path.join(WORK, "script.py")
        call("GET", f"runs/{run}/script.py", into=script)
        wrapper = write("wrap.py", WRAPPER)
        out = os.path.join(WORK, "scene-out.blend")
        failure = blender(flags(scene, [wrapper]), {"RENDR_SAVE": out, "RENDR_SCRIPT": script}, "exec")
        if failure is None:
            put_file("scene.blend", out)
    elif action == "preview":
        call("GET", "scene.blend", into=scene)
        preview = write("preview.py", PREVIEW)
        out = os.path.join(WORK, "preview.png")
        failure = blender(flags(scene, [preview]), {"RENDR_FRAME": frame, "RENDR_PREVIEW": out}, "preview")
        if failure is None:
            put_file(f"runs/{run}/preview.png", out)
    else:
        failure = f"unknown action {action}"
    status(f"failed {failure}" if failure else "done")
except Exception as error:
    traceback.print_exc()
    try:
        status(f"failed {error}")
    except Exception:
        traceback.print_exc()
PYTHON

python3 /opt/rendr-project.py "$PROJECT_URL" "$RUN" "$ACTION" "$FRAME" >/var/log/rendr-project.log 2>&1
curl -s --retry 3 -T /var/log/rendr-project.log "$PROJECT_URL/runs/$RUN/machine.log" || true
shutdown -h now
