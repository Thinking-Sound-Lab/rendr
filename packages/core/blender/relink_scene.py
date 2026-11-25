"""Save a copy of the open .blend with some of its file paths changed, for a cloud project.

rendr runs this inside Blender, without loading add-ons or scripts saved in the file:

    blender -b --factory-startup --disable-autoexec FILE --python relink_scene.py -- OUT PATHS

PATHS is a JSON file mapping a file's absolute path, as inspect_scene.py reports it, to the path the scene's own
datablocks (and the .blend files it links directly) should use instead, "//" and relative to the open file's folder.
The copy is saved without remapping relative paths, so every relative path stays relative to the original's folder,
where the project keeps the files. The open file itself isn't changed.
"""

import json
import os
import sys

import bpy

BEGIN = "@@RENDR_JSON_BEGIN@@"
END = "@@RENDR_JSON_END@@"

out, paths_file = sys.argv[sys.argv.index("--") + 1 :][:2]
with open(paths_file, encoding="utf-8") as listed:
    paths = json.load(listed)

changed = []
for collection in (bpy.data.libraries, bpy.data.images, bpy.data.sounds, bpy.data.fonts, bpy.data.volumes, bpy.data.movieclips, bpy.data.cache_files):
    for item in collection:
        # A linked datablock's path is its library's to keep.
        if collection is not bpy.data.libraries and item.library is not None:
            continue
        if not item.filepath or getattr(item, "packed_file", None):
            continue
        new = paths.get(os.path.normpath(bpy.path.abspath(item.filepath)))
        if new and new != item.filepath:
            changed.append([item.filepath, new])
            item.filepath = new

bpy.ops.wm.save_as_mainfile(filepath=out, copy=True, relative_remap=False)

print(BEGIN)
print(json.dumps({"changed": changed}))
print(END)
