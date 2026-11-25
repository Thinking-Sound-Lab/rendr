"""Does each step rendr records for this machine: init, exec, preview and render, one at a time."""
import collections
import concurrent.futures
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request

project_url = sys.argv[1]
WORK = "/scratch/project"
SCENE = os.path.join(WORK, "scene.blend")  # As storage has it: only a saved step replaces it.
# The files uploaded to the project are in STEP, at their paths from the top of the project's files, and the scene
# each step opens is among them, in the scene's folder (the project's sceneDir): a copy or link of SCENE, so a script
# saving it can't change SCENE. Caches a step bakes next to it (//blendcache_scene/, geometry-nodes bakes) stay in
# STEP for the next steps on this machine.
STEP = os.path.join(WORK, "step")
# In the scene's folder: the scene a step opens, and the one it saves beside it, so the relative paths Blender writes
# still point at the same files. No project file can have these. Kept in step with RESERVED in src/project/files.ts.
RESERVED = ("scene.blend", "scene-out.blend")
# The project's files in STEP, as this machine downloaded them: path -> {sha256, size, mtime}.
FILES_HAD = os.path.join(WORK, "files.json")
NOTES = {}  # Each run's notes, lines starting "rendr: ", for runs/<run>/notes and the top of its output.
TAILS = {}  # Each log's end of what Blender printed, so a note added after it's written still comes first.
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

# Runs the agent's script, then saves. A SystemExit(0) still saves; any other error does not. The project's uploaded
# files are around the scene on every machine, so they stay files. Anything else the script loaded from disk (an HDRI
# it downloaded, a texture) is packed in first, so a later machine has it.
WRAPPER = """
import json
import os
import runpy
import bpy
try:
    runpy.run_path(os.environ["RENDR_SCRIPT"], run_name="__main__")
except SystemExit as error:
    if error.code not in (None, 0):
        raise

with open(os.environ["RENDR_FILES"]) as listed:
    uploaded = {os.path.realpath(path) for path in json.load(listed)}
folder = os.path.dirname(os.path.realpath(bpy.data.filepath))


def files_of(item):
    # The files on this disk an item uses, as Blender resolves its path: one, or a UDIM image's tiles. A linked
    # datablock's path is from its library's folder; a .blend linked through another one has its path from the scene's.
    path = getattr(item, "filepath", "")
    if not path or path == "<builtin>" or getattr(item, "packed_file", None):
        return []
    base = None if isinstance(item, bpy.types.Library) else item.library
    full = os.path.realpath(bpy.path.abspath(path, library=base))
    if isinstance(item, bpy.types.Image) and item.source == "TILED":
        tiles = []
        for tile in item.tiles:
            u, v = (tile.number - 1001) % 10 + 1, (tile.number - 1001) // 10 + 1
            tiles.append(full.replace("<UDIM>", str(tile.number)).replace("<UVTILE>", f"u{u}_v{v}"))
        return tiles
    return [full]


def shown(item):
    # The path to tell the user: from the scene's folder, where uploads go, unless the scene keeps a full path.
    if not item.filepath.startswith("//"):
        return item.filepath
    files = files_of(item)
    return "//" + os.path.relpath(files[0] if len(files) == 1 else os.path.realpath(bpy.path.abspath(item.filepath, library=None if isinstance(item, bpy.types.Library) else item.library)), folder).replace(os.sep, "/")


def is_uploaded(item):
    return any(path in uploaded for path in files_of(item))


def loose(items):
    # This scene's own datablocks whose files are here, not packed and not the project's files.
    return [item for item in items if item.library is None and files_of(item) and not is_uploaded(item) and all(os.path.exists(path) for path in files_of(item))]


notes = []
images = [image for image in bpy.data.images if image.source in {"FILE", "SEQUENCE", "MOVIE", "TILED"}]
if not uploaded:
    packs = [("files", bpy.ops.file.pack_all)]
    if bpy.data.libraries:
        packs.append(("linked .blend files", bpy.ops.file.pack_libraries))
else:
    # Blender packs images, sounds and fonts one by one; linked .blend files and volumes only all at once.
    for item in loose([image for image in images if image.source in {"FILE", "TILED"}]) + loose(bpy.data.sounds) + loose(bpy.data.fonts):
        try:
            item.pack()
        except RuntimeError as error:
            notes.append(f"rendr: couldn't pack {shown(item)} into the scene: {error}")
    kept = [item for items in (images, bpy.data.sounds, bpy.data.fonts, bpy.data.volumes) for item in items if item.library is None and is_uploaded(item)]
    packs = []
    for name, items, pack, safe in (
        ("linked .blend files", bpy.data.libraries, bpy.ops.file.pack_libraries, not any(is_uploaded(lib) for lib in bpy.data.libraries)),
        ("volumes", bpy.data.volumes, bpy.ops.file.pack_all, not kept),
    ):
        outside = [shown(item) for item in items if files_of(item) and not is_uploaded(item) and all(os.path.exists(path) for path in files_of(item))]
        if outside and safe:
            packs.append((name, pack))
        elif outside:
            notes.append(f"rendr: these {name} aren't the project's files, and Blender can't pack them without packing the project's too, so later steps won't find them: " + ", ".join(outside) + ". Upload them with rendr project upload.")
for name, pack in packs:
    try:
        pack()
    except RuntimeError as error:
        notes.append(f"rendr: couldn't pack all of the scene's {name} into it: {error}")
unpacked = [shown(image) for image in images if image.library is None and files_of(image) and not is_uploaded(image) and not image.packed_file]
if unpacked:
    notes.append("rendr: these images aren't in the saved scene or the project's files, so later steps won't find them: " + ", ".join(unpacked))
used = images + [item for items in (bpy.data.libraries, bpy.data.sounds, bpy.data.fonts, bpy.data.volumes, bpy.data.movieclips, bpy.data.cache_files) for item in items]
missing = sorted({shown(item) for item in used if files_of(item) and not all(os.path.exists(path) for path in files_of(item))})
if missing:
    notes.append("rendr: the scene uses files that aren't on this machine: " + ", ".join(missing[:20]) + (f" and {len(missing) - 20} more" if len(missing) > 20 else "") + ". Upload them with rendr project upload, at those paths relative to the scene's folder.")
for note in notes:
    print(note)
bpy.ops.wm.save_as_mainfile(filepath=os.environ["RENDR_SAVE"])
"""


def note(run, line):
    """Records something the user should know about the run, at once, so status shows it while the run goes."""
    NOTES.setdefault(run, []).append(line.rstrip("\n"))
    try:
        put(f"runs/{run}/notes", "\n".join(NOTES[run]).encode())
    except Exception:
        traceback.print_exc()


def put_log(run, log):
    """The run's notes, then the end of what Blender printed, kept to 32 KB: a long render's progress can't push a note out."""
    head = "".join(line + "\n" for line in NOTES.get(run, [])).encode()[:16_000]
    put(log, head + TAILS.get(log, b"")[-(32_000 - len(head)) :])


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


def scene_folder(project):
    """The scene's folder in STEP, and its path in the project's files."""
    scene_dir = project.get("sceneDir") or ""
    parts = scene_dir.split("/") if scene_dir else []
    if "\\" in scene_dir or any(part in ("", ".", "..") for part in parts):
        raise RuntimeError(f"the project's scene folder {scene_dir!r} isn't a folder in its files")
    return os.path.join(STEP, *parts), scene_dir


def project_file(path, scene_dir):
    """Where the project's file at path goes in STEP; None if path isn't one, or is where the scene goes."""
    parts = path.split("/")
    if "\\" in path or any(part in ("", ".", "..") for part in parts):
        return None
    for name in RESERVED:
        reserved = f"{scene_dir}/{name}" if scene_dir else name
        if path == reserved or path.startswith(reserved + "/"):
            return None
    return os.path.join(STEP, *parts)


def make_folder(folder):
    """Makes folder, deleting a file that's in the way: one the project had, at a path that's a folder now."""
    at = folder
    while at.startswith(STEP + os.sep):
        if os.path.isfile(at) or os.path.islink(at):
            os.remove(at)
            break
        at = os.path.dirname(at)
    os.makedirs(folder, exist_ok=True)


def fetch_files(run, scene_dir):
    """Puts the files uploaded to the project in STEP at their paths, so the scene's relative paths find them. Downloads
    those that changed in storage, or here since this machine downloaded them (a script that saved over one: every step
    starts from the uploaded copy, as on any other machine), a few at a time, and deletes those taken out of the
    project. Returns where they are."""
    listed = json.loads(stored("files.json") or "{}").get("files") or {}
    try:
        with open(FILES_HAD) as file:
            had = {path: known for path, known in json.load(file).items() if isinstance(known, dict)}
    except (OSError, ValueError, AttributeError):
        had = {}
    for path in [path for path in had if path not in listed]:
        target = project_file(path, scene_dir)
        if target and os.path.isfile(target):
            os.remove(target)
        del had[path]

    # A file and a folder can't both be at one path: such a file is skipped, rather than fail every step.
    folders = {"/".join(path.split("/")[:end]) for path in listed for end in range(1, path.count("/") + 1)}
    here, wanted = [], []
    for path, info in sorted(listed.items()):
        target = project_file(path, scene_dir)
        if target is None or path in folders:
            why = "files are in a folder of that name" if target else "each step keeps the project's scene there"
            note(run, f"rendr: skipped the project's file {path}: {why}. Take it out with rendr project files --remove {path}")
            continue
        here.append(target)
        known = had.get(path) or {}
        try:
            stats = os.stat(target)
            same = (known.get("sha256"), known.get("size"), known.get("mtime")) == (info.get("sha256"), stats.st_size, stats.st_mtime_ns)
        except OSError:
            same = False
        if not same:
            wanted.append((path, target, info))

    def fetch(item):
        path, target, info = item
        make_folder(os.path.dirname(target))
        if os.path.isdir(target):
            shutil.rmtree(target)
        try:
            request("GET", "files/" + urllib.parse.quote(path), into=target + ".part")
        except urllib.error.HTTPError as error:
            if error.code in (403, 404):
                raise RuntimeError(f"the project's file {path} is missing from storage: upload it again with rendr project upload") from None
            raise
        os.replace(target + ".part", target)
        stats = os.stat(target)
        return path, {"sha256": info.get("sha256"), "size": stats.st_size, "mtime": stats.st_mtime_ns}

    try:
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            for path, known in pool.map(fetch, wanted):
                had[path] = known
    finally:
        with open(FILES_HAD + ".part", "w") as file:
            json.dump(had, file)
        os.replace(FILES_HAD + ".part", FILES_HAD)
    return here


def changed_files(run, folder):
    """Notes the project's files a step changed here: the next step starts from the uploaded copy."""
    try:
        with open(FILES_HAD) as file:
            had = json.load(file)
    except (OSError, ValueError):
        return
    changed = []
    for path, known in sorted(had.items()):
        target = os.path.join(STEP, *path.split("/"))
        try:
            stats = os.stat(target)
            if (stats.st_size, stats.st_mtime_ns) != (known.get("size"), known.get("mtime")):
                changed.append("//" + os.path.relpath(target, folder).replace(os.sep, "/"))
        except OSError:
            changed.append("//" + os.path.relpath(target, folder).replace(os.sep, "/"))
    if changed:
        note(
            run,
            "rendr: the script changed the project's files " + ", ".join(changed) + " on this machine. Each step starts from the uploaded "
            "copies, so the change won't last: save it under another name (it's packed into the scene), or upload the changed file.",
        )
        try:
            put_log(run, f"runs/{run}/stdout")
        except Exception:
            traceback.print_exc()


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


def working_copy(folder, writable):
    """The scene for this step's Blender, in the scene's folder, named like it, so a video is named after the scene. A
    step that runs the agent's script gets a copy. Previews and renders get a hard link: Blender saves by writing a new
    file and renaming it over the old, which leaves SCENE as it was, and a link costs no copying."""
    make_folder(folder)
    path = os.path.join(folder, "scene.blend")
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
            if line.startswith(b"rendr: "):
                note(run, line.decode(errors="replace"))  # Kept at the top of the log, whatever comes after it.
                continue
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
    TAILS[log] = b"".join(lines)
    try:
        put_log(run, log)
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


def render(run, folder):
    rid, frames = run["id"], run.get("frames") or {}
    output = os.path.join(WORK, "runs", rid)
    frames_dir, video_dir = os.path.join(output, "frames"), os.path.join(output, "video")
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
    scene = working_copy(folder, False)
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
        shutil.rmtree(output, ignore_errors=True)  # Uploaded: the disk is kept for the next steps.


def step(run, project):
    rid, action = run["id"], run["action"]
    folder, scene_dir = scene_folder(project)
    out = os.path.join(folder, "scene-out.blend")
    make_folder(folder)
    if action == "init":
        failure = blender(rid, flags(None, write("save.py", SAVER)), {"RENDR_SAVE": out}, "init")
        if failure is None:
            save_scene(out)
        return failure
    fetch_scene()
    files = write("files-here.json", json.dumps(fetch_files(rid, scene_dir)))
    if action == "exec":
        script = os.path.join(WORK, "script.py")
        request("GET", f"runs/{rid}/script.py", into=script)
        failure = blender(rid, flags(working_copy(folder, True), write("wrap.py", WRAPPER)), {"RENDR_SAVE": out, "RENDR_SCRIPT": script, "RENDR_FILES": files}, "exec")
        changed_files(rid, folder)
        if failure is None:
            save_scene(out)
        return failure
    if action == "preview":
        png = os.path.join(WORK, "preview.png")
        frame = run.get("frame")
        failure = blender(rid, flags(working_copy(folder, False), helper(), "still", WORK, project_url, "-" if frame is None else frame, "-", "-", png, PREVIEW_SAMPLES), {}, "preview")
        if failure is None:
            put_file(f"runs/{rid}/preview.png", png)
        return failure
    if action == "render":
        return render(run, folder)
    return f"unknown action {action}"


def do(run, project):
    rid = run["id"]
    open(BUSY, "w").close()  # The idle timer leaves the machine on while this exists.
    try:
        try:
            put(f"runs/{rid}/status", b"running")
            failure = step(run, project)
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
        project = json.loads(stored("project.json") or "{}")
        rid = project.get("latestRun")
        if rid and rid not in seen:
            run = json.loads(stored(f"runs/{rid}/run.json") or "{}")
            owner = run.get("machineId")
            if run.get("from"):
                seen.add(rid)  # A scene uploaded from the user's computer: there's nothing for a machine to do.
            elif owner and owner != me:
                seen.add(rid)  # Another machine's step.
            elif owner == me:
                seen.add(rid)
                if stored(f"runs/{rid}/status") is not None:
                    pass  # Already finished, or rendr marked it failed.
                elif stored(f"runs/{rid}/cancel") is not None:
                    put(f"runs/{rid}/status", b"failed cancelled")
                else:
                    do(run, project)
                idle_since = time.time()
                continue
            # No owner yet: rendr is still starting this machine and will name it.
    except Exception:
        traceback.print_exc()
    if EXIT_IDLE and time.time() - idle_since > EXIT_IDLE:
        break
    time.sleep(1)
