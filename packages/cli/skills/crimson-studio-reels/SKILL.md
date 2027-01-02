---
name: crimson-studio-reels
description: Edit 9:16 talking-head reels in a dark studio look. Use for dark portrait lighting, the fast opening pullback, layered white and script captions, crimson wipes, beveled statistics, and screenshot or guide inserts timed to speech, or when the user types /crimson-studio-reels. Renders on the user's computer with FFmpeg, or into an editable Palmier Pro timeline.
---

# Crimson Studio Reels

Create a presenter-led edit with a clean spoken throughline. Use the supplied footage and wording. Treat the timing below as defaults for this look. Follow any new reference, speed, crop, music or delivery instructions first.

## Before starting

Everything runs on the user's computer and their footage stays there. Check `python3 --version` and `ffmpeg -version`. The helpers need NumPy, OpenCV and Pillow, and timing the words needs a transcriber such as faster-whisper. Ask before installing anything, and put it in the job directory (`python3 -m venv .venv`).

Ask in one message for what the brief leaves open: the take, any screenshots or screen recordings to show, the closing line, and music the user has the rights to, or none. The edit is assembled with FFmpeg ([production guide](references/production.md), "Assemble the edit"). If Palmier Pro is installed and connected as an MCP server, offer its editable timeline instead.

## Find the cut

- Inspect the existing project and timeline before revising. In Palmier Pro, use `manage_project`, `get_media`, and `get_timeline` with the exact project and timeline IDs. Preserve a snapshot or original timeline. Keep generated layers in a durable project directory.
- Inspect the takes, rotation, color and audio. Read word timings and check the waveform around retakes, seams and the final consonant. Prefer the complete hook and call to action. Keep proper names, offer details, and comment keywords exact.
- If given a reference, analyze the actual video first. Use the frame measurements and numbered sheets in [the production guide](references/production.md) to identify cuts, framing, lighting, type hierarchy, and sound. Sample both sides of each switch. Distinguish observed details from estimated fonts.
- Build a 30 fps, 9:16 Rec.709 timeline, keeping existing resolution when appropriate. For this look start with 1.125× presenter video and linked audio together. Preserve pitch. Leave examples with their own soundtrack at original speed unless directed otherwise. Apply `edit_speed` before overlays, then re-read the resulting clip positions.
- Treat ranges as end-exclusive. Map spoken cues using the actual new clip start plus the rounded source offset divided by playback speed, in project frames. Verify against speech after the edit. Avoid cumulative rounding drift.

## Compose the picture

1. Open close on the eyes, then pull back from roughly 1.60× to 1.15× over 21 frames with a fast ease-out. Use slower pushes of 8–14% over subsequent clauses. Keep eye height near 31% and leave room for gestures. Cut on a change in thought.
2. Keep warm skin and a soft practical lamp against a near-black room. Use the original setting if it works. For replacement use the bundled studio plate and the optional portrait helper in [the production guide](references/production.md), and tell the user the room is not theirs. Inspect hair, glasses, chair edges, shoulders and moving fingers on several frames.
3. Place an example after the hook and resume the presenter at the next phrase. If five seconds are requested, reserve exactly 150 frames at 30 fps. Remove duplicate captions and duck the score throughout a self-contained example.
4. On a guide cue, select a few seconds that show the title, one useful step and the result. Crop to the content, omit browser chrome, and keep narration running. For an overlay over the face, use a centered rounded panel spanning about 92% of frame width, from 7% to 69% of frame height. Keep the lower area clear for captions. Use a short eased entrance and return to camera after the phrase.
5. Cut to an off-white graphic for the strongest statistic, list or offer. Use the actual supplied screenshot for proof. Crop around the relevant popup, retain prices, expiry and material conditions, and time emphasis to the spoken number. Do not recycle a past offer or invent a result. Allow time to read it.
6. Return to camera for the call to action. Let the voice finish. If the presenter glances down or reaches toward the camera, hold a clean still for the last few frames after visible speech. Check that the held frame matches the grade and camera angle.

## Type and sound

Use the bundled Montserrat and Great Vibes fonts. Start with small, light setup text above a heavy focus phrase near 61% of frame height. Add a brief script finish on selected phrases. For panel shots lower the focus to 78%. Use a red bar that grows from right to left or an arcing underline on key words. Keep short phrases together and reveal each line as it is spoken. See [the renderer examples](references/production.md) for the exact controls.

Keep narration forward. Match example audio by ear and measurement, use short clip-edge fades, and place any original or licensed score on a separate track. The original edit used a restrained 106 BPM pulse and a few quiet swells. Avoid copying a reference soundtrack. Aim near −18 to −16 LUFS integrated and at most −1 dBTP, adjusting to the source and brief.

## Verify and deliver

Keep linked source footage, silent studio layers, proof, transparent typography and score independently removable. Pre-rendered type is editable through its saved cue commands. Without Palmier the edit file is the timeline: keep it with every layer it names. In Palmier use `import_media`, confirm ready IDs, then `add_clips` with silent visual layers above the main track. Avoid applying the presenter speed twice to pre-timed assets. Inspect the timeline at every transition, the example boundaries, graphic peaks, and the final frame. Verify complete coverage, lip sync, legible captions, and no original-background flashes.

When only editing is requested in Palmier, leave the editable timeline available for review. When an export is requested, use H.264 Match Timeline for SDR unless specified otherwise. Wait for the export job to complete. Verify the actual file with the checks in [the production guide](references/production.md) and return its path. Distinguish canvas resolution from intermediate resolution.
