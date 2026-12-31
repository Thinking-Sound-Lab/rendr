"""
The graphics cards on the GPU rates: models of the real ones, at their real sizes, without NVIDIA's logo. Each is a picture
and a loop of it turning slowly (public/art/gpu-*.webp and .mp4), on black, which the page's `lighten` drops. Run it in Blender
after changing a card or adding one, with ffmpeg on the PATH or in FFMPEG:

    blender -b --factory-startup --python apps/site/scripts/gpu-cards.py -- [--still] [name ...]

Everything is in millimetres, a hundredth of that in Blender. A card lies with its shell up, its bracket at x = 0 and its
contacts toward the camera (-y), which is where they are on a card held that way.
"""

import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUT = Path(__file__).resolve().parent.parent / "public/art"
SCALE = 0.01
SIZE = (720, 480)
# One swing there and back. It passes each angle twice, so a quarter of it each way is all that's rendered.
FRAMES, RATE = 120, 24
# Says which colors the video is in, so browsers show the ones the still has.
# Raises the darks, so a card's black base still shows on the page's dark tile, then lays the card on black.
ON_BLACK = "[1]curves=all='0/0.17 1/1'[card];[0][card]overlay"
TAGS = "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv"
TURN, TILT = math.radians(13), math.radians(5)

# Length and width of the board, height of the black base and of the whole card, how many mm one rib of the shell takes,
# and the shell's color. `near` brings the camera closer to a small card, which still looks smaller than the others.
CARDS = {
    "l4": dict(length=169, width=60, base=5, height=18, rib=2.7, shell=(0.66, 0.52, 0.33), near=0.74),
    "a10g": dict(length=267, width=105, base=5, height=19, rib=2.9, shell=(0.80, 0.59, 0.34), near=1),
    "l40s": dict(length=267, width=105, base=12, height=39, rib=3.1, shell=(0.72, 0.62, 0.48), near=1.03),
    "rtx-pro-6000": dict(length=267, width=105, base=12, height=39, rib=2.6, shell=(0.36, 0.275, 0.19), near=1.03),
}


def material(name, color, metallic, roughness, grain=0.0):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    shader = nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if grain:  # The fine grain of blasted aluminium
        noise, bump = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeBump")
        noise.inputs["Scale"].default_value = 260
        bump.inputs["Strength"].default_value = grain
        bump.inputs["Distance"].default_value = 0.002
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return made


def mesh(name, vertices, faces, look):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(value * SCALE for value in vertex) for vertex in vertices], [], faces)
    data.materials.append(look)
    data.validate()
    made = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(made)
    # Which way is out, worked out from the shape
    shape = bmesh.new()
    shape.from_mesh(data)
    bmesh.ops.recalc_face_normals(shape, faces=shape.faces)
    shape.to_mesh(data)
    shape.free()
    return made


def prism(name, outline, low, high, look, chamfer=0.0):
    """An outline (x, y) raised from `low` to `high`, its top edge cut by `chamfer`."""
    count = len(outline)
    middle = sum(y for _, y in outline) / count
    rings = [[(x, y, low) for x, y in outline], [(x, y, high - chamfer) for x, y in outline]]
    if chamfer:
        rings.append([(x, y - math.copysign(chamfer, y - middle), high) for x, y in outline])
    vertices = [vertex for ring in rings for vertex in ring]
    faces = [tuple(range(count)), tuple(range(count * (len(rings) - 1), count * len(rings)))]
    for ring in range(len(rings) - 1):
        for at in range(count):
            after = (at + 1) % count
            faces.append((ring * count + at, ring * count + after, (ring + 1) * count + after, (ring + 1) * count + at))
    return mesh(name, vertices, faces, look)


def box(name, x, y, z, look, bevel=0.0):
    made = prism(name, [(x[0], y[0]), (x[1], y[0]), (x[1], y[1]), (x[0], y[1])], *z, look)
    if bevel:
        cut = made.modifiers.new("Bevel", "BEVEL")
        cut.width, cut.segments = bevel * SCALE, 2
    return made


def ribs(card, side):
    """One long side of the shell, seen from above: a row of rounded ribs, with the step the real shells have over the contacts."""
    length, half = card["length"], card["width"] / 2
    count = round(length / card["rib"])
    points = []
    for step in range(count * 10 + 1):
        x = length * step / (count * 10)
        out = half + 1.1 * abs(math.sin(math.pi * step / 10)) ** 0.7
        if side < 0:
            start, end = (length - 34, length - 18) if length < 200 else (-10, 112)
            slope = 5
            out -= 4 * max(0, min(1, (x - start) / slope, (end - x) / slope))
        points.append((x, side * out))
    return points


def build(card, looks):
    length, half, base, height = card["length"], card["width"] / 2, card["base"], card["height"]
    shell, black, dark, steel, gold, board = looks
    front, back = ribs(card, -1), ribs(card, 1)

    # The shell: a lid and two ribbed walls, open at the end the air goes in.
    prism("Lid", front + back[::-1], height - 1.6, height, shell, chamfer=0.45)
    for name, wall, inside in (("Front", front, -half + 5.4), ("Back", back, half - 1.6)):
        prism(name, wall + [(length, inside), (0, inside)], base, height - 1.6, shell)
    # The cooler's fins, a little way in
    fins = int((2 * half - 9) / 2.3)
    for at in range(fins):
        y = -half + 6.4 + at * (2 * half - 9) / fins
        box(f"Fin {at}", (4, length - 3.5), (y, y + 0.6), (base, height - 1.6), dark)
    box("Cooler", (4, length - 26), (-half + 5.4, half - 1.6), (base, height - 1.6), dark)

    # The black base, with the sockets under the fins of the thick cards
    box("Base", (0, length - 0.6), (-half + 0.6, half - 0.2), (0, base), black, bevel=0.5)
    if base > 8:
        for left, right in ((-half + 8, -half + 34), (-half + 38, half - 32), (half - 27, half - 7)):
            box("Socket", (length - 3, length - 0.3), (left, right), (2.4, base - 2), dark)

    # The contacts: two tabs of circuit board with a notch between them, and a gold strip for each contact
    deep, low = 13, 1.4
    for left, right in ((32, 43.7), (45.6, 117)):
        box("Tab", (left, right), (-half - deep + 5, -half + 6), (low, low + 1.6), board)
        for at in range(int(right - left - 0.6)):
            x = left + 0.6 + at
            box("Contact", (x, x + 0.68), (-half - deep + 5.7, -half - 1.6), (low + 1.6, low + 1.66), gold)
    box("Hook", (121, 125), (-half - 6, -half + 6), (low, low + 1.6), board)

    # The steel bracket: a plate, the tongue that goes into the case, and the tab its screw holds
    wide = height + 1.5
    box("Bracket", (-1.4, 0), (-half - 9, half + 5), (-1.5, wide), steel, bevel=0.3)
    tongue = [(-half - 9, -1.5 + 2.5), (-half - 19, -1.5 + 4.5), (-half - 19, 13), (-half - 9, 15.5)]
    vertices = [(x, y, z) for x in (-1.4, 0) for y, z in tongue]
    mesh("Tongue", vertices, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], steel)
    box("Tab", (-12.5, 0), (half + 3.8, half + 5), (-1.5, wide), steel, bevel=0.3)


def light(name, at, target, size, power, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, "AREA")
    data.shape, data.size, data.size_y, data.energy, data.color = "RECTANGLE", size[0], size[1], power, color
    made = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(made)
    made.location = at
    aim(made, target)


def aim(thing, target):
    thing.rotation_euler = (Vector(target) - thing.location).to_track_quat("-Z", "Y").to_euler()


def stage(card, samples):
    """An empty scene with the card, its lights and the camera. Returns what turns the card."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    looks = (
        material("Shell", card["shell"], 1, 0.3, grain=0.08),
        material("Black", (0.03, 0.03, 0.033), 0.5, 0.42),
        material("Dark", (0.022, 0.022, 0.024), 0.4, 0.45),
        material("Steel", (0.6, 0.6, 0.62), 1, 0.28),
        material("Gold", (1, 0.6, 0.16), 1, 0.25),
        material("Board", (0.01, 0.028, 0.02), 0, 0.35),
    )
    build(card, looks)
    middle = Vector((card["length"] / 2 * SCALE, -0.05, card["height"] / 2 * SCALE))
    turn = bpy.data.objects.new("Turn", None)
    scene.collection.objects.link(turn)
    turn.location = middle
    bpy.context.view_layer.update()
    for part in list(scene.collection.all_objects):
        if part is not turn:
            part.parent = turn
            part.matrix_parent_inverse = turn.matrix_world.inverted()

    x, y, _ = middle
    # From up here the lid mirrors what's behind the card, and its ribbed side what's in front of it and below. So a panel in
    # each of those places draws a soft band of light across the metal, which moves as the card turns.
    light("Behind", (x - 3.0, y + 3.3, 2.9), middle, (1.5, 3.2), 24)
    light("Below", (x - 1.9, y - 2.8, -2.0), middle, (2.2, 1.6), 20, (1, 0.96, 0.9))
    light("Above", (x + 1.4, y - 1.2, 4.6), middle, (2.6, 2.6), 60, (1, 0.96, 0.9))
    light("End", (x + 3.6, y + 1.4, -0.6), middle, (1.4, 1.8), 22)
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.8, 0.82, 0.86, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.55

    lens = bpy.data.cameras.new("Camera")
    lens.lens = 85
    camera = bpy.data.objects.new("Camera", lens)
    scene.collection.objects.link(camera)
    around, above, far = math.radians(38), math.radians(33), 7.8 * card["near"]
    camera.location = (x + far * math.sin(around) * math.cos(above), y - far * math.cos(around) * math.cos(above), far * math.sin(above))
    aim(camera, middle)
    scene.camera = camera

    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return turn


def frame(turn, swing, path):
    """Render the card at one point of its swing. Returns how bright the picture is."""
    turn.rotation_euler = (TILT * swing, 0, TURN * swing)
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    picture = bpy.data.images.load(str(path))
    pixels = np.empty(len(picture.pixels), np.float32)
    picture.pixels.foreach_get(pixels)
    bpy.data.images.remove(picture)
    return float(pixels.reshape(-1, 4)[:, :3].mean())


def encode(*args):
    black = ["-f", "lavfi", "-i", f"color=black:s={SIZE[0]}x{SIZE[1]}:r={RATE}"]
    subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-y", *black, *args], check=True)


def render(name, card, still_only):
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        turn = stage(card, 256)
        frame(turn, 0, folder / "still.png")
        encode("-i", str(folder / "still.png"), "-filter_complex", ON_BLACK, "-frames:v", "1", "-quality", "84", str(OUT / f"gpu-{name}.webp"))
        if still_only:
            return
        bpy.context.scene.cycles.samples = 64
        quarter = FRAMES // 4
        bright = [frame(turn, math.sin(2 * math.pi * at / FRAMES), folder / f"angle{at + quarter:03}.png") for at in range(-quarter, quarter + 1)]
        # Blender once lost the shell's color partway through a long run, with no error.
        for before, after in zip(bright, bright[1:]):
            if abs(after - before) > 0.05 * before:
                raise RuntimeError(f"{name}: a frame came out much darker or lighter than the one before it. Render it again.")
        for at in range(FRAMES):
            angle = at if at <= quarter else FRAMES // 2 - at if at <= 3 * quarter else at - FRAMES
            os.link(folder / f"angle{angle + quarter:03}.png", folder / f"loop{at:03}.png")
        encode("-framerate", str(RATE), "-i", str(folder / "loop%03d.png"), "-filter_complex", f"{ON_BLACK}=shortest=1:format=gbrp,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,{TAGS}",
               "-c:v", "libx264", "-crf", "24", "-preset", "veryslow", "-movflags", "+faststart", str(OUT / f"gpu-{name}.mp4"))


args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
wanted = [arg for arg in args if arg != "--still"]
for name, card in CARDS.items():
    if not wanted or name in wanted:
        render(name, card, "--still" in args)
