---
name: stickman
description: Make a Short in the Stickman format - a 40-65 s "strange act, hidden reason" story told fast by one narrator, with flat ink-outlined people living inside a lit 3D world, one camera that never stops flying, soft crossfades and one-word captions. Holds the format measured on the channel's five biggest Shorts and 35 scripts (idea test, script, faces and acting, camera, light and colour, voice, music, effects, captions) plus tested tools - a script checker, a scene timer, a Blender cut-out character kit, an assembler and a video checker. Voice, music and the final render are made on Rendr, price first, or with the user's own voice and computer. Use when the user types /stickman, asks for a stickman Short, a stick-figure story in a 3D world, a "why X did Y" story with a mocked hero, or our version of one of that channel's Shorts.
---

# Stickman format

Someone does one strange thing. Everyone important laughs. It gets worse. Then the reason lands on the last words.
Flat drawn people, a real lit world, a camera that never rests, 60 seconds.

Read before the step that needs it:
- `references/script.md` before proposing ideas or writing
- `references/look.md` before designing people, scenes, light or camera
- `references/sound.md` before voice, music or mix
- `references/teardown.md` for how the five biggest stage each beat (37.6M, 36.4M, 19.9M, 18.4M, 17.0M)

- `references/own-computer.md` when the user records the voice or renders on their own computer

This skill is complete on its own. Its rules come only from measuring this channel; other formats' rules on faces, cuts, length or sound do not apply here.

## Rules that never bend
1. **The idea passes all six tests** in script.md, and the mechanism has two sources. Views follow the idea, not the pace.
2. **Our own work.** Format and rhythm are free to use. The channel's lines, stories told its way, characters, shots, music and the narrator's voice are not. New subject, own sentences, own hero.
3. **The reason stays hidden** until the last third. Title, cover and first picture do not give it away.
4. **The hero is calm, the authority is wrong and enjoys it.** One quoted sarcastic line.
5. **The last words are the payoff.** No moral, no call to action; the film ends .2-.6 s later.
6. **The camera is moving in every scene and through every join.** Joins are 8-frame crossfades on the start of a clause.
7. **The world lights the people.** Every scene has one key colour against its opposite, and a visible source.
8. **Every sentence has its own picture, and nearly every scene one silent gag.**

## Ask first: whose voice, and where the final renders
Ask both in one message before step 1, unless the brief already settles them. The answers are independent.
1. **Voice:** Rendr's narrator, or the user's own recording? Their own is free.
2. **Final render:** Rendr's cloud GPU, or Blender on their computer? Their computer is free, but slower, and busy while it renders.

If they leave it to you and are signed in to Rendr with a plan or a balance (`rendr whoami --json`), use Rendr for both. For anything they do themselves, follow `references/own-computer.md` in place of that step. Drafts and stills always render on their computer, so they need Blender 5 either way.

Rendr's voice, music and cloud GPU need a [Rendr plan](https://rendr.thinkingsoundlab.com/pricing?utm_source=stickman-skill), which buying this skill doesn't include. Never subscribe for them. The user installs the command with `curl -fsSL https://rendr.thinkingsoundlab.com/install | sh` and signs in with `rendr login`.

**Money.** Quote in the account's own units, never a mix; the scripts print them. On a monthly plan everything uses credits, with narration at 5 credits per 600 characters, music at 6 per 30 seconds and effects at 1 per 5 seconds. A prepaid account pays in dollars, with narration at $0.10 per 600 characters, music at $0.12 per 30 seconds and effects at $0.02 per 5 seconds. Get a yes before every paid step.

## Steps
Do them in order. The user decides at the marked points; everything else runs without asking.

1. **Idea.** Start from Shorts that already worked, not from a blank page (script.md, "Start from what is proven"). Offer three or four, each with the original's link and views, how crowded it is now, our change, the hidden reason, the visible ending and two sources. *User picks.*
2. **Script.** 195-245 words, one strong version. `check_script.py draft.txt --lines`. Fact-check the final wording.
3. **Voice** (on Rendr, unless they record it)**.** `python scripts/rendr_audio.py voice spoken.txt OUT` prints the price; *user says yes*, add `--pay` (sound.md, "Voice"). It leaves voice.wav and words.json. *User approves the reading.* Then:
   `python scripts/scenes.py words.json plan.txt --script draft.txt --out scenes.json`
   `plan.txt` has one scene per line: `id | first words | place | what we see + the gag`. Aim for 10-18 joins a minute, median scene 3-4.7 s.
4. **Colour story.** One line per scene: key colour / opposite / brightness, and why it changes.
5. **Cast.** The hero stays the same from film to film: `scripts/hero.py` holds the default head, and only the clothes change (one loud idea). If the user wants a hero of their own, agree on it once and save it in their project. Draw the others with the kit. Hero sheet: standing, shocked, laughing, holding, small in a wide shot. Fix until it reads at 7 % of the width.
6. **Scenes.** One Blender script per place with `cutout_kit.py`, key times read from the words (`w('dark')`); end the file with `from film_runner import run; run(globals())`. First stills at 50 %, every 18 frames, one sheet per scene. Compare with the teardown's description of the same kind of beat.
7. **Moving draft.** Music on Rendr (or their own file, `own-computer.md`): `python scripts/rendr_audio.py music score.txt OUT --scenes scenes.json --words words.fixed.json`, two scores, *yes to the price first*. All scenes at 50 %, assembled with captions, voice, music and effects. Watch the sheet at 4 frames a second. *User approves the draft and picks the score before the full render.*
8. **Full-size stills first.** One still at 100 % for every place where a body meets a prop, a seat, a machine or a page: `film.py -- <scene> scenes.json /abs/out 100 1 .2,.5,.8`. Half-size drafts hide legs through engines, floating print and drops on hats. Fix, then render.
9. **Full render** (on Rendr, unless they chose their own computer)**.** `python scripts/cloud_render.py film.py scenes.json /abs/out --with places.py cast.py` prints the price and starts nothing. *User says yes to the price*, then add `--pay` and start it detached. Measured: 2,025 frames took about 48 minutes of machine time, .5-1 s a frame on the cheap g6.xlarge. Redo a single scene with `--only id --again --pay`. It switches the machine off by itself; still confirm it.
10. **Assemble.** `python scripts/assemble.py scenes.json /abs/out/film words.fixed.json --voice voice.wav --bed bed_score_raw1.wav --fx fx.wav --gap 25 --out final.mp4`
11. **Check.** `python scripts/check_video.py final.mp4 --words words.fixed.json --scenes scenes.json`, then read the list below against real frames.
12. **Hand over.** Final file, title (4-8 words, no emoji, no answer), one-line description, a cover that shows the strange act, the sources, and how the voice and music were made. The channel itself uses the title as the description and no tags. Dubbed audio tracks are on (8 languages). Do not upload unless asked.

## Checklist for the finished film
- [ ] The first frame already shows the strange act, and the camera is moving
- [ ] With the sound off, the story is still clear
- [ ] Nobody can guess the reason at 10 s
- [ ] Heads: 22-36 % of the width when acting; no face cut off or behind the captions unless passing through
- [ ] Hands hold what they carry; feet touch the ground. Look at the main action of every scene frame by frame: the hand is ON the lever, bar, page or pile (`touch()`), nothing pops in, no elbow jumps
- [ ] Mouths move only on that person's quoted lines
- [ ] Big moves take 6-12 frames, small ones 4-5; no pose snaps in 2-3 frames (read one action per scene frame by frame)
- [ ] Every change of place comes with a change of colour or light
- [ ] The mechanism is said once, with an everyday comparison, and is true
- [ ] One thing is left for the comments
- [ ] Voice 21-24 dB above the bed, film at -14 LUFS, no black or frozen frames

## Tools
`scripts/` and `references/` are in this skill's folder; keep every output in the user's project. The Python tools need FFmpeg and a few packages. Ask before installing them, then run the tools with that Python from the project folder:

```sh
python3 -m venv .venv
.venv/bin/pip install numpy scipy opencv-python pillow soundfile librosa praat-parselmouth
```

`rendr_audio.py voice` and `music` and `cloud_render.py` also need `rendr login`.

| file | does |
|---|---|
| `scripts/find_proven.py` | most-viewed Shorts of any channel; the best on a topic and how this month's copies are doing |
| `scripts/check_script.py` | draft against the 35 scripts, "You see," position, first word, running time per line |
| `scripts/scenes.py` | joins on the narration's words, frame ranges, script spelling on the recogniser's times |
| `scripts/cutout_kit.py` | people, faces, poses, walking, blinks, props, camera, moods, ink edges, framing report (Blender 5.x) |
| `scripts/film_runner.py` | runs a film script: scene by scene, on the narration's word times, stills or frames, or build only for the cloud |
| `scripts/hero.py` | our fixed hero, and the first film's costume as an example |
| `scripts/example_scene.py` | two finished scenes to copy the structure from |
| `scripts/rendr_audio.py` | the voice and the music on Rendr: price first, then trims, paces, times the words, fits the score to the film |
| `scripts/cloud_render.py` | price first; then uploads, renders on Rendr, downloads, checks every frame, switches the machine off |
| `scripts/assemble.py` | crossfades, captions, mix, loudness, mp4 |
| `scripts/check_video.py` | the finished file against the five references |
| `references/profile.json` | the measured ranges the checkers read |

Try the kit: `Blender -b --factory-startup -P scripts/example_scene.py -- dock scripts/example_data/scenes.json /abs/out 50 18` (scenes: `dock`, `laugh`; the folder also holds the script, plan, word times and the finished `example.mp4`; its voice and music are test sounds, not choices).
