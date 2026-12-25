# The user's own voice, music or computer

Everything here is free and needs no Rendr account. Use only the parts the user chose. `SKILL` stands for this skill's folder.

## Check the computer
Blender 5 (`blender --version`, or `/Applications/Blender.app/Contents/MacOS/Blender --version` on a Mac) and `ffmpeg -version`. The Python packages are in SKILL.md, "Tools". Ask before installing anything.

## Their own recording (step 3)
1. Give them `spoken.txt`: the approved script without acting notes. Ask for a fast, lively read with short gaps, about 60 seconds (`sound.md`, "Voice"). Copy the file they give you into the project, leave their original alone and don't upload it.
2. Cut the silence at both ends, so the first word lands on frame 0:
   `ffmpeg -i recording.m4a -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse" -ac 1 -ar 48000 voice.wav`
3. Time the words with `align-voice.py`. It's in the `scripts` folder of the animation skill installed beside this one: `rendr-3d-animation` if they bought the skills, `rendr-animation` if they came with the rendr command.
   `python SKILL/../rendr-3d-animation/scripts/align-voice.py voice.wav --transcript spoken.txt --out words.json`
   It listens on their computer with faster-whisper; if that is missing, ask before `pip install faster-whisper`. Any other transcriber's word times work too, through `--recognized`.
4. Read its report. Where they said something else, fix `spoken.txt` and run it again.
5. Listen once. If the pace drags or a pause runs over .7 s, ask for another take of that line. Don't speed the recording up. Then carry on with `scenes.py`, as in step 3.

## Their own music (step 7)
A track they have the rights to. This fits it to the film without contacting Rendr:
`python SKILL/scripts/rendr_audio.py fit song.mp3 OUT --scenes scenes.json --words words.fixed.json`
It writes `OUT/bed_song.wav` for `assemble.py --bed`. For a film without music, leave `--bed` out.

## Rendering on their computer (step 9)
1. Time one full-size frame of the heaviest scene, multiply by the `frames` in scenes.json, and tell the user how long their computer will be busy. Start only after they agree.
   `blender -b --factory-startup -P film.py -- <scene> scenes.json /abs/out/timing 100 1 .5`
2. Render every scene: `blender -b --factory-startup -P film.py -- all scenes.json /abs/out/film 100`
   Start it detached; it takes longer than one tool call. The frames land where `assemble.py` looks, in `/abs/out/film/<scene>/`.
3. If it stops, delete the last frame it was writing and run the same command: frames already there are kept. To redo one scene after a fix, move its folder away and name that scene instead of `all`.

`film.py` finds the kit when `SKILL/scripts` is on its path. Put this above its imports: `import sys; sys.path.insert(0, "SKILL/scripts")`.
