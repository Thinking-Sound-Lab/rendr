# The user's computer, voice and music

Everything here is free and needs no Rendr account. `SKILL` stands for this skill's folder.

## Check the computer
- `python3 --version` (3.9 or newer) and `ffmpeg -version`. Without an FFmpeg of their own, `pip install imageio-ffmpeg` in the project's `.venv` brings one, or `FFMPEG=/path/to/ffmpeg`.
- A browser: Chrome, Edge, Brave or Chromium. `film.py` finds it by itself, or `BROWSER_PATH=/path/to/it`. It opens with an empty profile of its own, unseen, and sees nothing of the user's.
- `python3 SKILL/scripts/film.py sheet people.js lineup` proves that all of it works. If it warns that the browser has no graphics card (a server, some virtual machines), drafts still work and the full render takes many hours: use another computer.

Ask before installing anything. The Python packages are in SKILL.md, "Tools".

## Mac, Windows or Linux
The pictures, the director's desk, the tune and the effects work the same on all three. What differs on Windows:
- Write `python` or `py` where these guides say `python3`, and `.venv\Scripts\` where they say `.venv/bin/`.
- The `rendr` command is for Mac and Linux. Without it there is no voice or music from Rendr: the user records the voice or brings one (below), and the tune is this skill's own. In WSL (Linux inside Windows) the command works, and the voice it makes can be copied over.

## How long it takes
`film.py draft`: about .1 s a frame, three minutes for a minute of film. `film.py render`: about .5 s a frame on an ordinary laptop. It prints the time left after ten frames. The computer stays usable. Tell the user the time before you start a full render, run it in the background or in pieces (`--seconds 500`, exit code 3 means there is more to do), and draw only what changed after a fix (`--scene id`).

## Their own recording (step 4)
1. Give them `spoken.txt`: the approved script, with acting notes in [brackets] if the voice is made with a tool that reads them. Ask for a fast, lively read with short gaps, about 60 seconds (`sound.md`, "Voice"). A voice made with another service is fine if they may publish it: ask once. Copy the file into the project, leave their original alone and don't upload it.
2. Time the words with `align-voice.py`. It's in the `scripts` folder of the animation skill installed beside this one: `rendr-3d-animation` if they bought the skills, `rendr-animation` if they came with the rendr command.
   `python3 SKILL/../rendr-3d-animation/scripts/align-voice.py recording.mp3 --transcript script.txt --out raw-words.json`
   It listens on their computer with faster-whisper; if that is missing, ask before `pip install faster-whisper`. Any other transcriber's word times work too, through `--recognized`.
3. Read its report. Where they said something else, fix `script.txt` and run it again, or ask for that line once more.
4. Close the pauses and put the times on the sound:
   `python3 SKILL/scripts/voice.py recording.mp3 raw-words.json --out .`
   It writes `voice.wav` and `words.json` and says how fast the reading is. If it drags, `--speed 1.08`; up to about 1.12 it still sounds like the same reading. More than that needs a faster one.
5. Listen once, over every sentence end. Then carry on with `scenes.py`, as in step 4.

## Their own music (step 8)
A track they have the rights to. This fits it to the film without contacting Rendr:
`python3 SKILL/scripts/rendr_audio.py fit song.mp3 OUT --scenes scenes.json --words words.fixed.json`
It writes `OUT/bed_song.wav`; put that name into `sound.json` as `"tune"`. A film without any music: `"tune": false`, and enough air.
