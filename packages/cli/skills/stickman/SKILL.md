---
name: stickman
description: Make a Short in the Stickman format - a 40-75 s "strange act, hidden reason" story told fast by one narrator, with flat ink-outlined people living inside a lit 3D world, one camera that never stands still, and one-word captions. Drawn with three.js in the browser that is already on the user's computer, free and without Blender. Holds the format measured on the biggest Shorts of its kind and 35 scripts (idea test, script, faces and acting, camera, light and colour, voice, music, effects, captions) plus tested tools - a script checker, a scene timer, a kit of people, 24 moves, props, places, weather and moods, a director's desk where the user drags people and cameras and comments on the picture, a renderer, a sound maker and a video checker. The voice comes from the user or from Rendr, price first. Use when the user types /stickman, asks for a stickman Short, a stick-figure story in a 3D world, a "why X did Y" story with a mocked hero, or our version of one of that channel's Shorts.
---

# Stickman format

Someone does one strange thing. Everyone important laughs. It gets worse. Then the reason lands on the last words.
Flat drawn people, a real lit world, a camera that never stands still, about 60 seconds.

Read before the step that needs it:
- `references/script.md` before proposing ideas or writing
- `references/look.md` before designing people, scenes, light or camera
- `references/kit.md` before writing `people.js` or `film.js`
- `references/desk.md` before writing `film.js`, and before the user directs the film
- `references/sound.md` before voice, music or mix
- `references/teardown.md` for how the five biggest stage each beat (37.6M, 36.4M, 19.9M, 18.4M, 17.0M)
- `references/own-computer.md` to check the computer, and when the user records the voice or brings the music

This skill is complete on its own. Its rules come only from measuring this format and from films made with it; other formats' rules on faces, cuts, length or sound do not apply here.

## Rules that never bend
1. **The idea passes all six tests** in script.md, and the mechanism has two sources. Views follow the idea, not the pace.
2. **Our own work.** Format and rhythm are free to use. Other channels' lines, stories told their way, characters, shots, music and narrators' voices are not. New subject, own sentences, own hero.
3. **The reason stays hidden** until the last third. Title, cover and first picture do not give it away.
4. **The hero is calm, the authority is wrong and enjoys it.** One quoted sarcastic line.
5. **The last words are the payoff.** No moral, no call to action; the film ends .2-.6 s later.
6. **The camera always moves, and cuts on a new thought.** The opening is one unbroken move. After that a new shot every 3-4 s on average, on the first words of a sentence, as a melt of 4-6 frames into a clearly different picture (`cut: 5`), with long moves in between. Never a cut without a reason.
7. **Nobody just stands there.** Whoever is in the picture reacts with face, body and hands, or does something. Only the hero may be still, and even he blinks and breathes.
8. **The world lights the people.** Every scene has one key colour against its opposite, and a visible source. Colours are strong but calm; glow never lies over a face.
9. **The sound never stops.** No pause of the narrator over .28 s, not even while the camera travels; one tune from the first frame to the last; no effect covers a word.
10. **Every sentence has its own picture, and nearly every scene one silent gag.**

## Ask first
Ask in one message before step 1, unless the brief already settles it:
1. **Voice:** Rendr's narrator, or the user's own recording? Their own is free.
2. **Music:** a tune this skill composes (free), a score made on Rendr, or a track of theirs?

If they leave it to you and are signed in to Rendr with a plan or a balance (`rendr whoami --json`), take Rendr's narrator and this skill's tune. For what they bring themselves, follow `references/own-computer.md` in place of that step.

**The pictures are always drawn on their computer, for free,** in Chrome, Edge, Brave or Chromium, unseen in the background. A minute of film takes about 20 minutes on a laptop with an ordinary graphics chip (measured: .5 s a frame on an Apple M1) and can stop and go on. Nothing is uploaded.

Rendr's voice and music need a [Rendr plan](https://rendr.thinkingsoundlab.com/pricing?utm_source=stickman-skill), which buying this skill doesn't include. Never subscribe for them. The user installs the command with `curl -fsSL https://rendr.thinkingsoundlab.com/install | sh` and signs in with `rendr login`.

**Money.** Quote in the account's own units, never a mix; the scripts print them. On a monthly plan everything uses credits, with narration at 5 credits per 600 characters, music at 6 per 30 seconds and effects at 1 per 5 seconds. A prepaid account pays in dollars, with narration at $0.10 per 600 characters, music at $0.12 per 30 seconds and effects at $0.02 per 5 seconds. Get a yes before every paid step.

## Steps
Do them in order. The user decides at the marked points; everything else runs without asking. Keep one folder a film, in the user's project; `SKILL` below is this skill's folder.

1. **Idea.** Start from stories that already worked, not from a blank page (script.md, "Start from what is proven"). Offer three or four, each with the original's link and views, how crowded it is now, our change, the hidden reason, the visible ending and two sources. *User picks.*
2. **Script.** 195-250 words, one strong version. `python3 SKILL/scripts/check_script.py script.txt --lines`. Fact-check the final wording. *User approves the script*: everything after it hangs on these words.
3. **Cast.** Write `people.js` with the kit: the hero, the authority, the crowd, each with one loud costume idea. `python3 SKILL/scripts/film.py sheet people.js lineup`, then `faces` and `moves --who hero`. Everybody is the same height; the black outlines in the line-up must tell who is who. *User approves the sheet.*
4. **Voice** (on Rendr, unless they record it)**.** `python3 SKILL/scripts/rendr_audio.py voice spoken.txt OUT` prints the price; *user says yes*, add `--pay` (sound.md, "Voice"). It leaves voice.wav and words.json. *User approves the reading.* Then:
   `python3 SKILL/scripts/scenes.py words.json plan.txt --script script.txt --out scenes.json`
   `plan.txt` has one scene per line: `id | first words | place | what we see + the gag`. Aim for 10-18 joins a minute, median scene 3-4.7 s. Each scene becomes a shot of `film.js`; neighbours in the same place become one.
5. **Colour story.** One line per scene: mood / key colour / opposite, and why it changes.
6. **The first act.** Write `film.js` as a list of shots (desk.md), for the first two or three scenes only, with `end` where the last of them is over. Copy the structure of `example/film.js`. Every time in it comes from a word: `at('mud')`. Look at stills first: `film.py look film.js --scene hook`, then the joins: `film.py look film.js --joins`, then `film.py draft film.js`. Go through look.md, "What a director sends back", before anybody sees it. Then open the desk: `python3 SKILL/scripts/desk.py open .` in the background. *User watches the first act there, changes it by hand and comments.* What they say here holds for the whole film; write it down.
7. **The other acts.** One at a time, the same way: stills, joins, draft, desk. After each round `desk.py notes . --open`, do everything in it, `desk.py answer` each comment. Read the main action of every scene frame by frame (`film.py look film.js 12.0 12.03 12.07 ...`).
8. **Sound.** Write `sound.json` (sound.md): voice, tune, air, effects on the frame where things happen. For a score from Rendr: `rendr_audio.py music score.txt OUT --scenes scenes.json --words words.fixed.json`, *yes to the price first*. Put it on the draft:
   `python3 SKILL/scripts/sound.py mix sound.json --film build/draft.mp4 --out draft.mp4`. *User approves the draft with sound, and says that the film is finished.* Never start step 10 before that: a full render in the middle of corrections is thrown away.
9. **Full-size stills.** `film.py look film.js 3.2 --full` for every place where a body meets a prop, a seat, a page or another person. Half-size drafts hide legs through carts and floating hands. Fix, then render.
10. **Render.** `python3 SKILL/scripts/film.py render film.js`, in the background or in pieces of `--seconds 500`: run the same command again and it goes on. After a fix, `--scene id` or `--from 51 --to 53.5` draws only that part again.
11. **Join and check.** `sound.py mix sound.json --film build/film-silent.mp4 --out final.mp4`, then `python3 SKILL/scripts/check_video.py final.mp4 --words words.fixed.json --scenes scenes.json`, then read the list below against real frames.
12. **Hand over.** Final file, title (4-8 words, no answer in it; one emoji at the end if they like), a description that says what is true and what is ours without giving the end away, a cover that shows the strange act (look.md, "Cover"), the sources and what is invented, and how the voice and music were made. YouTube takes an uploaded picture as a Short's cover on some channels, in Studio on a computer; also name a second of the film to pick if theirs doesn't. Do not upload unless asked.

## Checklist for the finished film
- [ ] The first frame already shows the strange act, and the camera is moving
- [ ] With the sound off, the story is still clear
- [ ] Nobody can guess the reason at 10 s
- [ ] The opening has no cut; after it there are 11-19 in a minute, each on the first words of a new thought and into a clearly different picture (`film.py look film.js --cuts`), at most two of them hard
- [ ] `film.py speeds` says at most 6 % a frame (about 7 where it circles something), and no trip begins inside a wall or goes through black or white
- [ ] No camera stands still for 2 s
- [ ] Everybody who is thrown at, shouted at, laughed at or carried reacts with face, body and hands
- [ ] Heads: 22-36 % of the width when acting; no face cut off or behind the captions unless passing through
- [ ] In every shot of a group each head has its own body: nobody inside his neighbour, no helmet growing out of another one's hat
- [ ] Hands hold what they carry, for the whole shot; feet touch the ground; nothing pops in
- [ ] Everything thrown, mopped, painted or shut has an effect in the picture
- [ ] `desk.py notes . --open` has nothing left
- [ ] Mouths move only on that person's quoted lines
- [ ] No pose jumps from one frame to the next, except faces, which do
- [ ] What the story is about can be recognised without sound: mud reads as mud, gold as gold
- [ ] Every change of place comes with a change of colour or light
- [ ] The mechanism is said once, with an everyday comparison, and is true
- [ ] One thing is left for the comments
- [ ] `sound.py` prints no warning, effects at least 8.5 dB under the words, film at -14 LUFS, no black or frozen frames

## Tools
`scripts/`, `kit/` and `references/` are in this skill's folder; keep every output in the user's project and change nothing here. `film.py` and `desk.py` need only Python 3.9, a browser and FFmpeg. The other tools need a few packages. Ask before installing them, then run the tools with that Python from the project folder:

```sh
python3 -m venv .venv
.venv/bin/pip install numpy scipy opencv-python soundfile librosa praat-parselmouth
```

`voice.py` and `sound.py` need only numpy, `check_video.py` numpy and opencv-python. `rendr_audio.py voice` and `music` need the rest, and `rendr login`.

| file | does |
|---|---|
| `scripts/find_proven.py` | most-viewed Shorts of any channel; the best on a topic and how this month's copies are doing |
| `scripts/check_script.py` | draft against the 35 scripts, "You see," position, first word, running time per line |
| `scripts/scenes.py` | scenes on the narration's words, frame ranges, script spelling on the recogniser's times |
| `scripts/film.py` | cast sheets, stills, joins, camera speeds, the cover, drafts and the finished pictures, drawn with three.js |
| `scripts/desk.py` | the director's desk in the browser (`studio/` is its page), what the user changed there, answers to their comments |
| `scripts/voice.py` | the user's recording: closes pauses, evens the level, puts the word times on the sound |
| `scripts/sound.py` | composes the tune, makes 44 effects and 13 airs, keeps them under the words, -14 LUFS, mp4 |
| `scripts/rendr_audio.py` | the voice and the music on Rendr: price first, then trims, paces, times the words, fits the score to the film |
| `scripts/check_video.py` | the finished file against the five references |
| `kit/index.js` | people, moves, props, places, weather, light, camera: `references/kit.md` |
| `references/profile.json` | the measured ranges the checkers read |

Try it: copy the `example` folder into the project and run `python3 SKILL/scripts/film.py draft example/film.js`, then `python3 SKILL/scripts/sound.py mix example/sound.json --film example/build/draft.mp4 --out example/build/example.mp4`. Two shots at a harbour, five seconds, no voice. `python3 SKILL/scripts/desk.py open example` opens it at the desk. Copy its structure, not its story.
