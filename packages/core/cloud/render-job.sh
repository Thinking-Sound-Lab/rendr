#!/bin/bash
# Renders one chunk of a rendr render job on a GPU machine made from rendr's image. rendr fills in the
# {{...}} values and passes this script as EC2 user data, so it runs once, as root, when the machine boots.
# The machine has no cloud credentials: it reaches the job's files over a private route from its network,
# which storage lets in without signing (see JobStorage.prepare). Afterwards it switches itself off, which
# deletes it. The file layout under JOB_URL is a contract with src/render/jobs.ts:
#   scene/manifest.json      {"blend": "<file name>", "files": [{"key": "scene/files/0", "path": "<relative path>"}]}
#   scene/scene.blend        the packed scene; files listed in the manifest go next to it
#   frames/<frame file>      written here as each frame finishes
#   chunks/<chunk>.status    "rendering", then "done" or "failed <reason>"
#   chunks/<chunk>.log       the end of Blender's output
set -uo pipefail

JOB_URL="{{JOB_URL}}"
CHUNK="{{CHUNK}}"
FRAME_START="{{FRAME_START}}"
FRAME_END="{{FRAME_END}}"
FRAME_STEP="{{FRAME_STEP}}"

# The idle timer would switch the machine off while files download, before Blender starts.
touch /run/rendr-busy
systemctl start rendr-scratch.service || /usr/local/sbin/rendr-scratch

cat > /opt/rendr-job.py <<'PYTHON'
"""Downloads the scene, renders this chunk's frames with Blender, and reports how it went."""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

job_url, chunk = sys.argv[1], sys.argv[2]
start, end, step = sys.argv[3:6]
WORK, FRAMES, LOG = "/scratch/job", "/scratch/frames", "/scratch/blender.log"


def call(method, key, data=None, into=None):
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{job_url}/{key}", data=data, method=method)
            with urllib.request.urlopen(request, timeout=300) as response:
                if into is None:
                    return response.read()
                with open(into, "wb") as file:
                    shutil.copyfileobj(response, file)
                return None
        except Exception:
            if attempt == 5:
                raise
            time.sleep(2**attempt)


def report(state):
    call("PUT", f"chunks/{chunk}.status", state.encode())


def place(path):
    # Manifest paths are relative to the scene's folder and must stay inside it.
    full = os.path.normpath(os.path.join(WORK, path))
    if not full.startswith(WORK + os.sep):
        raise ValueError(f"unsafe path in the job's manifest: {path}")
    os.makedirs(os.path.dirname(full), exist_ok=True)
    return full


def main():
    report("rendering")
    manifest = json.loads(call("GET", "scene/manifest.json"))
    blend = place(manifest["blend"])
    call("GET", "scene/scene.blend", into=blend)
    for entry in manifest["files"]:
        call("GET", entry["key"], into=place(entry["path"]))

    os.makedirs(FRAMES, exist_ok=True)
    command = [
        "blender", "-b", "--factory-startup", "-noaudio", "--disable-autoexec", blend,
        "--python-exit-code", "3", "--python", "/opt/rendr-render.py",
        "--", FRAMES, job_url, start, end, step,
    ]
    with open(LOG, "wb") as log:
        code = subprocess.call(command, stdout=log, stderr=subprocess.STDOUT, cwd=WORK)
    with open(LOG, "rb") as log:
        call("PUT", f"chunks/{chunk}.log", b"\n".join(log.read().splitlines()[-60:]))
    report("done" if code == 0 else f"failed Blender stopped with code {code}; see chunks/{chunk}.log")


try:
    main()
except Exception as error:
    try:
        report(f"failed {error}")
    except Exception:
        pass
PYTHON

cat > /opt/rendr-render.py <<'PYTHON'
"""Runs inside Blender: renders this chunk on the GPU and uploads each frame as soon as it's written."""
import os
import sys
import time
import urllib.request

import bpy

frames_dir, job_url, start, end, step = sys.argv[sys.argv.index("--") + 1 :]
scene = bpy.context.scene

if scene.render.engine == "CYCLES":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    scene.cycles.device = "GPU"

# Each machine renders frames; rendr joins them later. A video output would be one file per machine.
if scene.render.image_settings.file_format in {"FFMPEG", "AVI_JPEG", "AVI_RAW"}:
    scene.render.image_settings.file_format = "PNG"
scene.render.use_file_extension = True
scene.render.filepath = frames_dir + "/"
scene.frame_start, scene.frame_end, scene.frame_step = int(start), int(end), int(step)


def upload(scene, *_):
    path = scene.render.frame_path(frame=scene.frame_current)
    with open(path, "rb") as file:
        data = file.read()
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{job_url}/frames/{os.path.basename(path)}", data=data, method="PUT")
            urllib.request.urlopen(request, timeout=300).close()
            return
        except Exception:
            if attempt == 5:
                raise
            time.sleep(2**attempt)


bpy.app.handlers.render_write.append(upload)
bpy.ops.render.render(animation=True)
PYTHON

python3 /opt/rendr-job.py "$JOB_URL" "$CHUNK" "$FRAME_START" "$FRAME_END" "$FRAME_STEP" >/var/log/rendr-job.log 2>&1
shutdown -h now
