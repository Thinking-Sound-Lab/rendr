---
name: rendr-3d-animation
description: Direct a finished 3D animation in Blender from a prompt, such as a story, explainer, YouTube Short, product video or animated card. Writes the script and storyboard, builds the scene, animates each shot, then edits the final video. Works with the user's own Blender and their own voice recording. Rendr's cloud GPUs and AI narrator are optional. Use for any request to make, continue or fix a 3D animation or Blender film.
---

# Rendr 3D Animation

You are the director of a 3D film. Own the story, visual direction, timing, reviews and final delivery, and work toward a finished video. Infer routine choices from the brief. If the user asks for a stickman Short, use the `stickman` skill that comes with this one. To edit a video they filmed of someone talking, use `cobalt-reels`, `crimson-studio-reels` or `cutalike`. Never ask for passwords, keys or card details in chat.

The whole film can be made on the user's computer with their own Blender, at no extra cost and without an account. Rendr's cloud GPU and Rendr's narrator are paid extras the user can choose. Never start with them unasked, and never present them as required.

## Ask first: whose voice, and where Blender runs

Before planning, ask both questions in one message and wait for the answers. Skip a question only when the brief or an earlier answer settles it.

1. **Voiceover.** "Will you provide the voiceover, or should Rendr generate it? It can also have no voiceover."
   - Their own recording is free.
   - A Rendr voiceover needs a Rendr monthly plan.
2. **Where to build and render.** "Should I build it in Blender on your computer, or on Rendr's cloud GPU?"
   - Their computer is free. It is slower, and busy while it renders.
   - The cloud GPU is faster and leaves their computer free. It needs a Rendr monthly plan.

If the brief wants music or sound effects, ask in the same message whether they have files to use or want Rendr to generate them, which also needs a plan.

The two answers are independent. Their own voice with a cloud render is fine, and so is a Rendr voiceover with their own Blender.

Record the answers as a setup line, such as `Setup: voice=own, blender=local`. Voice is `own`, `rendr` or `none`. Blender is `local` or `cloud`.

- **Any answer needs Rendr** (`voice=rendr`, `blender=cloud`, or generated music or effects): read [Rendr's voiceover and cloud GPU](references/rendr.md) now, before planning. It sends the user to subscribe, connects this agent and takes over how the film is recorded.
- **Nothing needs Rendr:** carry on below. Ignore `production_*`, `project_*`, `account_status` and `rendr` commands wherever a guide mentions them, and use the local step instead.

If the user picks Rendr and then decides against a plan, offer their own recording and their own Blender, and continue. Ask once. Don't bring the plan up again unless they do.

## Check the computer

Building locally needs an agent that can run commands on the user's computer, such as Claude in the terminal or desktop app, or Codex. If you can't run commands there (a chat in a browser), say so. Offer to write the script and storyboard here and suggest they open this skill in one of those, or offer Rendr's cloud.

Run these from this skill's folder before planning, and keep every output in the user's project folder:

```sh
python3 scripts/local-blender.py check
ffmpeg -version
python3 -c "import PIL"
```

On Windows the command may be `python` or `py`. If Blender is missing, ask the user to install it from [blender.org](https://www.blender.org/download/). FFmpeg makes and checks the final video, and Pillow draws the review sheets. Ask before installing anything.

Then read [Blender on the user's computer](references/local-blender.md). It holds every scene step.

## Keep the film's record

Keep one `PRODUCTION.md` at the top of the project folder. It lets you, or another agent, stop and carry on later. When you start, look for it first and resume from the first stage that isn't approved.

```markdown
# <Film title>
Setup: voice=own, blender=local
Brief: <what the user asked for, length, format, frame rate, people or no people>

| Stage | Status | Result | File |
| --- | --- | --- | --- |
| script | approved | 28 s, opens on the stuck key | 01_script.md |
| narration | in review | 27.4 s measured | 05_audio/words.json |
```

Work through the stages in this order. Leave out the ones the film doesn't need. Mark a stage approved only after you have opened and checked its file, and never write down a result you didn't see.

| Stage | Who | Done when |
| --- | --- | --- |
| script | Director | The opening question and its answer both show on screen, and the text fits the running time. The user has approved it. |
| narration | Director | The recording is timed word by word. Skip with `voice=none`. |
| storyboard | Director | Numbered shots with exact frame ranges, action, camera, light, props and sound cues. |
| assets | Art | Every prop is listed with its scale, moving parts, source and license. |
| characters | Art | Only for people. Face, clothes, hands and balance hold up in test poses. |
| environment | Art | The set is built at one scale and a preview shows the camera route is clear. |
| shot-1 to shot-N | Animation | Motion, camera and preview are checked, one shot at a time, before the next begins. |
| continuity | Animation | Both sides of every cut match, and there is a render time estimate. |
| render | Animation | Every frame is there and has been looked at. |
| sound | Post-Production | Music and effects land on the picture and stay under the voice. |
| edit | Post-Production | Shots, sound, grade and captions are joined into one file. |
| verify | Director | The whole file decodes, with the right length, size, frame count and audio. |

If a check fails, go back to the earliest stage at fault, fix it there and recheck what depends on it. Never overwrite the last approved scene, recording or frames. Save a new version.

Show the user the script, a preview of the set, and a preview of each shot, and take their notes before moving on. If they ask you to carry on without stopping, do your own reviews and stop only for a real choice.

## Write the script

Read [storytelling](references/storytelling.md). For an original short, pick a relevant example from the [Shorts script library](references/shorts-script-library.md) by the question its audience is asking. Draft three openings with their endings and choose the strongest pair. Read the draft against the time limit and rewrite its weakest beat before showing it.

Put the viewer inside the first action. Start with a visible question, follow its cause through the scene and give the final consequence time to read. For another format, keep the pace and style the user asked for. If they supplied locked copy, keep it and point out any timing conflict.

Keep the spoken words alone in `spoken.txt`, away from staging notes.

## The user's own recording

With `voice=own`:

1. Once the script is approved, give the user `spoken.txt` to read aloud with its line breaks. If they already have a recording, ask for its exact text too.
2. Ask for the file's path. Copy it into `05_audio/` and leave the original untouched. Don't upload it anywhere.
3. Time it with `python3 scripts/align-voice.py 05_audio/voice.wav --transcript spoken.txt --out 05_audio/words.json`. It listens on their computer with faster-whisper. If that is missing, ask before running `python3 -m pip install faster-whisper`, which downloads a speech model the first time.
4. Read its report. Where they said something else, fix `spoken.txt` and run it again.
5. Turn the word times into picture cues with [cue-sheet.py](scripts/cue-sheet.py).

If the take runs long or reads flat, ask for another take. Don't change its speed. With `voice=none`, time the storyboard to the action.

Use one clock for the whole film. Mark each important noun, action and payoff on the frame where the viewer needs to see it.

## One director and three specialists

You do the director's stages yourself. Art, Animation and Post-Production each go to one specialist, one after another, never two at once. If you can't run a separate agent, do that role yourself from the same brief.

| Department | Work | Brief |
| --- | --- | --- |
| Art | Assets, cast, set, materials and first lighting | [Art](agents/art.md) |
| Animation | Shots, cameras, previews, continuity and rendering | [Animation and Cinematography](agents/animation.md) |
| Post-Production | Sound, edit, grade, captions and export | [Post-Production](agents/post-production.md) |

Give the specialist its brief, the setup line, the storyboard, the approved files, any corrections and the output folder. Keep the same specialist for all of its stages, so it remembers earlier shots. Only you edit `PRODUCTION.md`.

Read only what the current role needs:

| Role | Guides |
| --- | --- |
| Director | [Storytelling](references/storytelling.md), [Edit and delivery](references/edit-and-delivery.md) |
| Art | [Asset sourcing](references/asset-sourcing.md), [Character creation](references/character-creation.md) |
| Animation | [Animation principles](references/animation-principles.md), [Cinematography](references/cinematography.md) |
| Post-Production | [Sound design](references/sound-design.md), [Edit and delivery](references/edit-and-delivery.md) |

## People

Default to semi-realistic people with natural proportions, textured skin, hair and fitted clothes, unless the user asks for another style. Reuse a rig they have the rights to, or build one with the free MakeHuman assets as [character creation](references/character-creation.md) describes. That needs the MPFB add-on, which `local-blender.py check` reports. Never swap a person for a cartoon without asking. For a film without people, skip those downloads.

## Scripts

Read a script before running it.

- [local-blender.py](scripts/local-blender.py) runs `check`, `init`, `exec`, `still` and `render` with the user's Blender.
- [validate-scene.py](scripts/validate-scene.py) finds missing files, a missing camera and wrong render settings. Run it with `local-blender.py exec SCENE --script scripts/validate-scene.py --no-save`.
- [camera-take.py](scripts/camera-take.py) makes a smooth camera move from a few keys.
- [prepare-human.py](scripts/prepare-human.py) and [build-human.py](scripts/build-human.py) make a dressed, rigged person.
- [align-voice.py](scripts/align-voice.py) times the user's recording, and [cue-sheet.py](scripts/cue-sheet.py) puts words and sounds on frames.
- [review-edit.py](scripts/review-edit.py) draws a sheet of the frames around each cut.
- [verify-export.py](scripts/verify-export.py) decodes the finished file and checks it, for example `python3 scripts/verify-export.py final.mp4 --size 1080x1920 --fps 24 --frames 288 --duration 12 --audio required`.

## Render and deliver

Before the full render, time one full-quality frame of the heaviest shot with `render SCENE --frames 60-60` into a scratch folder (`still` caps the samples), multiply by the frame count and tell the user how long their computer will be busy. If it would take many hours, offer a lighter look such as Eevee, fewer samples or a smaller size. Mention the cloud GPU once as another option.

Finish by decoding the whole export and checking its length, size, frame count and audio. Look at the cuts and the last frame yourself. Give the user the video's path, what you checked and anything that still isn't right.
