---
name: cobalt-reels
description: Edit a presenter recording into a 9:16 tutorial reel with upper-screen evidence, centered white phrase captions, cobalt motion graphics, numbered chapter cards, and a sync-sound result reveal. Use for this split-screen explainer style or when the user asks for Cobalt Reels and its five sequential editing agents.
---

# Cobalt Reels

Build one finished, checked video from the user's presenter take and demonstration assets. Work in a new edit directory. Preserve the original inputs and editable sources. The user’s supplied reference and requested wording govern the edit.

## Before starting

Check the computer once: `python3 --version` (3.11 or newer), `ffmpeg -version`, `node --version`, and Chrome, Edge, Brave or Chromium for the 3D cards. The Python helpers need Pillow, NumPy and OpenCV, and timing the words needs a transcriber such as faster-whisper. Ask before installing anything, and put it in the edit directory (`python3 -m venv .venv`, `npm i puppeteer-core`). Everything runs on this computer and the recording stays on it.

Ask for the presenter take, the demo recordings or screenshots, the reference if there is one, and the comment keyword or closing line. Ask about music in the same message: a track the user has the rights to, or none.

## Run five subagents one at a time

The parent coordinates the following queue. Run **Cut → Motion → Caption → Look → Sound** in this exact order. Only one child may be active. Each profile is a complete skill-local assignment. A native worker can use it even if no global agent types are registered.

| Order | Subagent and profile | Handoff to check |
| --- | --- | --- |
| 1 | [Cut](agents/cut.toml) | Frame-accurate cuts, dialogue, timed words and reference measurements |
| 2 | [Motion](agents/motion.toml) | Demonstrations, graphic layers, shot layouts, source list and cue times |
| 3 | [Caption](agents/caption.toml) | Timed phrase captions, overlays and intentional text gaps |
| 4 | [Look](agents/look.toml) | Graded picture, framing checks and rendered inspection sheet |
| 5 | [Sound](agents/sound.toml) | Dialogue mix, music, sound effects, encoded master and verification |

Use [sequence.py](scripts/sequence.py) on macOS or Linux with Python 3.11+. The helper records state in the edit folder. The **parent** launches and waits for each child using the host's subagent tool. The helper itself only manages order and handoffs.

1. Set `SKILL` to this directory and `JOB` to the absolute edit directory. Run `python3 "$SKILL/scripts/sequence.py" "$JOB" status` to start or resume.
2. Run `python3 "$SKILL/scripts/sequence.py" "$JOB" begin cut` for the first stage. Use the reported next role in subsequent stages. The command returns the assignment and all prior handoff paths. If an active stage exists, check its worker and resume it. Never launch a duplicate.
3. Spawn one child with the exact lowercase role as its task name. Supply the printed profile, relevant user instructions, source paths, shared job and skill paths, and upstream handoffs. Use a native worker when available. The five TOML files contain the instructions to pass to each worker. Tell the child to work only in its assigned stage, preserve other changes and return the actual artifacts. Children do not delegate or advance the queue.
4. Wait for **completion** and inspect the result. An interim message or a plan does not finish the stage. For a defect, continue the same stage with specific corrections. After acceptance run `python3 "$SKILL/scripts/sequence.py" "$JOB" finish cut cut/timeline.json cut/dialogue.wav` with the actual role and actual output paths. Then begin the next stage. Stop after Sound.
5. For a revision, first stop or finish any live child. Use `rewind ROLE` in the same command to reopen the earliest affected stage. This clears downstream status while retaining files. A duration change starts at Cut. Recheck every affected output.
6. If child execution is unavailable, tell the user and perform the same profiles serially in the parent. If the host lacks the helper's Python dependencies, follow the queue manually. Keep an explicit record of handoffs. Never claim child execution when using this fallback.

## Match the style

Measure the new reference at its own frame rate. Sample the opening, every layout switch, the result and the closing ask. Check the audio envelope and transcript. Use these observations from the original 92-second example as defaults when no new reference is supplied.

- Most of the example shows a dark demo or cobalt graphic above a live presenter, split precisely at 50%. Roughly a fifth uses close-ups. Cut to the host on promises and the comment keyword. Reserve full-height treatments for chapters or a short reveal.
- Center one compact uppercase phrase on the seam. Use a translucent charcoal backing. On a full face, move below the mouth if needed. Use a chapter label or a demo's own subtitles as the only text during that shot.
- The reference's four chapter cards held for roughly 1.5 to 2.3 seconds each. Use the actual spoken count and duration. White numbers occupy about 36% of frame height, with a short label just below. The blue is brightest near the upper center and darkens toward the bottom.
- Keep the voice forward. The measured reference has a pulse near 124 BPM, about −14 LUFS integrated and a true peak near −2.4 dBTP. Use original or cleared music. Do not copy the reference speaker, footage or soundtrack.
- Source named tools and proof from the user or from public sources where authorized. Save the URLs and relevant usage terms. Ask for private or essential missing material. Record substitutions and illustrative UI in the final handoff.

## Reusable visuals and delivery

[The 3D stage](scripts/stage/engine.js) is the default for every card, tile, workflow and chapter. It needs Node, `puppeteer-core`, a browser and FFmpeg, and is quick only where the browser has a graphics chip. Read [the motion reference](references/motion.md) before building scenes, and start from the [template scenes](scripts/stage/scenes.js). Three.js is bundled with its [license](scripts/stage/vendor/three-LICENSE.txt).

For seam captions, or if no GPU browser is available, [the graphics module](scripts/cobalt.py) uses Pillow, NumPy and OpenCV with the bundled [Inter variable font](assets/inter.ttf) and [license](assets/OFL.txt). Import it from the skill's scripts directory. Tell the user if you fall back to it for cards, since it has no 3D camera. Use `chapter(number, title, frame, frames, fps)` with zero-based local frames for a 1080×1920 image, `blue()` for a 1080×960 background and `subtitle(text, factor)` for a transparent caption. Use factor 2 for a 2160-wide master. A quick still can be generated with `python3 "$SKILL/scripts/cobalt.py" 2 Blender "$JOB/card.png"`.

The parent checks the final file against the brief, confirms the audio and picture end within one frame, and returns a direct link, duration, resolution and any material limitations. Keep source recordings, examples and account details outside the reusable skill. Do not publish as part of editing.
