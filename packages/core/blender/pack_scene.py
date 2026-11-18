"""Save a copy of the open .blend, ready to upload for a cloud render.

rendr runs this inside Blender, without loading add-ons or scripts saved in the file:

    blender -b --factory-startup --disable-autoexec FILE --python pack_scene.py -- OUT

The copy has every file Blender can pack (images, fonts, sounds, volumes, linked libraries) packed into
it, and every other path made relative, so simulation caches and movie clips that rendr uploads next to
it are found on the render machine. The open file itself isn't changed.
"""

import json
import sys

import bpy

BEGIN = "@@RENDR_JSON_BEGIN@@"
END = "@@RENDR_JSON_END@@"

out = sys.argv[sys.argv.index("--") + 1]
notes = []

for name, pack in (("linked libraries", bpy.ops.file.pack_libraries), ("external files", bpy.ops.file.pack_all)):
    try:
        pack()
    except RuntimeError as error:
        notes.append(f"Couldn't pack {name}: {error}")

bpy.ops.file.make_paths_relative()
bpy.ops.wm.save_as_mainfile(filepath=out, copy=True, compress=True)

print(BEGIN)
print(json.dumps({"notes": notes}))
print(END)
