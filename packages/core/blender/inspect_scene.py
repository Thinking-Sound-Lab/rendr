"""Inspect the open .blend and print a JSON report for rendr.

rendr runs this inside Blender, without loading add-ons or scripts saved in the file:

    blender -b --factory-startup --disable-autoexec FILE --python inspect_scene.py

The report goes to stdout between marker lines, so rendr can find it among Blender's
own output. Its shape is SceneReport in src/scene.ts; keep the two in sync.
"""

import json
import os

import bpy

BEGIN = "@@RENDR_JSON_BEGIN@@"
END = "@@RENDR_JSON_END@@"

notes = []


def version_string(version):
    return ".".join(str(part) for part in version)


def abspath(path, library=None):
    # A linked datablock's relative path is relative to its library's folder. A .blend linked through another one has
    # its path relative to the scene, as Blender keeps it.
    return os.path.normpath(bpy.path.abspath(path, library=library)) if path else ""


def tile_paths(image, path):
    # UDIM images store one file per tile, with a <UDIM> (or <UVTILE>) token in the path.
    if "<UDIM>" not in path and "<UVTILE>" not in path:
        return [path]
    paths = []
    for tile in image.tiles:
        u, v = (tile.number - 1001) % 10 + 1, (tile.number - 1001) // 10 + 1
        paths.append(path.replace("<UDIM>", str(tile.number)).replace("<UVTILE>", f"u{u}_v{v}"))
    return paths


def packable(kind, datablock):
    # What File > External Data > Pack Resources (and pack_libraries) can put inside the .blend.
    if kind == "image":
        return datablock.source in {"FILE", "TILED"}
    return kind in {"font", "sound", "volume", "library"}


def file_entry(kind, datablock, raw_path):
    library = None if kind == "library" else datablock.library
    path = abspath(raw_path, library)
    paths = tile_paths(datablock, path) if kind == "image" else [path]
    entry = {
        "kind": kind,
        "name": datablock.name,
        "path": path,
        "exists": bool(path) and all(os.path.exists(p) for p in paths),
        "packed": getattr(datablock, "packed_file", None) is not None,
        "packable": packable(kind, datablock),
        "stored": raw_path,
        "usedBy": abspath(library.filepath) if library else None,
    }
    if kind == "image":
        entry["source"] = datablock.source
    return entry


def direct_libraries():
    """Names of the .blend files the scene links from itself. The others are linked through one of those, which holds
    the path Blender follows to them."""
    direct = set()
    for name in dir(bpy.data):
        collection = getattr(bpy.data, name, None)
        if not isinstance(collection, bpy.types.bpy_prop_collection):
            continue
        for item in collection:
            library = getattr(item, "library", None)
            if library is not None and not getattr(item, "is_library_indirect", True):
                direct.add(library.name)
    return direct


def external_files():
    files = []
    for image in bpy.data.images:
        if image.source in {"FILE", "SEQUENCE", "MOVIE", "TILED"} and image.filepath:
            files.append(file_entry("image", image, image.filepath))
    for font in bpy.data.fonts:
        if font.filepath and font.filepath != "<builtin>":
            files.append(file_entry("font", font, font.filepath))
    for sound in bpy.data.sounds:
        files.append(file_entry("sound", sound, sound.filepath))
    for clip in bpy.data.movieclips:
        files.append(file_entry("movie", clip, clip.filepath))
    direct = direct_libraries()
    for library in bpy.data.libraries:
        entry = file_entry("library", library, library.filepath)
        entry["indirect"] = library.name not in direct
        files.append(entry)
    for volume in bpy.data.volumes:
        files.append(file_entry("volume", volume, volume.filepath))
    for cache in bpy.data.cache_files:
        files.append(file_entry("cache_file", cache, cache.filepath))
    return files


def default_cache_dir():
    # Blender writes disk caches to //blendcache_<file name>/ unless told otherwise.
    blend_dir, blend_name = os.path.split(bpy.data.filepath)
    return os.path.join(blend_dir, "blendcache_" + os.path.splitext(blend_name)[0])


def point_cache_entry(owner, cache):
    on_disk = cache.use_disk_cache or cache.use_external
    path = None
    stored = None
    if cache.use_external:
        path = abspath(cache.filepath)
        stored = cache.filepath
    elif cache.use_disk_cache:
        path = default_cache_dir()
        stored = "//" + os.path.basename(path)
    return {
        "kind": "point_cache",
        "owner": owner,
        "baked": bool(cache.is_baked),
        "onDisk": on_disk,
        "path": path,
        "exists": os.path.isdir(path) if path else None,
        "stored": stored,
    }


def modifier_simulations(obj, modifier):
    owner = f"{obj.name} / {modifier.name}"
    if modifier.type in {"CLOTH", "SOFT_BODY"}:
        return [point_cache_entry(owner, modifier.point_cache)]
    if modifier.type == "PARTICLE_SYSTEM":
        return [point_cache_entry(owner, modifier.particle_system.point_cache)]
    if modifier.type == "DYNAMIC_PAINT" and modifier.canvas_settings:
        return [
            point_cache_entry(f"{owner} / {surface.name}", surface.point_cache)
            for surface in modifier.canvas_settings.canvas_surfaces
        ]
    if modifier.type == "FLUID" and modifier.fluid_type == "DOMAIN":
        settings = modifier.domain_settings
        path = abspath(settings.cache_directory)
        return [{
            "kind": "fluid",
            "owner": owner,
            "baked": getattr(settings, "has_cache_baked_any", None),
            "onDisk": True,
            "path": path,
            "exists": os.path.isdir(path),
            "stored": settings.cache_directory,
        }]
    if modifier.type == "NODES" and hasattr(modifier, "bakes"):
        entries = []
        for bake in modifier.bakes:
            target = bake.bake_target
            if target == "INHERIT":
                target = modifier.bake_target
            if target != "DISK":
                continue
            raw = bake.directory if bake.use_custom_path else modifier.bake_directory
            path = abspath(raw)
            entries.append({
                "kind": "geometry_nodes_bake",
                "owner": owner,
                "baked": None,
                "onDisk": True,
                "path": path,
                "exists": os.path.isdir(path),
                "stored": raw,
            })
        return entries
    return []


def simulations(scene):
    found = []
    for obj in bpy.data.objects:
        for modifier in obj.modifiers:
            try:
                found.extend(modifier_simulations(obj, modifier))
            except Exception as error:  # A newer Blender API shouldn't sink the whole report.
                notes.append(f"Couldn't read simulation on {obj.name} / {modifier.name}: {error}")
    world = scene.rigidbody_world
    if world and world.point_cache:
        found.append(point_cache_entry("Rigid body world", world.point_cache))
    return found


def sequencer_strips(scene):
    editor = scene.sequence_editor
    if not editor:
        return []
    # Blender 5 renamed sequences to strips.
    return list(getattr(editor, "strips_all", None) or getattr(editor, "sequences_all", []))


def video_output(render):
    if render.image_settings.file_format != "FFMPEG":
        return None
    ffmpeg = render.ffmpeg
    return {"container": ffmpeg.format, "codec": ffmpeg.codec, "audioCodec": ffmpeg.audio_codec}


def report():
    scene = bpy.context.scene
    render = scene.render
    engine = render.engine
    samples = None
    device = None
    if engine == "CYCLES":
        samples = scene.cycles.samples
        device = scene.cycles.device
    elif engine == "BLENDER_EEVEE":
        samples = scene.eevee.taa_render_samples

    strips = sequencer_strips(scene)
    return {
        "file": bpy.data.filepath,
        "fileSizeBytes": os.path.getsize(bpy.data.filepath),
        "blenderVersion": bpy.app.version_string.split(" ")[0],
        # bpy.data.version is (major, minor, file subversion); the subversion isn't the release patch.
        "savedWithVersion": version_string(bpy.data.version[:2]),
        "scene": scene.name,
        "engine": engine,
        "frameStart": scene.frame_start,
        "frameEnd": scene.frame_end,
        "frameStep": scene.frame_step,
        "fps": round(render.fps / render.fps_base, 3),
        "resolution": {
            "x": render.resolution_x,
            "y": render.resolution_y,
            "percentage": render.resolution_percentage,
        },
        "samples": samples,
        "cyclesDevice": device,
        "hasCamera": scene.camera is not None,
        "outputFormat": render.image_settings.file_format,
        "video": video_output(render),
        "usesSequencer": render.use_sequencer and len(strips) > 0,
        "hasAudio": any(strip.type == "SOUND" for strip in strips)
        or any(obj.type == "SPEAKER" and obj.data.sound for obj in scene.objects),
        "objectCount": len(scene.objects),
        "externalFiles": external_files(),
        "simulations": simulations(scene),
        "notes": notes,
    }


print(BEGIN)
print(json.dumps(report()))
print(END)
