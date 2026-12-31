---
name: cutalike
description: Cutalike. Edit a talking-head video in the style of a reference reel, shot for shot - same framing, cut pace, on-screen type, opening effect, screen-demo inserts, loudness and sound effects - and deliver finished 9:16 and 1:1 files. Studies the reference frame by frame, tightens the speech (English, Hinglish and other languages), builds the picture in HyperFrames and mixes voice, music and effects on the user's computer. Use when the user types /cutalike, and whenever someone gives their own footage plus a second video and says things like "edit my video like this one", "same style as the reference", "copy this reel's editing", "edit it 1:1", "make it look like this creator", or asks for a punchy Instagram Reel or YouTube Short of themselves talking about an app, even if they never say "style" or "reference" and even if they only name two video files.
---

# Cutalike: match a reel's style

The user brings two videos: **their own** (someone talking to camera) and a **reference** whose editing they love. The job is their words and their product, cut the way the reference is cut. What makes it feel "the same" is mostly invisible in a single still: how long shots last, how the camera drifts inside them, when type appears relative to the spoken word, where the bass enters. So measure the reference first and build to those numbers.

The style is what gets matched: how it is framed, cut, timed and mixed. The reference's footage, words, face, voice and music belong to someone else and never go into the user's reel.

Everything runs from one file, `spec.json`, that describes the reel in output frames. The scripts turn it into media, picture, sound and checks, so a change of mind is an edit to the spec and a re-render, not a rebuild. `assets/example-spec.json` is a complete finished reel; read it before writing one. Field by field: `references/spec.md`.

## Before starting

Work out, and ask only what you can't find:
- **Which file is which**, and what "1:1" means. It can mean "exactly like the reference" or "square". Look at the reference: if it is a square picture on a black 9:16 frame, both are true. `export.py` gives both shapes, so this rarely needs a question.
- **The product** being talked about and where its real visuals are (site, demo videos, repo). Use real screens; invented UI looks fake and misleads.
- **The music.** A track the user has the rights to, with the same kind of build and drop as the reference's, or none, so they can add the song in the app when they post. See `references/sound.md`.

A Mac may block `~/Downloads`. If a read says "Operation not permitted", ask the user to move the files into the project folder.

```bash
S="<this skill's folder>/scripts"
source "$S/env.sh"                       # says what is missing, and the command that installs it
bash "$S/start.sh" reels/first ; cd reels/first
```
It works on a Mac or Linux computer with FFmpeg, Node 22 and Chrome, Edge, Brave or Chromium. The rest (Python packages, HyperFrames, GSAP and a speech model) goes into `~/.cache/cutalike`: about 2-3 GB with the model for Hinglish, less for English. Ask before each download. Nothing the user filmed leaves their computer. Run every script from the working folder, and `source` env.sh again in each new shell.

## 1. Study the reference

```bash
python $S/study.py "<reference>" ref
python $S/transcribe.py "<reference>" ref/words.json en
```
You get the cuts, shot lengths, picture area, loudness, bass per second, and labelled sheets. Look at **every** sheet, including `opening.jpg` (the first 12 frames often hold a flash or glitch that lasts 3-6 frames and is invisible at normal sampling) and `cuts*.jpg`.

Write down, with numbers: picture shape; shot length by kind; the zoom inside talking shots (compare face size at the start and end of a shot) and the punch between them; each kind of insert; type (fonts, size relative to the picture, position, which words, how they enter and leave, colour or blend); where bass enters and stops; which moments have effects. `references/boxed-square-style.md` has these measurements for one reference already. Check whether the new reference is the same family before reusing them.

Match the *role* of each shot with the user's own material. If the reference shows a tweet, show the user's real web page being highlighted; do not fabricate a tweet. If something has no equivalent (a prop, a location), leave it out and say so at the end.

## 2. Choose the words

```bash
python $S/transcribe.py "<user video>" words.json hi      # hi for Hinglish, en for English
```
People restart lines and leave long pauses, so a 100 s take is usually a 20-25 s reel. Keep the best take of each thought, in an order that makes sense on its own, without changing what the person means. Cut inside the silent gaps it prints, about 0.03-0.06 s before the first sound.

If it prints UNRELIABLE for a stretch, the recogniser looped or skipped speech there. Re-run just that stretch (`... hi START END`) before deciding what was said.

Each segment is `[source second, output frames]`. At speed `rate`, `frames = seconds / rate * 30`. 1.125x is a good start: quicker, and still their voice. Word times are good to about 0.1 s; the gaps are exact.

## 3. Lay out the shots

Write `shots` so they cover the edit with no gaps; the scripts refuse a spec that has any. Principles that came from getting it wrong:

- **Show the thing on the word.** The insert starts as the word is said, not after.
- **Never let a talking shot cross a dialogue cut.** The mouth would jump. Use the cut for a zoom punch (about 15%) or hide it under an insert.
- **Nothing is ever still.** Talking shots drift in 4-10%. Demos get a camera move with depth: tilt, travel, ease. A flat screen recording with a slow zoom reads as cheap next to the reference; this is what people notice first.
- **Look at the source second before using it.** Demo clips have dead time, half-open menus, a "Play" button about to be pressed. Pick `from` and `speed` so the action finishes inside the shot.
- **Frame a panel so its meaning is in view.** If a wide panel is cropped, the camera should travel to the important half; if it has two halves that matter, scale it down.
- **Type is rare and short**: 2-3 words landing on the spoken words, not subtitles, unless the reference subtitles. Keep it off busy demo shots.
- **Closing line: at least 2 s fully on screen.** It is the call to action. Ask or check what it should say, such as comment "Keyword".

## 4. Build the sound

List `sfx` on the frames where something visibly happens. Get the music as described in `references/sound.md`. The mixer sets the music by comparing it with the voice in the 250 Hz-8 kHz band, because that is all a phone speaker plays: a bed that is mostly sub-bass measures fine and is inaudible on a phone.

## 5. Render

```bash
python $S/media.py              # or: media.py shot_id  to redo one
bash $S/render.sh draft         # quick look: build/draft.mp4, leaves the exports alone
bash $S/render.sh               # final: both shapes in build/new, leaves the exports alone
python $S/check.py hi           # hi/en: re-transcribes the finished mix
python $S/export.py deliver     # after step 6: puts them in the working folder, over the last ones
```
`render.sh` stops with CHECK, RENDER or SOUND FAILED and the reason, and makes no export. Errors in the design (type over type, something off the frame) don't stop a draft: look at them there, fix them, and use `render.sh anyway` only for ones that are meant.
`page` shots need a `page/` folder (start from `assets/page`). Panel shots need `hf/assets/wall.jpg`, a still wide enough to drift over.
Media, render and check each take 1-2 minutes for a 23 s reel, so do other reading alongside them.

## 6. Judge it

`check.py` measures lengths, loudness, frozen or black frames, and transcribes the finished mix: compare that with the lines you chose, since a missing one means a bad cut or music too loud. Then use your eyes on `qa/shots*.jpg` (first, middle and last frame of each shot), `qa/titles.jpg` and `qa/opening.jpg`, side by side with the reference sheets. Typical faults, all real ones:

- type unreadable over pale curtains, stripes or hands (each title has a soft dark floor; raise `dim`)
- a title overlapping the object above it, or its second word flashing for a few frames before a cut
- first or last frame of a shot showing the neighbouring shot
- a panel cropped so its label is cut mid-word
- private details in demo footage: names, revenue, messages. Point them out to the user even when the clip is already public.

You cannot hear the result. Say so, and tell the user which second to listen to (the music join, printed by the mixer).

## 7. Deliver

Once the check passes and the stills look right, `export.py deliver` moves `<name> - 9x16.mp4` and `<name> - 1x1.mp4` from `build/new` into the working folder. It refuses files `check.py` has not seen or found problems in; `export.py deliver anyway` is for problems the user has accepted. Send them, then say briefly: how long the take became, what text you added that they never said, claims or figures on screen they should be happy to stand behind, where the music comes from, and what from the reference could not be matched. Posting is a separate request.

For later tweaks ("change the ending", "music louder"), edit `spec.json` and re-run only what changed: text needs `render.sh`; sound alone needs `mix.py` then `export.py`; a different clip needs `media.py <id>` first. Then check and deliver as before: until then the last approved files stay as they are.

## Rules of thumb for real people

Grade, crop, zoom and speed are fine. Do not alter the speaker's face or body, put words in their mouth by splicing half-sentences, or show a company's logo beyond what the user's own site claims.
