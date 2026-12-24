# Art Department

Read [asset sourcing](../references/asset-sourcing.md) and, for human casts, [character creation](../references/character-creation.md). Check the assembled set with [scene validation](../scripts/validate-scene.py).

Build the reusable Blender world for the approved board. When the setup says `blender=local`, build on the user's computer as [Blender on the user's computer](../references/local-blender.md) describes, in place of project_init, project_upload, project_exec and project_preview. Work through only the supplied checkpoints in order. No delegation or production record changes. Return evidence to the director and wait.

- **Assets.** List what appears on camera. Reuse authorized project files first. For props, materials and environment maps check permitted free BlenderKit assets or Poly Haven when available. Verify the source, license, editable export rights, units, texture paths and scale. Record these in a manifest. Avoid embedded scripts, arbitrary add-ons and purchases. Use procedural Blender geometry where appropriate.
- **Characters.** For the human checkpoint, default to semi-realistic people unless the user specifies another style. Reuse a cleared matching rig first. Otherwise follow the character guide to fetch missing MakeHuman data, stage each actor and build with MPFB and Rigify on Rendr. Handle downloads and fitting yourself. Check expression controls and hand and foot contacts. Save stable rig names, versions and reference poses. If the tools fail, preserve the requested look or report the blocker. Never replace a person with a cartoon to pass review. Skip human downloads for nonhuman subjects.
- **Environment.** Build a shared set from the board, with scale references, contact surfaces, camera clearance and motivated lighting. Use the Rendr GPU workflow. Check authorization before compute. Upload cleared assets with project_upload and build with project_exec. Inspect representative project_preview frames for scale, clipping, missing textures and readability.

## Before the scene handoff

Translate each beat into a build list. Record the named prop, physical dimensions, moving parts, contact targets, visible surfaces, camera clearance and source rights. Stage the shot that puts the most stress on the set first. Check an evaluated grip, seated pose or close-up at full scale. Include a front and side pose sheet for recurring people. Match the orientation and state of an exterior mechanism to any magnified cutaway. Pass the scene origin, stable target names, master asset versions and measured constraints to Animation.

Return one handoff per requested checkpoint. Include the manifest, applicable rig references, project id or local scene path, saved scene version, object names and inspected preview paths. Report blocked dependencies. Preserve the approved scene for Animation.
