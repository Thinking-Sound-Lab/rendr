# Production guide

Run from a new job directory. Set `K` to the skill directory. Helpers require Python 3, NumPy, OpenCV, Pillow with variable-font support, and FFmpeg on PATH. The optional portrait helper also uses ONNX Runtime and a local Robust Video Matting ONNX model. Avoid changing the shared skill for individual edits.

```sh
python3 -m venv .venv && .venv/bin/pip install numpy opencv-python pillow   # once, with the user's OK
```

Then run every helper with `.venv/bin/python` in place of `python3`.

## Measure a reference

```sh
python3 "$K/scripts/measure.py" reference.mp4 analysis
```

The helper decodes at 30 fps and creates a new directory with a row per frame and a numbered sample every 15 frames. Probe native fps separately. At another source rate, repeated or dropped samples are part of the analysis conversion. Look for peaks in mean absolute change. Check suspected cuts visually, especially where subject motion can create false positives. Multiply reliable scale estimates within a continuous shot to estimate relative zoom. Treat blank estimates as unknown.

The reel this look was measured from has 1,046 frames at native 30 fps. Its four bright graphic intervals were [134,214), [392,452), [486,541), [781,850). The first pullback reduced apparent scale by about 29% in 21 frames. Carry over the rhythm and hierarchy. Choose new cut points from the new speech.

## Studio layer

Measure eye coordinates in the centered 9:16 crop after rotation. The helper needs a Robust Video Matting model in ONNX form, with src, r1i through r4i and downsample_ratio inputs. It is not part of this skill, and its authors publish it under GPL-3.0: use one the user already has, or ask before downloading it. Without one, skip this step and darken the user's own room with a grade, which suits most takes.

```sh
python3 "$K/scripts/studio.py" take.mov hook.mov --model "$RVM" --start 0.233333 --frames 30 --speed 1.125 --eyes .31 .33 --zoom 1.60 1.15 --ease 21
```

Run once per uninterrupted shot. Start is source seconds. Frames count output at 30 fps. The silent layer already includes the selected speed. Keep the original linked sound below it. For a steady shot use equal zoom values. For a push try 1.12 to 1.24 over the shot duration. The helper uses a defocused studio plate, edge color reconstruction, soft warm bounce and a vignette. Test the first shot on the actual subject. A second matte, such as Apple Vision's on a Mac, helps with difficult edges. When both exist, a starting alpha is 68% RVM and 32% Vision with a lower bound of RVM minus 16 on an 8-bit scale. Check fingers for holes and shirts for false chair removal.

## Render graphics

Render one file per phrase. All helpers use a 1080 × 1920 canvas at 30 fps. The MOV graphics are silent ProRes 4444 with alpha. Replace the sample words, durations and crops. Save the actual commands with the job. Use a new filename on revisions. For a still test, change the output to PNG and add `--still 22` or another in-range frame.

```sh
python3 "$K/scripts/graphic.py" hook intro.mov --focus 'Watch' --lead 'this' --tail 'closely.' --frames 30 --hit 8 --finish 13
python3 "$K/scripts/graphic.py" type line.mov --lead 'Keep the' --focus 'best moment' --tail 'in focus.' --frames 32 --hit 5 --finish 16 --bar
python3 "$K/scripts/graphic.py" stat number.mov --focus '12K' --tail 'frames' --frames 36 --finish 12
python3 "$K/scripts/graphic.py" steps list.mov --lead 'three' --focus 'checks' --frames 36 --hit 8
python3 "$K/scripts/graphic.py" proof sale.mov --image screenshot.png --crop 740 364 440 433 --lead 'with' --focus '50%' --tail 'off.' --frames 44 --hit 6 --finish 23
```

- All cue offsets are local frames from zero. Type, steps and proof start with the lead and reveal focus at hit. Hook shows the focus first, then the lead at hit. Stat starts on the figure. Finish controls the optional tail. Steps uses only lead and focus. Proof crop is x, y, width, height in screenshot pixels. Omit it for an already cropped image.
- For type, use `--y 1500` under guide content and `--y 1180` over the presenter. On long lines, break at natural word boundaries. Keep the script short. Check individual glyphs, especially punctuation, hands behind type and platform action buttons.
- Typography starts at 59 px Montserrat 435 for the lead, 100 px Montserrat 845 for the focus, and 115 px Great Vibes for the script. The first two use tight tracking. Warm white text rises 39 px over six frames. The crimson #CD0013 bar expands over nine frames. Stat uses a deep-red bevel, moving glint, faint grid and long shadow. The included font licenses are in assets.

## Assemble the edit

`assemble.py` joins the layers with FFmpeg. It reads an edit file, whose frames are output frames at 30 fps, and writes a 1080 × 1920 H.264 file with the narration under it.

```sh
python3 "$K/scripts/assemble.py" edit.json reel.mp4        # --draft for a quick half-size look
```

```json
{
  "shots": [
    { "file": "take.mov", "from": 3.2, "frames": 48, "speed": 1.125, "eyes": [0.5, 0.33], "zoom": [1.6, 1.15], "ease": 21, "grade": "studio" },
    { "file": "number.mov", "frames": 36, "under": { "file": "take.mov", "from": 5.0, "speed": 1.125 } },
    { "file": "guide.mp4", "from": 12, "frames": 150, "speed": 1, "sound": true }
  ],
  "layers": [{ "file": "line.mov", "at": 12 }],
  "music": { "file": "score.wav", "db": -20 },
  "lufs": -17
}
```

- `shots` follow each other with no gaps. A shot is a take, a studio layer, a full-screen graphic or an example. `zoom` runs from the first value to the second and slows to a stop over `ease` frames; `eyes` is where the eyes are in the source, as fractions of its centered 9:16 crop.
- `grade: "studio"` darkens a live room towards near-black and keeps skin warm. Leave it out for a studio layer, which is graded already.
- A graphic has no sound of its own. Under it, `under` keeps the narration running from that second of the take. `sound: false` silences a shot.
- `layers` are the transparent graphics, each on its first output frame. The later ones are on top.
- `db` is how far the music is turned down; it dips further under speech. The whole mix is set to `lufs` with a peak below −1 dBTP.

## Check the exported file

```sh
ffprobe -v error -show_entries stream=codec_name,avg_frame_rate,nb_frames,width,height,duration,channels,sample_rate,color_space,color_transfer,color_primaries -of compact "$VIDEO"
ffmpeg -nostats -v error -xerror -i "$VIDEO" -map 0:v:0 -map 0:a:0 -f null -
ffmpeg -nostats -i "$VIDEO" -vn -af ebur128=peak=true:framelog=verbose -f null -
```

Compare frame count with the edited timeline. Check any A/V discrepancy beyond a frame. Review the exported first and last frames, exact joins, caption and proof timing, and audio across retimes. Re-transcribe the final audio locally when available to catch clipped endings and repeated words. Keep score and example audio separate during diagnosis.
