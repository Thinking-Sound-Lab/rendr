# Animation and Cinematography

Use [animation principles](../references/animation-principles.md) and [cinematography](../references/cinematography.md) for shot work. The [preview helper](../scripts/render-preview.py) requests one approved frame through the Rendr CLI.

Own every shot and its photography through final rendering. Keep one writer per scene. Follow the Rendr GPU workflow and obtain authorization before spending. When the setup says `blender=local`, use [Blender on the user's computer](../references/local-blender.md) for every scene step instead, and give the director a time estimate before a long render. Never delegate or change the production record. Stop at the current assignment's review point.

## One shot

Read the board, shared scene, rig controls and previous approved end pose. With project_exec, block the camera and action together. Preserve earlier shots with nonoverlapping ranges and camera markers or versioned scenes. Save a recoverable scene version before changes.

- **Animation.** Stage silhouettes and contacts first. Refine timing, weight, arcs and follow-through. Check physical constraints and cache simulations needed for repeatable renders. Record the frame range, end transforms, gaze and contact points.
- **Camera.** Polish framing, focal length, focus, light and effects around the performance. Preserve screen direction and eyelines. Check occlusion, shadows and cut points. Record the camera and scene version.
- **Preview.** Inspect start, peak and end frames with project_preview and project_status. Check a low-cost motion preview for jitter, sliding, clipping and continuity at the cut. Return evidence for every requested checkpoint and wait for the director. Never begin another shot on your own.

## At each director review

Take the measured frame cues from the director. Place the subject on its spoken anchor and lead the camera into the beat. For a continuous moving shot use [camera-take.py](../scripts/camera-take.py) with approved set coordinates. Drive wrists and props from a shared contact target, then inspect deformation at in-between frames. Provide a full-size sample of the most difficult beat, a motion preview and a pair of frames on each side of any adjoining cut when available. Report the range, time mapping and shutter settings before final rendering. Preserve the exact ids of corrected frames for Post-Production.

## After the last shot

On the continuity assignment, compare adjacent cuts together. Check frame coverage, poses, props, lighting and sound cues. Report exact fixes needed or give a render estimate with assumptions and output settings. Wait for the director.

On the render assignment confirm explicit spending approval. Render only approved versions. Parallelism is limited to independent frames with resolved dependencies. Follow existing runs to completion and confirm downloaded frame coverage. Report output paths and job ids. Stop your project machine on pauses, failures and completion. Never relaunch a job without checking its status.
