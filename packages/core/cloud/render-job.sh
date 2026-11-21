#!/bin/bash
# Renders one chunk of a rendr render job on a GPU machine made from rendr's image. rendr fills in the
# {{...}} values and passes this script as EC2 user data, so it runs once, as root, when the machine boots.
# The machine has no cloud credentials: it reaches the job's files over a private route from its network,
# which storage lets in without signing (see JobStorage.prepare). Afterwards it switches itself off, which
# deletes it. The file layout under JOB_URL is a contract with src/render/jobs.ts:
#   scene/manifest.json      {"blend": "<file name>", "files": [{"key": "scene/files/0", "path": "<relative path>"}]}
#   scene/scene.blend        the packed scene; files listed in the manifest go next to it
#   chunks.json              {"start", "end", "step", "chunks": [[first, last], ...]}: the job's frames and each
#                            machine's share, put once rendr has started every machine AWS would give it, so
#                            machines wait for it (after downloading the scene)
#   frames/<frame file>      written here as each frame finishes
#   chunks/<chunk>.status    "rendering", then "done" or "failed <reason>"
#   chunks/<chunk>.times     {"booted", "started", "rendering", "frames": [...]}: when the machine booted, began
#                            the job, started Blender and wrote each frame, in seconds since 1970
#   chunks/<chunk>.log       the end of Blender's output
#   chunks/<chunk>.machine.log  this script's own log, uploaded as the machine switches off
# With VIDEO=1 the scene saves a video, so machines render PNG frames and the last one to finish joins
# every frame of the job into that video, with the scene's own encoding settings and sound:
#   video.claims/<chunk>     put by each machine that finds every chunk done and no video.status. After a
#                            pause, a machine steps back if a lower chunk claimed too, so one makes the video
#                            even if two finish at once. (Storage only creates-if-absent for signed requests.)
#   video.status             "encoding", then "done" or "failed <reason>"
#   video/<file>             the video, named after the scene file and its frames: shot-0001-0250.mp4
#   video.log                the end of Blender's output while encoding
set -uo pipefail

JOB_URL="{{JOB_URL}}"
CHUNK="{{CHUNK}}"
VIDEO="{{VIDEO}}"

# The idle timer would switch the machine off while files download, before Blender starts.
touch /run/rendr-busy
systemctl start rendr-scratch.service || /usr/local/sbin/rendr-scratch

cat > /opt/rendr-job.py <<'PYTHON'
"""Downloads the scene, renders this chunk's frames with Blender and reports how it went. If the job
makes a video and this is the last chunk to finish, it then makes the video."""
import json
import os
import shutil
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request

job_url, chunk, video = sys.argv[1:4]
WORK, FRAMES, VIDEO_DIR = "/scratch/job", "/scratch/frames", "/scratch/video"
blend = job = None


def booted():
    try:
        with open("/proc/uptime") as file:
            return time.time() - float(file.read().split()[0])
    except OSError:
        return None


times = {"booted": booted(), "started": time.time()}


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
        except urllib.error.HTTPError as error:
            # Storage turned the request down (a missing file, say): retrying won't help.
            if error.code < 500 or attempt == 5:
                raise
        except Exception:
            if attempt == 5:
                raise
        time.sleep(2**attempt)


def stored(key):
    """The text at key, or None if nothing is there yet."""
    try:
        return call("GET", key).decode()
    except urllib.error.HTTPError as error:
        # Without permission to list, storage answers 403 rather than 404 for a missing file.
        if error.code in (403, 404):
            return None
        raise


def report(state):
    call("PUT", f"chunks/{chunk}.status", state.encode())


def place(path):
    # Manifest paths are relative to the scene's folder and must stay inside it.
    full = os.path.normpath(os.path.join(WORK, path))
    if not full.startswith(WORK + os.sep):
        raise ValueError(f"unsafe path in the job's manifest: {path}")
    os.makedirs(os.path.dirname(full), exist_ok=True)
    return full


def gpu_working():
    try:
        return "GPU " in subprocess.run(["nvidia-smi", "-L"], capture_output=True, text=True, timeout=60).stdout
    except Exception:
        return False


def blender(log_key, *args):
    """Runs /opt/rendr-blender.py. Returns None if it worked, or why it didn't."""
    command = [
        "blender", "-b", "--factory-startup", "-noaudio", "--disable-autoexec", blend,
        "--python-exit-code", "3", "--python", "/opt/rendr-blender.py", "--", *map(str, args),
    ]
    result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=WORK)
    lines = result.stdout.splitlines()
    call("PUT", log_key, b"\n".join(lines[-60:]))
    if result.returncode == 0:
        return None
    reasons = [line[13:].decode(errors="replace") for line in lines if line.startswith(b"RENDR_FAILED ")]
    return reasons[-1] if reasons else f"Blender stopped with code {result.returncode}; see {log_key}"


def frames_to_render():
    """The job's frames and each machine's, once rendr has started every machine it could."""
    for _ in range(180):
        text = stored("chunks.json")
        if text is not None:
            return json.loads(text)
        time.sleep(5)
    return None


def render_chunk():
    """Returns True if every frame of this chunk rendered."""
    global blend, job
    report("rendering")
    if not gpu_working():
        report("failed this machine's GPU isn't working (nvidia-smi found none), so nothing was rendered")
        return False
    manifest = json.loads(call("GET", "scene/manifest.json"))
    blend = place(manifest["blend"])
    call("GET", "scene/scene.blend", into=blend)
    for entry in manifest["files"]:
        call("GET", entry["key"], into=place(entry["path"]))

    job = frames_to_render()
    if job is None:
        report("failed rendr never said which frames to render, so nothing was rendered")
        return False
    first, last = job["chunks"][int(chunk)]
    os.makedirs(FRAMES, exist_ok=True)
    times["rendering"] = time.time()
    failure = blender(f"chunks/{chunk}.log", "render", FRAMES, job_url, first, last, job["step"])
    try:
        # How long frames took, so rendr's next estimate for this scene is measured, not guessed.
        times["frames"] = sorted(os.path.getmtime(os.path.join(FRAMES, name)) for name in os.listdir(FRAMES))
        call("PUT", f"chunks/{chunk}.times", json.dumps(times).encode())
    except Exception:
        traceback.print_exc()
    report(f"failed {failure}" if failure else "done")
    return failure is None


def make_video():
    finished = all(stored(f"chunks/{index}.status") == "done" for index in range(len(job["chunks"])))
    if not finished or stored("video.status") is not None:
        return
    # Machines that finish together all get here. Each claims, gives the others time to, and the lowest goes ahead.
    call("PUT", f"video.claims/{chunk}", b"claim")
    time.sleep(10)
    if any(stored(f"video.claims/{index}") is not None for index in range(int(chunk))):
        return
    call("PUT", "video.status", b"encoding")
    try:
        os.makedirs(VIDEO_DIR, exist_ok=True)
        failure = blender("video.log", "encode", FRAMES, job_url, job["start"], job["end"], job["step"], VIDEO_DIR)
        for name in [] if failure else os.listdir(VIDEO_DIR):
            with open(os.path.join(VIDEO_DIR, name), "rb") as file:
                call("PUT", f"video/{name}", file.read())
    except Exception as error:
        traceback.print_exc()
        failure = str(error)
    call("PUT", "video.status", (f"failed {failure}" if failure else "done").encode())


try:
    rendered = render_chunk()
except Exception as error:
    traceback.print_exc()
    rendered = False
    try:
        report(f"failed {error}")
    except Exception:
        traceback.print_exc()
if rendered and video == "1":
    try:
        make_video()
    except Exception:
        # rendr sees every chunk done and no video, and reports it; this machine's log says why.
        traceback.print_exc()
PYTHON

cat > /opt/rendr-blender.py <<'PYTHON'
"""Runs inside Blender. "render" renders this chunk on the GPU, uploading each frame as soon as it's
written. "encode" joins every frame of the job into one video with the scene's own settings and sound."""
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import bpy

mode, frames_dir, job_url, start, end, step, *rest = sys.argv[sys.argv.index("--") + 1 :]
start, end, step = int(start), int(end), int(step)
scene = bpy.context.scene
render = scene.render


def fail(reason):
    # rendr-job.py reports the last of these lines as the reason.
    print(f"RENDR_FAILED {reason}", flush=True)
    raise SystemExit(3)


def transfer(method, key, data=None, into=None):
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{job_url}/{key}", data=data, method=method)
            with urllib.request.urlopen(request, timeout=300) as response:
                if into:
                    with open(into, "wb") as file:
                        file.write(response.read())
            return
        except Exception:
            if attempt == 5:
                raise
            time.sleep(2**attempt)


def use_gpu():
    # Without a GPU, Blender quietly renders on the CPU: many times slower on a machine billed by the hour.
    if render.engine == "CYCLES":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        try:
            prefs.compute_device_type = "OPTIX"
            prefs.refresh_devices()
        except TypeError:
            pass  # Cycles doesn't offer OptiX at all without the NVIDIA driver.
        if not any(device.type == "OPTIX" for device in prefs.devices):
            fail("Cycles found no OptiX GPU, so it stopped rather than render on the CPU")
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        scene.cycles.device = "GPU"
        return
    import gpu

    try:
        gpu.init()
        software = gpu.platform.device_type_get() == "SOFTWARE"
    except Exception as error:
        fail(f"Blender couldn't start the GPU ({error})")
    if software:
        fail(f"Blender found no GPU, only {gpu.platform.renderer_get()}, so it stopped rather than render on the CPU")


def render_frames():
    use_gpu()
    settings = render.image_settings
    if settings.media_type == "VIDEO":
        # Machines render frames; the video is made from them afterwards. Keep the depth of a deep video.
        deep = settings.color_depth != "8"
        settings.media_type = "IMAGE"
        settings.file_format = "PNG"
        settings.color_depth = "16" if deep else "8"
    render.use_file_extension = True
    render.filepath = frames_dir + "/"
    scene.frame_start, scene.frame_end, scene.frame_step = start, end, step

    def upload(scene, *_):
        path = render.frame_path(frame=scene.frame_current)
        with open(path, "rb") as file:
            transfer("PUT", f"frames/{os.path.basename(path)}", file.read())

    bpy.app.handlers.render_write.append(upload)
    bpy.ops.render.render(animation=True)


def frame_files():
    """The PNG frame shown at each frame of the job, as render_frames names them. With a frame step,
    each rendered frame is held until the next, so the video keeps time with the sound."""
    names = bpy.data.scenes.new("rendr-names")
    names.render.image_settings.file_format = "PNG"
    names.render.filepath = frames_dir + "/"
    files = [os.path.basename(names.render.frame_path(frame=start + (frame - start) // step * step)) for frame in range(start, end + 1)]
    bpy.data.scenes.remove(names)
    return files


def encode(video_dir):
    files = frame_files()
    missing = [name for name in sorted(set(files)) if not os.path.exists(os.path.join(frames_dir, name))]
    with ThreadPoolExecutor(16) as pool:
        list(pool.map(lambda name: transfer("GET", f"frames/{name}", into=os.path.join(frames_dir, name)), missing))

    # The frames go on top of anything else in the sequencer, which they already include. Sound strips
    # and speakers stay, so the video has the scene's sound.
    editor = scene.sequence_editor or scene.sequence_editor_create()
    channel = min(128, max((strip.channel for strip in editor.strips_all), default=0) + 1)
    strip = editor.strips.new_image("rendr frames", os.path.join(frames_dir, files[0]), channel, start, fit_method="ORIGINAL")
    for name in files[1:]:
        strip.elements.append(name)
    strip.blend_type = "REPLACE"
    strip.colorspace_settings.name = "sRGB"

    # The frames already have the scene's look (view transform, exposure, stamp), so pass them through as they are.
    scene.sequencer_colorspace_settings.name = "sRGB"
    scene.display_settings.display_device = "sRGB"
    view = scene.view_settings
    view.view_transform, view.look, view.exposure, view.gamma = "Standard", "None", 0, 1
    view.use_curve_mapping = view.use_white_balance = False
    render.image_settings.color_management = "FOLLOW_SCENE"
    render.use_stamp = False
    render.use_sequencer = True
    render.use_file_extension = True
    render.filepath = os.path.join(video_dir, os.path.splitext(os.path.basename(bpy.data.filepath))[0] + "-")
    scene.frame_start, scene.frame_end, scene.frame_step = start, end, 1
    bpy.ops.render.render(animation=True)


if mode == "render":
    render_frames()
else:
    encode(rest[0])
PYTHON

python3 /opt/rendr-job.py "$JOB_URL" "$CHUNK" "$VIDEO" >/var/log/rendr-job.log 2>&1
curl -s --retry 3 -T /var/log/rendr-job.log "$JOB_URL/chunks/$CHUNK.machine.log"
shutdown -h now
