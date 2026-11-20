"""Build a small test scene for rendr's tests and cloud speed checks.

    blender -b --factory-startup --python make_test_scene.py -- OUT.blend [--engine CYCLES|BLENDER_EEVEE]
        [--frames N] [--size WxH] [--video] [--missing-texture] [--unbaked-cloth]

--video saves an MP4 with AAC sound, from a tone written next to OUT.blend and packed into it.
"""

import argparse
import math
import os
import struct
import sys
import wave

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument("out")
parser.add_argument("--engine", default="BLENDER_EEVEE")
parser.add_argument("--frames", type=int, default=48)
parser.add_argument("--size")
parser.add_argument("--video", action="store_true")
parser.add_argument("--missing-texture", action="store_true")
parser.add_argument("--unbaked-cloth", action="store_true")
args = parser.parse_args(argv)

scene = bpy.context.scene
scene.render.engine = args.engine
scene.render.fps = 30
scene.frame_start = 1
scene.frame_end = args.frames
if args.size:
    scene.render.resolution_x, scene.render.resolution_y = (int(n) for n in args.size.split("x"))
if args.engine == "CYCLES":
    scene.cycles.samples = 64
else:
    scene.eevee.taa_render_samples = 32

# A planet that spins once over the animation.
bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=1.5)
planet = bpy.context.active_object
planet.name = "Planet"
bpy.ops.object.shade_smooth()
planet.rotation_euler = (0, 0, 0)
planet.keyframe_insert("rotation_euler", frame=1)
planet.rotation_euler = (0, 0, 6.2832)
planet.keyframe_insert("rotation_euler", frame=args.frames)

material = bpy.data.materials.new("PlanetSurface")
if material.node_tree is None:  # Blender 5 gives new materials a node tree already.
    material.use_nodes = True
planet.data.materials.append(material)
if args.missing_texture:
    nodes = material.node_tree.nodes
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = bpy.data.images.new("rock", 8, 8)
    texture.image.source = "FILE"
    texture.image.filepath = "//textures/rock_missing.png"
    material.node_tree.links.new(texture.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])

if args.unbaked_cloth:
    bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, 2.5))
    flag = bpy.context.active_object
    flag.name = "Flag"
    flag.modifiers.new("Cloth", "CLOTH")

if args.video:
    tone = os.path.join(os.path.dirname(os.path.abspath(args.out)), "tone.wav")
    with wave.open(tone, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(48000)
        out.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 440 * i / 48000))) for i in range(48000)))
    scene.sequence_editor_create()
    scene.sequence_editor.strips.new_sound("Tone", tone, 1, 1)
    scene.render.image_settings.media_type = "VIDEO"
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format, scene.render.ffmpeg.codec, scene.render.ffmpeg.audio_codec = "MPEG4", "H264", "AAC"
    bpy.ops.file.pack_all()

bpy.ops.wm.save_as_mainfile(filepath=args.out)
