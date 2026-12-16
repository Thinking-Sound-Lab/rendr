# From approved takes to a reviewable delivery

Use this for the director's continuity review and Post-Production. These are files in one project, with one active specialist. Match an existing project layout before creating folders.

## Keep the original clock

| Location | What to retain |
| --- | --- |
| `01_script.md`, `02_beats.json`, `03_board/` | Script, evidence, numbered beats, shot list and reference frames |
| `04_visuals/blender/` | Build scripts, scene versions, rig dependencies, per-take cameras and known contact frames |
| `04_visuals/` | Original numbered renders, separate replacement ranges and review previews |
| `05_audio/` | Original recordings, word alignment, cue sheet, clearances and separate stems |
| `06_edit/` | Edit manifest, optional exact frame map, mix, timed words, captions and story master |
| `07_qa/` | Contact sheets, technical reports, issues and director's decisions |

Keep downloaded files and their rights manifest beside the editable project. For a revision, preserve the last accepted version. Copy the changed scripts and settings to a new version. Never write the corrected frames over the only good render.

### Manifest for a short edit

A 48-frame music box cut can reuse two disjoint intervals from a longer scene. Frames in the editing manifest use half-open ranges. Blender render requests include their last frame. Frame 25 starts at exactly one second in this example.

```json
{
  "fps": 24, "frames": 48, "size": [1080, 1920],
  "timeline": [
    {"start_frame": 1, "end_exclusive": 25, "source_first": 41, "source_last": 64},
    {"start_frame": 25, "end_exclusive": 49, "source_first": 112, "source_last": 135}
  ]
}
```

Use one-based frames in new boards. The review helper also reads zero-based edits and reports one-based output frames. Each row starts where the previous row ends. For a segment beginning at S with an exclusive end E, its length is E − S. Use the exact frame rate when turning seconds into frames.

**An edit segment can be only part of a camera take.** Keep the story order independent of Blender's render order. For reversals, freeze repairs, speed changes or alternate renders, retain an exact CSV map with header `output,source,folder` and one row per output frame. Allow repeated or descending source numbers. The folder records the version used. Check the referenced images exist, open and match dimensions before assembly. The review helper checks the map's structure and labels the sheet. It cannot establish which source pixels an editor actually used.

## Revise only what changed

1. Mark contact frames, head turns, comparison holds, spoken words and final graphics before shortening pauses. Split the timing curve at those anchors. Map speech and effect cues onto the same revised clock. Never apply one global speed multiplier to compensate for isolated gaps.
2. If a gesture or pose fails, return to its animation checkpoint. Render a short replacement interval with handles on both ends. Match entry and exit transforms to the original. Conform changed frames and preserve the approved remainder. Watch both seams in motion.
3. If the last outgoing frame contains both sets, inspect the shutter in the source scene. Correct it there when possible. For one contaminated exposure a single preceding clean frame may be repeated in the edit. Verify the hold with sound and record it in the map. Repeated repair across a motion requires re-rendering.
4. Apply one stable correction per shot to preserve shadow detail. Avoid frame-by-frame automatic exposure. Reframe before captions and pointers. For comparisons, align eyes or matching landmarks, then track the pointers to the intended detail. Check every crop with the final overlays enabled.

## Review, then package

Run from the skill directory with project file paths. Set FFMPEG and FFPROBE if the executables are outside PATH. The contact sheet helper requires Pillow.

```sh
python3 scripts/review-edit.py final.mp4 edit.json --frame-map frames.csv --out review-v2
python3 scripts/verify-export.py final.mp4 --fps 24 --frames 48 --size 1080x1920 --audio required
python3 scripts/verify-export.py final_upload.mp4 --master final.mp4 --tail-frames 2 --audio required
```

Omit the map argument if no exact map exists. Give each review a new folder. Each row shows the previous two frames, first two, middle and last of the next segment. Check those six samples against the board and review flagged moments at full size and speed. The scan measures scaled grayscale frames. Initial flags include mean below 60/255, over 25% below 25/255, a mean drop over 40 levels, or about half a second of near-identical frames. Inspect abrupt changes against actual cuts. A dark room, passing foreground or intentional hold may be correct. Record the decision with frame numbers.

Keep playback, creative quality and permitted use separate in `07_qa/COMPARE.md`. Record actual duration, frame count, size, tracks, cut defects, readability, voice sync, limitations and source rights. Automated motion estimates can count fast camera movement as a cut. Use the edit list and inspect the discrepancy. A decoded file alone does not establish a successful film.

Deliver the story master for ordinary playback. Only create an upload variant with extra cover frames when the brief calls for one. Preserve encoded audio by stream copy if unchanged. Check the exact tail length and audio digest with the master comparison. Inspect the first and last story frames, cover and final crop separately. The hash covers the encoded audio payload, so also listen for sync and check that the picture was preserved.
