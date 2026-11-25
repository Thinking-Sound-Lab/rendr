"""Runs inside Blender, on render job machines (cloud/render-job.sh) and project machines (cloud/project-job.sh).
"render" renders frames on the GPU, uploading each one as soon as it's written. "encode" joins every frame
into one video with the scene's own settings and sound. "still" renders one frame on the GPU to a PNG.
Arguments: mode, frames folder, storage address, start, end, step, then the mode's own. A start, end or step
of "-" is the scene's own. "render" prints RENDR_FRAMES <start> <end> <step>, and RENDR_VIDEO when the scene
saves a video."""
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import bpy

mode, frames_dir, job_url, first, last, every, *rest = sys.argv[sys.argv.index("--") + 1 :]
scene = bpy.context.scene
render = scene.render
start = scene.frame_start if first == "-" else int(first)
end = scene.frame_end if last == "-" else int(last)
step = scene.frame_step if every == "-" else int(every)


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


def report_missing():
    """Names the files the scene uses that aren't on this machine: they'd render as missing (pink, or not there). A
    relative path is named from the scene's folder, even one a linked .blend keeps from its own."""
    folder = os.path.dirname(os.path.realpath(bpy.data.filepath))
    used = [image for image in bpy.data.images if image.source in {"FILE", "SEQUENCE", "MOVIE", "TILED"}]
    for items in (bpy.data.libraries, bpy.data.sounds, bpy.data.fonts, bpy.data.volumes, bpy.data.movieclips, bpy.data.cache_files):
        used += list(items)
    missing = set()
    for item in used:
        path = item.filepath
        if not path or path == "<builtin>" or getattr(item, "packed_file", None):
            continue
        # A .blend linked through another one has its path relative to the scene, as Blender keeps it.
        base = None if isinstance(item, bpy.types.Library) else item.library
        full = os.path.realpath(bpy.path.abspath(path, library=base))
        files = [full]
        if isinstance(item, bpy.types.Image) and item.source == "TILED":
            files = []
            for tile in item.tiles:
                u, v = (tile.number - 1001) % 10 + 1, (tile.number - 1001) // 10 + 1
                files.append(full.replace("<UDIM>", str(tile.number)).replace("<UVTILE>", f"u{u}_v{v}"))
        if not all(os.path.exists(file) for file in files):
            missing.add("//" + os.path.relpath(full, folder).replace(os.sep, "/") if path.startswith("//") else path)
    if missing:
        names = sorted(missing)
        more = f" and {len(names) - 20} more" if len(names) > 20 else ""
        print("rendr: the scene uses files that aren't on this machine, so they're missing from the render: " + ", ".join(names[:20]) + more, flush=True)


def render_frames():
    report_missing()
    use_gpu()
    print(f"RENDR_FRAMES {start} {end} {step}", flush=True)
    settings = render.image_settings
    if settings.media_type == "VIDEO":
        print("RENDR_VIDEO", flush=True)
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


def still(path, max_samples):
    """One frame as a PNG at path: `first`, or "-" for the scene's current frame. Cycles at most max_samples, so a
    scene set up for its final render previews quickly."""
    report_missing()
    use_gpu()
    if render.engine == "CYCLES":
        scene.cycles.samples = min(scene.cycles.samples, int(max_samples))
    if first != "-":
        scene.frame_set(start)
    render.image_settings.media_type = "IMAGE"
    render.image_settings.file_format = "PNG"
    render.use_file_extension = False
    render.filepath = path
    bpy.ops.render.render(write_still=True)


if mode == "render":
    render_frames()
elif mode == "still":
    still(*rest)
else:
    encode(rest[0])
