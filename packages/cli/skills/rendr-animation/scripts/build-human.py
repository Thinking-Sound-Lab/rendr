"""Run in an approved Rendr project_exec after uploading one prepared cast folder."""
import hashlib
import json
from pathlib import Path

import addon_utils
import bpy

ACTOR = "Rowan"  # Match --name and the upload destination cast/<name>.


def build():
    root = Path(bpy.path.abspath("//cast/" + ACTOR))
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf8"))
    if manifest["actor"] != ACTOR or bpy.data.objects.get(ACTOR + ".rig"):
        raise RuntimeError("Check the actor name and reuse an existing rig instead of importing it twice.")
    data = (root / "data").resolve()
    for rel, digest in manifest["sha256"].items():
        path = (data / rel).resolve()
        if not path.is_relative_to(data) or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise RuntimeError("Check the cast upload for " + rel)
    for module in ("rigify", "bl_ext.user_default.mpfb"):
        if not addon_utils.check(module)[1] and not addon_utils.enable(module, default_set=True):
            raise RuntimeError(f"Missing {module}. Use a compatible dressed rig or report the missing dependency.")
    from bl_ext.user_default.mpfb.services import AssetService, FaceService, HumanService, RigService
    from bl_ext.user_default.mpfb.ui.apply_assets.assetlibrary.assetsettingspanel import ASSET_SETTINGS_PROPERTIES as library

    scene = bpy.context.scene
    previous = library.get_value("second_root", entity_reference=scene)
    try:
        library.set_value("second_root", str(data), entity_reference=scene)
        AssetService.update_all_asset_lists()
        settings = HumanService.get_default_deserialization_settings()
        settings.update(subdiv_levels=1, clothes_deep_search=True, bodypart_deep_search=True,
                        override_rig="rigify.human_toes")
        body = HumanService.deserialize_from_mhm(str(root / "actor.mhm"), settings)
        meta = body.parent
        if not meta or meta.type != "ARMATURE" or not body.data.vertices or not body.data.materials:
            raise RuntimeError("MPFB did not return a skinned human on a meta-rig.")
        parts = [child.name for child in meta.children_recursive if child.type == "MESH" and child != body]
        expected = sum(part["type"] != "skins" for part in manifest["parts"].values())
        if len(parts) < expected:
            raise RuntimeError(f"Expected {expected} fitted parts. Check the asset root and dependencies. Found {parts}")
        body.name = ACTOR + ".body"
        meta.name = ACTOR + ".metarig"
        rig = RigService.generate_rigify_rig(meta, name=ACTOR + ".rig", meta_rig_action="hide")
        if not rig or not rig.pose.bones:
            raise RuntimeError("Rigify did not generate a control rig.")
        if FaceService.is_faceunits01_installed(force_recheck=True):
            FaceService.load_targets(body, load_microsoft_visemes=False, load_meta_visemes=False,
                                     load_arkit_faceunits=True)
            FaceService.interpolate_targets(body)
        bpy.context.view_layer.update()
        keys = body.data.shape_keys
        print("RENDR_CAST " + json.dumps({
            "actor": ACTOR, "body": body.name, "rig": rig.name, "bones": len(rig.pose.bones),
            "parts": parts, "expressions": [k.name for k in keys.key_blocks if k.name.startswith("!ex-")] if keys else [],
        }), flush=True)
    finally:
        library.set_value("second_root", previous, entity_reference=scene)


if __name__ == "__main__":
    build()
