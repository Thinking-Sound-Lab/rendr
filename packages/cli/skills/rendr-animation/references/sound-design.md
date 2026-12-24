# Sound design and final mix

Read this in Post-Production. Start with the approved timing, final frame manifest and permitted audio. Preserve deliberate silence. If narration is the only requested track, include it in the edit even when there is no sound checkpoint.

## Generate only the missing clips

Rendr signs requests to ElevenLabs on the server. Use the existing Rendr sign-in. Never ask for an ElevenLabs account, API key, voice ID or local credentials. Use the supplied take when the brief calls for it. Preserve silence when requested.

## Narration profile

Check `production_voices` or `rendr audio voices` before generating. Follow an explicit voice request or the previously approved narrator. For a rhythmic short, pass `voice` as `jeremy`. For another genre choose an appropriate available narrator. Omitting the voice selects the server default.

For Jeremy – Friendly Guy Next Door, verify this server profile. Automatic language detection leaves the language unset. The agent sends only the voice alias and spoken script with its line breaks, alongside the production id and kind. Never send provider settings as instructions in the script.

```json
{"model_id":"eleven_v4","voice_settings":{"stability":0.2,"similarity_boost":0.75,"clone_strength":0}}
```

If the selected profile is unavailable or mismatched, report the issue to the director. Keep prior takes intact. Do not retry on an older model.

Use `production_audio` with the current productionId and one of these inputs. Work one clip at a time.

| kind | text | seconds | Assignment |
| --- | --- | --- | --- |
| narration | Spoken script only, up to 2,000 characters | Omit | Director planning, before storyboard |
| effect | One audible event, perspective and decay, up to 450 characters | 0.5–30 | Post-Production sound |
| music | Instrumentation, tempo and dramatic arc, up to 450 characters | 3–60 | Post-Production sound, instrumental only |

For CLI hosts put just the text in a UTF-8 file. Run the appropriate command without `--yes` to validate locally. Add `--yes` to generate the selected clip within the authorized brief.

```sh
rendr audio voices
rendr audio narration "$PRODUCTION_ID" --file spoken.txt --voice jeremy
rendr audio effect "$PRODUCTION_ID" --file click.txt --seconds 1.5
rendr audio music "$PRODUCTION_ID" --file score.txt --seconds 20
```

Keep the MP3 at `file` and any narration alignment at `wordsFile` with its adjacent `profile.json` together in a unique take folder under `05_audio/`. Listen before accepting a take. Use `wordsFile` directly with `--words` only when the voice timing is unchanged. For automatic effect peak detection, decode a copy to 16-bit PCM WAV first. Otherwise enter the measured peak manually.

Use the approved clip again for recurring cues. An identical request in the same production can return the cached take. Check local files and production status before retrying a failure. An attempt can count against the daily allowance even if the provider fails. If the tool is missing, disabled or out of allowance, report that to the director and preserve the current edit.

## Spot the film

Watch once muted and mark visible causes of sound. Separate dialogue, ambience, synchronized effects, incidental movement and music. Keep a cue sheet with source, rights, start frame, end frame, gain intent and fade. For a one-based frame range, a cue on frame 49 at 24 fps starts at two seconds.

| Cue | Placement | Purpose |
| --- | --- | --- |
| Room tone | Across related shots | Maintain one acoustic space |
| Key click | Frame of contact | Explain the release |
| Music-box phrase | Just after release | Pay off the motion |

## Mix against picture

- Anchor dialogue to the measured recording. Edit breaths and noise carefully. Keep consonants intelligible under effects and music.
- Match acoustic distance and perspective to the camera. Layer a transient, body and decay only when the event needs them. Carry ambience across cuts with short fades.
- Automate music and effects around important words. Check the mix on headphones, a small speaker and in mono. Listen for clipping, phase loss, abrupt tails and sudden level jumps.
- Use the requested delivery loudness and channel format. Document measured loudness and peak levels when the available tools support them. Keep an editable mix and a source credit list.

## Deliver

Check sync at the beginning, middle and final cut. Listen to the actual encoded export. Run [export verification](../scripts/verify-export.py) with the expected frame count and audio policy. A decoded audio stream alone cannot prove it contains the right mix. Report the mix path, export path, duration, channel count and any issues to the director.

## Turn a recorded reading into cues

Keep the voice take and script version together. Preserve separate speaker stems for dialogue. Check stress on the important word, relative level and the decay of each phrase before filling gaps. A perfectly even reading can hide a reversal. Try a new delivery of the line before attempting to create a performance with volume automation.

For the user's own recording, make the word times with [align-voice.py](../scripts/align-voice.py) and the approved script. Use [cue-sheet.py](../scripts/cue-sheet.py) with final word times and the approved frame count. Accepted word files are an array of `{"w":"turn","start":0.4,"end":0.7}` records, an object with that array under `words`, or rows of `["turn",0.4,0.7]`. Times are seconds on the edited recording. Supply only spoken text to the optional transcript check. It compares letters and numbers in sequence, ignoring punctuation and spacing. Resolve numbers, contractions and any mismatches against the actual voice. If automatic transcription invents a rapid string of words over a final effect, check the isolated recording and correct the alignment.

For a click or snap, align the transient with the actual contact frame. Audio files often start with a lead-in. A peak 45 ms into the effect belongs 45 ms before the contact on the timeline. For layered or sustained sounds mark the perceptual onset manually. The automatic option finds the loudest absolute sample of a short 16-bit PCM WAV.

```json
[
  {"name": "first click", "frame": 13, "peak_seconds": 0.045},
  {"name": "second click", "frame": 21, "wav": "click.wav"}
]
```

```sh
python3 scripts/cue-sheet.py --fps 24 --frames 48 --words final.words.json --transcript spoken.txt --events events.json > cues.json
```

Output frames are one-based. Place each clip at clip_start_seconds after trimming trim_head_seconds from its start. Check every repeated contact separately. If adding a count graphic, give it the same cue and end the narration caption before it so the two do not collide. Inspect word breaks at phone size. Preserve essential labels, comparison marks and payoff graphics in the clean version even if narration captions are optional.
