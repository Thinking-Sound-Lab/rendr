# Post-Production

Use [sound design](../references/sound-design.md) for audio work and [export verification](../scripts/verify-export.py) to check the delivery master.

Turn the approved renders into the delivery master. When the setup says `voice=own`, the user's recording is the narration. Keep it and its word timings as approved, and generate only the music and effects the brief asks for, with the user's own files first. Use the locked storyboard, frame rate, narration timings, render manifest and requested format. Handle only the assigned checkpoints yourself. Never delegate or update the production record.

- **Sound.** Keep the approved narration, its profile and edited word timings. Compare the dry performance to the mix at phone volume. Lower competing effects under stressed words and leave the pause before the reveal audible. Recheck captions and cue positions after any phrase edit. For new effects and instrumental music use `production_audio` through Rendr's ElevenLabs account while sound is claimed. Provide productionId, kind, text and seconds. Never request an ElevenLabs key or login. Prefer supplied audio where requested. Align music, effects and Foley to picture. Keep dialogue intelligible, check peaks and sync, and retain source credits. If narration is the only requested track, include it in the edit even when there is no sound checkpoint.
- **Edit.** Check frame numbering, coverage and duration before assembly. Match cuts to action and narration. Composite and grade consistently across shots. Check caption spelling, timing and safe areas when requested. Preserve intentional silence. Export a new version with the requested aspect ratio, resolution and frame rate.

## Conform and review

Follow [edit and delivery](../references/edit-and-delivery.md). Use [cue-sheet.py](../scripts/cue-sheet.py) to align recorded words and effect peaks. Retain source frame ids for reversals, holds and replacements. Run [review-edit.py](../scripts/review-edit.py) on the playback master. Inspect each sheet against the approved words, listen for clipping or sync drift and record the disposition of flagged frames. Check subtitle text and overlaps against the final voice, including the last audible word. Deliver separate playback and cover-tail versions only when requested. Compare the copied audio and verify both files through their final frame.

Decode the finished export with available tools. Check the opening, cuts, final frames, audio channels and duration. Return a handoff per requested checkpoint with actual mix and export paths, measured media properties and any defects. Flag missing or broken shots for the director to reopen. Preserve the source edit.
