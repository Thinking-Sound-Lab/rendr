"""Run through Rendr project_exec inside Blender. Print one JSON report without editing the scene."""

import json
import os

import bpy


def inspect():
    scene = bpy.context.scene
    render = scene.render
    errors, warnings = [], []
    if not scene.camera or scene.camera.type != "CAMERA":
        errors.append("Set an active camera for the shot.")
    if scene.frame_end < scene.frame_start:
        errors.append("Fix the reversed frame range.")
    if scene.frame_step != 1:
        warnings.append("The frame step skips frames. Check the delivery plan.")
    if render.frame_map_old != render.frame_map_new:
        warnings.append("Time remapping is active. Restore production timing after a sparse preview.")
    if render.use_motion_blur and any(m.frame > scene.frame_start for m in scene.timeline_markers):
        warnings.append("Inspect the two frames either side of each cut for shutter contamination.")
    if render.use_border:
        warnings.append("Render border is enabled. Inspect the full delivery frame.")
    if render.resolution_percentage != 100:
        warnings.append("Resolution scaling is active. Check delivery dimensions.")
    editor = scene.sequence_editor
    # Blender 4.4 renamed sequences to strips; a user's own Blender may be older than the cloud's.
    if render.use_sequencer and editor and (editor.strips if hasattr(editor, "strips") else editor.sequences):
        warnings.append("Check that the sequencer produces the intended shot.")

    cameras = sorted((m.frame, m.camera.name) for m in scene.timeline_markers if m.camera)
    if len(cameras) != len({frame for frame, _ in cameras}):
        warnings.append("Multiple camera markers share a frame.")
    objects = [obj for obj in scene.objects if not obj.hide_render]
    if not any(obj.type not in {"CAMERA", "LIGHT", "ARMATURE", "SPEAKER", "EMPTY"} or obj.is_instancer
               for obj in objects):
        warnings.append("No obvious renderable subject. Check visibility and linked instances.")

    for library in bpy.data.libraries:
        if not library.packed_file and not os.path.isfile(bpy.path.abspath(library.filepath)):
            errors.append(f"Missing linked library: {library.name}")
    for image in bpy.data.images:
        if not image.users or image.source not in {"FILE", "MOVIE", "SEQUENCE", "TILED"}:
            continue
        path = bpy.path.abspath(image.filepath, library=image.library)
        if image.source == "TILED":
            packed = {entry.tile_number for entry in image.packed_files}
            for tile in image.tiles:
                if tile.number in packed:
                    continue
                u, v = (tile.number - 1001) % 10 + 1, (tile.number - 1001) // 10 + 1
                tile_path = path.replace("<UDIM>", str(tile.number)).replace("<UVTILE>", f"u{u}_v{v}")
                if not os.path.isfile(tile_path):
                    errors.append(f"Missing tile {tile.number}: {image.name}")
        elif not image.packed_file and not os.path.isfile(path):
            errors.append(f"Missing image or movie: {image.name}")
        if image.source == "SEQUENCE":
            warnings.append(f"Check full file sequence coverage: {image.name}")

    return {
        "scene": scene.name,
        "ok": not errors,
        "camera": scene.camera.name if scene.camera else None,
        "camera_markers": cameras,
        "markers": sorted((m.frame, m.name) for m in scene.timeline_markers),
        "time_map": [render.frame_map_old, render.frame_map_new],
        "motion_blur": render.use_motion_blur,
        "shutter": render.motion_blur_shutter,
        "range": [scene.frame_start, scene.frame_end, scene.frame_step],
        "fps": render.fps / render.fps_base,
        "resolution": [size * render.resolution_percentage // 100 for size in (render.resolution_x, render.resolution_y)],
        "engine": render.engine,
        "errors": errors,
        "warnings": warnings,
    }


if __name__ == "__main__":
    report = inspect()
    print("RENDR_SCENE_CHECK " + json.dumps(report), flush=True)
    if not report["ok"]:
        raise RuntimeError("Scene checks failed. See RENDR_SCENE_CHECK above.")
