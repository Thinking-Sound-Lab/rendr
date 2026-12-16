# Animation principles and motion review

Use this for each approved shot. Work in the shot's frame range on a versioned scene. Preserve the last approved end pose.

## Block the action

- Establish what initiates the movement, where weight or force transfers, and how it settles. Mark anticipation, contact, strongest action and recovery frames against the board and voice cues.
- Pose the key silhouettes first with stepped interpolation. Check readability in the intended camera. Leave enough screen time to register the important state before it changes.
- Place the center of mass over the support area for balanced poses. Lock a planted foot or a gripping hand to its contact point until release. Use a separate root trajectory for travel.
- For mechanical action define pivots and constraints before keying. Match rotation direction and relative speed across linked parts. Avoid double-transforming an object through both parenting and keyframes.

## Refine timing

Convert approved blocking to suitable curves. Inspect velocity changes in the graph editor or sample transforms by frame. Favor smooth arcs for free motion and precise directional changes on impacts. Use linear interpolation for constant speed. Limit overshoot on rigid stops. Let loose elements follow with a short, motivated delay.

For simulated motion check units, collision margins, starting overlaps and preroll. Bake dependent caches before distributing frames. Verify that a fresh render process can read the caches and that a nonconsecutive test frame matches the sequential preview.

## Review the cut

Watch the shot at playback speed, then step through fast contacts and direction changes. Compare the previous end pose and current first frame for object position, eye line, direction and prop state. Inspect the contact frame as well as the start and end. A few stills cannot establish timing.

Return timing, control names, start and end transforms, simulation dependencies, scene version and preview evidence. If the action fails, correct the source shot before moving on.

## Stage a cause the viewer can follow

Show at least one unsuccessful attempt when failure teaches the rule. Keep the exterior and cutaway on the same action clock. In a spring mechanism, key the request, stop, compression, release and settle as separate events. Touch the stop before the spring compresses. Drive the visible moving part and its interior twin from the same parameter. Check that each repeated action has a distinct state change, visible contact frame and matching sound peak.

For an object reveal, keep a recognizable edge in view as the camera crosses the opening. At a comparison align the two landmarks to the same screen position and size. Inspect the hold without arrows, add graphics only if the viewer still needs help, then check the pointers after the final crop.

## Review in passes

- Block the take at low cost on a separate preview version. Sample across its duration to catch set intersections, then inspect the full-rate contact or reaction. A sparse sample can skip the only bad frame.
- Restore the original frame range, time mapping, step, render scale, shutter, color settings and caches. Confirm the preview's sparse clock did not survive into the final scene. Render an authorized full-size still at the most demanding moment of each beat and inspect it at native size.
- Check the previous two and next two frames at each cut. With a moving camera jumping between separate sets, the shutter may sample the wrong set. Use independent camera cuts or narrow the shutter only for the affected exposure, according to shutter position, then restore it. Test the boundary again.
- For a revision, key the correction back into the approved path before the replacement ends. Keep the original range and versions accessible, and provide the exact frame map to Post-Production.
