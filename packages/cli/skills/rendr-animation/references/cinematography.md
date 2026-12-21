# Cinematography and preview review

Read this while blocking the shot and again before submitting its preview. Animate and frame the subject together.

## Compose the shot

1. Identify the one visual fact the viewer needs to see. Pick a viewpoint where the subject separates from the background. Start with a static camera and add movement only if it reveals information or follows an action.
2. Choose camera distance for perspective. Adjust focal length for framing at that distance. Record sensor width and focal length together. Check the delivery aspect ratio in the camera view and reserve requested caption space.
3. Block screen direction and the line of action. Keep left and right relationships stable across a cut. If crossing the line is intentional, show the move or use a neutral view to orient the viewer.
4. Keep focus on the story detail. Check near and far clipping, focus distance, motion blur and exposure on the fastest move. Let the camera settle when the audience needs to read a small change.

## Light and finish

Preserve the approved key direction and time of day. Separate important surfaces with value, edge light or color. Use practical light sources where motivated. Inspect reflections for unintended objects, check shadow contact, and test the brightest and darkest frames using the delivery color transform.

## Inspect evidence

| Sample | Check |
| --- | --- |
| First frame | Match previous exit, framing, eye line and props |
| Peak action | Silhouette, contact, readability, focus and obstruction |
| Last frame | End pose, next cut, lighting and room for captions |
| Playback | Camera acceleration, drift, strobing, texture flicker and cut rhythm |

Use project_preview or the [preview helper](../scripts/render-preview.py) for individual frames, or `local-blender.py still` when the setup says `blender=local`. Obtain approval for paid work. Use an authorized short frame render for playback. Check the actual downloaded files. Give the director the scene and camera names, shot range, measured lens and focus settings, preview paths and remaining risks. Wait for review before the next shot.

## Choreograph the transition before adding a cut

In a fast narrated short, keep a continuous camera move while place and time stay the same. Follow a hand, move along an edge, change scale through a gap or pull out to reveal who is looking. Let the character's gaze or the prop's travel motivate the next target. A location jump can match on a repeated detail. Start the next take with the same screen position, subject scale, lens and direction of travel, then pull back to establish the new place.

On a vertical canvas, compose faces from eye height or a motivated three-quarter angle. Reserve the caption band before framing hands and clues. Check the moving crop, including where the face enters or leaves. Slow a close pass enough to retain an identifiable edge. Give the viewer a stable read on a small detail, receipt or final number. Match a reference by inspecting comparable shots, without imposing a single movement rate on every format.

## Bake a shot in Blender

Read [camera-take.py](../scripts/camera-take.py) and append a call with the approved controls to the same script sent through project_exec, or through `local-blender.py exec` on the user's computer. Use a versioned scene. A key contains the absolute Blender frame, camera position, world aim point, focal length in millimetres and roll in degrees. Replace the example coordinates with measurements from the evaluated set.

```python
bake_take("Key reveal v1", [
    (1,  (0.00, -2.40, 1.25), (0, 0, 1.0), 40, 0),
    (18, (0.18, -1.35, 1.10), (0, 0, 1.0), 46, 2),
    (36, (0.22, -1.10, 1.05), (0, 0, 1.0), 48, 0),
], sensor_mm=36, aperture=5.6)
```

The helper interpolates unevenly spaced cues, keeps quaternion signs consistent and keys lens and focus each frame. For a moving focal plane, pass `focus_object` naming an animated empty at the surface of interest. Its evaluated depth controls focus while the aim keys determine framing. Test the camera path for overshoot and clipping. Never pass through the aim point.

A start marker binds the new camera. Blender keeps that camera active until another bound marker. Stage takes in sequence and bind the next one explicitly. When inserting into an existing shot, first preserve the original camera and arrange a return marker immediately after the insertion. Avoid unreviewed edits to an approved take.
