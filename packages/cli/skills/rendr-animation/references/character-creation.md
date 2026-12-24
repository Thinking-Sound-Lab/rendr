# Character creation and rig checks

Read this only for characters needed by the board. Nonhuman subjects can use an articulated prop, a purpose-built rig or a cleared animated asset. Keep the human checkpoint disabled for a film without humans.

## Establish identity

Write one cast entry per recurring person. Record stable id, silhouette, proportions, relative height, face and hair cues, wardrobe, material colors, handedness, signature props and the shots requiring facial performance. Choose the lowest rig complexity that supports the visible actions.

## Choose the source

Default to semi-realistic 3D people. Match the brief's age, build, hair, wardrobe and proportions. Use natural eye size, articulated hands, fitted clothes, shoes and believable skin under the scene lights. Use stylized or cartoon anatomy only when requested. Start with a matching authorized rig if available. Preserve its textures, weights, facial shapes and version. Append the cast once and reuse it across all shots.

For a new actor, MPFB is the MakeHuman extension for Blender. Rendr's cloud image attempts to install it. The extension, Rigify and the character asset packs are separate dependencies. The agent handles selection, caching, upload and assembly. The customer should not have to install a desktop application or browse a catalog.

## Prepare before starting a GPU

1. Read [prepare-human.py](../scripts/prepare-human.py). Work on a project copy. The sample adult is only a starting point. Adapt the body and face modifiers and part selections for each actor using names from the actual pack. Keep the actor id stable. Give a revision a new folder.
2. Prefer an existing system pack. Use `--data PATH` for its extracted data root containing `packs/makehuman_system_assets.json`, or `--zip FILE`. Otherwise use `--download CACHE` to fetch the [official CC0 system pack](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) once and reuse the archive. For example, run `python3 scripts/prepare-human.py --name Rowan --download .rendr-cache/makehuman --out cast/Rowan`. Keep the cache outside the uploaded folder. If the primary mirror fails, obtain the same pack from the alternate mirror on the official page and use `--zip`.
3. Inspect `actor.mhm`, `manifest.json` and `data/`. The helper takes real UUIDs from the selected parts and copies the referenced meshes, weights, materials and textures. Keep the source, date and license with the manifest. For additional wardrobe, hair or expressions, check the [official asset catalog](https://static.makehumancommunity.org/assets/assetpacks/) and each item's terms first. The helper covers system assets only. Stage approved extras in the same data layout, verify their dependencies and record their rights separately. For close facial acting include Faceunits 01 targets under `data/targets/faceunits/` when needed.

## Build once in Blender

With `blender=local`, `local-blender.py check` must report MPFB. Put the actor folder at `cast/<name>` beside the scene instead of uploading it, and run build-human.py with `local-blender.py exec`. See [Blender on the user's computer](../references/local-blender.md). The steps below are otherwise the same.

1. After compute approval, check that `rigify` and `bl_ext.user_default.mpfb` can be enabled via `addon_utils.enable(module, default_set=True)` in the current project. Each step opens a fresh Blender. A pack download cannot repair a missing extension. If unavailable, use a cleared rig of comparable quality or report the exact missing dependency and stop the machine. Never silently substitute a primitive mannequin or a cartoon.
2. Use `project_upload` with the absolute actor folder as `path` and `cast/Rowan` as `to`. Wait for completion. Keep the relative paths intact. Read [build-human.py](../scripts/build-human.py), set `ACTOR` to the same id and send the script through `project_exec`. It uses the uploaded folder as a temporary MPFB asset root, imports the dressed .mhm on a Rigify meta-rig, generates controls and loads available facial targets. Inspect the `RENDR_CAST` log and verify the expected parts and usable controls. If a required facial shape is absent, resolve it before animating.
3. Set units, orientation and neutral pose. Inspect clothing, hair, shoes and weight transfer at the shoulders, elbows, knees and hips in motion. Keep stable names for the collection, body, rig, controls and materials. Preserve the source, textures and grip offsets. Verify that a fresh project step can reopen the dressed actor.
4. For dialogue, verify jaw and lip controls against the recorded audio. For a distant silhouette, focus on body pose and timing. Include the character preview in the director's Art review before starting shot animation.

## Acceptance poses

| Test | Inspect |
| --- | --- |
| Neutral front, side and three-quarter views | Height, silhouette, material identity, eyes and costume |
| Reach for the target prop | Elbow direction, shoulder volume, fingers and contact |
| Weight shift or walk | Planted foot, pelvis balance, knee bend and heel lift |
| Strongest storyboard pose | Clipping, stretched textures, camera visibility and readable expression |

Save a rig reference, approved preview frames, control names, contact offsets and known limits. Reuse the same character version across shots. Record any costume or pose change at the cut.

## Solve the interaction, then the performance

1. Make a front and side pose sheet for the neutral stance, widest reach and strongest reaction. Test the rig away from world origin. Keep constraint drivers and rig data intact. Restore the approved control pose before solving each sampled pose. If a rig needs untrusted startup code, choose a compatible rig.
2. Place a named socket on the prop. For an object driving the hand, derive the wrist from the evaluated socket transform and a saved grip offset on every keyed frame. Keep the elbow pole on the character's own side. For a hand driving the object, attach the prop to the hand instead. Avoid cyclic dependencies.
3. For precision contact, measure the evaluated fingertip or grip surface in world coordinates against the target. Correct the wrist offset, finger curl and thumb opposition until contact reads at the delivery scale. Use a tolerance small relative to the prop. A gap invisible on a door handle can be larger than the entire button in a macro shot.
4. Set the body, wrist, fingers and prop on the same frame grid. Sample approach, contact, the fastest move and release, including in-between frames. Sparse finger keys over a dense wrist path can produce a one-frame slip. Check for elbows flipping and cloth breaking at the shoulders. Inspect from the camera and a side view.
5. Direct a reaction in separate beats. Let the gaze find the clue, narrow the eyelids, turn the head, then let the breath and torso respond. Give a second character different timing. With dialogue, use the speaker's own stem for jaw energy, refine important mouth shapes and let listeners react without mouthing the line.
