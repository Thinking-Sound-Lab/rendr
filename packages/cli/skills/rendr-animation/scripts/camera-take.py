"""Append one bake_take(...) call to this source for an authorized Rendr project_exec.

Each key is (absolute frame, world camera XYZ, world aim XYZ, lens mm, roll degrees).
Creates a new camera and a bound start marker. Use a working scene version.
"""

from bisect import bisect_right
from math import isfinite, radians

import bpy
from mathutils import Quaternion, Vector


def interpolate(frames, values, frame):
    # Time-aware cubic tangents preserve velocity through unevenly spaced camera cues.
    i = min(bisect_right(frames, frame) - 1, len(frames) - 2)
    left, right = max(0, i - 1), min(i + 2, len(frames) - 1)
    span = frames[i + 1] - frames[i]
    u = (frame - frames[i]) / span
    a, b = values[i], values[i + 1]
    tangent_a = (b - values[left]) * (span / (frames[i + 1] - frames[left]))
    tangent_b = (values[right] - a) * (span / (frames[right] - frames[i]))
    blend = u * u * (3 - 2 * u)
    return a + (b - a) * blend + (tangent_a * (1 - u) - tangent_b * u) * (u * (1 - u))


def bake_take(name, keys, *, sensor_mm=36, aperture=5.6, focus_object=None):
    scene = bpy.context.scene
    if not name.strip() or bpy.data.objects.get(name) or scene.timeline_markers.get(name):
        raise ValueError("Use a new, distinct camera and marker name for this take.")
    frames = [key[0] for key in keys]
    if len(frames) < 2 or any(type(f) is not int for f in frames) or frames != sorted(set(frames)):
        raise ValueError("Provide two or more increasing whole-frame keys.")
    if frames[0] < scene.frame_start or frames[-1] > scene.frame_end:
        raise ValueError("Take is outside the scene range. Check for a sparse preview clock.")
    if any(m.camera and frames[0] <= m.frame <= frames[-1] for m in scene.timeline_markers):
        raise ValueError("A camera switch already occupies this range. Review the existing take.")
    if not 1 <= sensor_mm <= 100 or not 0.1 <= aperture <= 128:
        raise ValueError("Check sensor size and aperture.")
    positions, targets, lenses, rolls = [], [], [], []
    for _, position, target, lens, roll in keys:
        if len(position) != 3 or len(target) != 3 or not all(isfinite(v) for v in (*position, *target, lens, roll)):
            raise ValueError("Each key requires finite XYZ vectors, lens and roll.")
        positions.append(Vector(position))
        targets.append(Vector(target))
        lenses.append(lens)
        rolls.append(roll)
    focus = scene.objects[focus_object] if focus_object else None
    data = bpy.data.cameras.new(name)
    portrait = scene.render.resolution_y * scene.render.pixel_aspect_y > scene.render.resolution_x * scene.render.pixel_aspect_x
    data.sensor_fit = "VERTICAL" if portrait else "HORIZONTAL"
    data.sensor_width = data.sensor_height = sensor_mm
    data.dof.use_dof = True
    data.dof.aperture_fstop = aperture
    camera = bpy.data.objects.new(name, data)
    camera.rotation_mode = "QUATERNION"
    scene.collection.objects.link(camera)
    previous = None
    saved_frame = scene.frame_current
    saved_subframe = scene.frame_subframe
    try:
        for frame in range(frames[0], frames[-1] + 1):
            location = interpolate(frames, positions, frame)
            target = interpolate(frames, targets, frame)
            lens = interpolate(frames, lenses, frame)
            roll = interpolate(frames, rolls, frame)
            aim = target - location
            if aim.length < 1e-6 or not 1 <= lens <= 5000:
                raise ValueError(f"Invalid aim or lens at frame {frame}. Adjust keys.")
            rotation = aim.to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), radians(roll))
            if previous is not None and previous.dot(rotation) < 0:
                rotation.negate()
            previous = rotation.copy()
            if focus:
                scene.frame_set(frame)
                target = focus.evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world.translation
            depth = (target - location).dot(aim.normalized())
            if not data.clip_start < depth < data.clip_end:
                raise ValueError(f"Focus outside clipping planes at frame {frame}.")
            camera.location = location
            camera.rotation_quaternion = rotation
            data.lens = lens
            data.dof.focus_distance = depth
            for owner, path in ((camera, "location"), (camera, "rotation_quaternion"),
                                (data, "lens"), (data, "dof.focus_distance")):
                owner.keyframe_insert(data_path=path, frame=frame)
        scene.timeline_markers.new(name, frame=frames[0]).camera = camera
        if frames[0] == scene.frame_start:
            scene.camera = camera
    finally:
        scene.frame_set(saved_frame, subframe=saved_subframe)
    print("RENDR_TAKE", name, frames[0], frames[-1], data.sensor_fit)
    return camera
