# Voice, music, effects, mix

**The sound never stops.** The first thing heard in a film like this is a hole: a narrator who waits while the camera travels, a tune that breaks off before a joke. There is none, from the first frame to the last.

## Voice
Measured on the narrator, one person in all five: a bright, high male voice, median pitch 177-199 Hz, 13-15 semitones of movement inside a video (16-19.5 by the tracker in `rendr_audio.py`), 4.8-5.15 syllables a second overall (5.4-5.7 while speaking). Sentences end down 38-67 % of the time, up 18-38 %. A warm, deeper voice at 4.5 syllables a second suits it as well: lively matters more than high.
- The narrator speaks **every** voice and acts the quoted lines: the boss louder and slower, the hero flat.
- First word on frame 0. Last word, then .2-.6 s, then the end.
- **No pause over .28 s**, between two sentences and over a change of place as well. The references leave .46-.7 s in places; in our first film that was heard as a break. Both voice tools close pauses by themselves. Leave a silence (`--hold`) only if the user asks for one.
- Energy comes from melody and speed, not from shouting.
- Never clone a narrator of another channel or tune a voice to be mistaken for one.
- **Unless the user records it, the voice is made on Rendr:** `rendr_audio.py voice spoken.txt OUT`. It prints the price first, in the account's credits or dollars; add `--pay` after the user's yes. The default narrator is `jeremy`; use him unless they ask for another (`rendr audio voices` lists the rest, and each sample is charged as a clip).
- Acting notes in the text make him lively. Plain he reads at 126 Hz and 3.9 syllables a second; with `[excited, higher pitch, speaking very fast]` at the start of every paragraph and a note before each quoted line (`[mocking, smug]`, `[calm, deadpan]`, `[laughing]`, `[amused]`) he reads at 174 Hz with the same melody range as the references. Notes are not spoken. A preset called "energetic male" measured 105 Hz: trust the measurement, not the name.
- The tool then trims the pauses, sets the pace to 4.9 syllables a second, lifts a weak last word, drops the notes from the word times and puts the times back on the sound (Rendr's own run .08 s late, up to .25 s after a pause). Finishing again is free: run it on `voice_raw1.mp3`.
- Check that the last word is as loud as the rest; takes tend to drop it.
- After recording: run `scenes.py --script` on the tool's words.json so the script's spelling wins, and have the finished file transcribed once to find skipped or doubled words.
- **A new recording after the pictures are made** moves everything with it, because every time in `film.js` hangs on a word: run `scenes.py` again, look at the joins, render.

## Music
A small score for each story, playful and slightly mysterious: plucked strings, a round bass, small stabs, about 115-130 beats a minute. It is **one tune, as long as the film**. Under a joke, a night or a doubt it gets thin; it does not stop.

**The skill's own tune (free).** `sound.py` composes it out of the `tune` in `sound.json`: a key, a speed, a `seed` and a plan of moods.
`"tune": { "key": "D minor", "bpm": 124, "seed": 3, "plan": [[0, "full"], [9.8, "strut"], [20.3, "night"], [38, "danger"], [44.5, "proud", 1.5]] }`
Moods: `full` everything; `busy` people at work; `strut` somebody pleased with himself; `warm`, `gentle` friendship, sorrow; `thin` under a joke; `night`; `march` soldiers, orders; `danger`; `proud` the payoff. The third number is dB more or less. Change the mood where the story changes, on the second the scene starts. Another seed is another melody: make three (`mix` without `--film` takes seconds) and let *the user pick*. The end runs into the beginning, for a Short that goes round.

**A score made on Rendr**, richer and with real instruments: `rendr_audio.py music score.txt OUT --scenes scenes.json --words words.fixed.json` after the scenes are timed. Charged per 30 seconds, price first, `--pay` after the yes. Make two different scores, fit both under the narration, *the user picks*. Then `"tune": "OUT/bed_score_raw1.wav"`.
- The prompt (up to 450 characters): instruments, tempo, mood, then the arc in the film's own seconds, then how it ends. No artist, song, film or brand names. Example: "Playful, slightly mysterious cartoon score, 115 bpm, bright major with odd steps. Celesta and glockenspiel lead over pizzicato strings and plucked bass, small orchestral stabs. Thin and curious at first, busier from 20 s, only bass and pizzicato from 40 s, full and proud from 48 s, one clear final hit. Never silent. Leave space in the middle register for a narrator."
- Rendr writes at most 60 s. For a longer film the tool goes round once on a beat that sounds alike. (`--stop click` makes a silence from a word to the next scene instead: only if the user wants one.) `--level "out=-6,bills=1"` thins or lifts single scenes. Refitting is free with `fit score_raw1.mp3`; each score gives its own bed file.
- Rendr makes music only at the film's sound step, and the tool says so before sending anything. To get there, hand in each finished step in turn:
  1. `rendr production status $(cat OUT/production)` shows `revision`, `next.stage` and `next.checkpoints`.
  2. Write `handoffs.json`: one `{"stage", "result", "artifact"}` per checkpoint, in order, saying what was really made and where the file is. The storyboard also takes `"shots": 1`, because the film is one continuous shot. For the render step, name the moving draft and say the final render follows.
  3. `rendr production submit-group ID REVISION STAGE --claim TOKEN --file handoffs.json`, then `rendr production approve ID REVISION STAGE` with the new revision.
  4. `rendr production claim ID REVISION STAGE` for the next step; its answer holds the next token. The first step's token is in `OUT/claim.json`. Keep every token: status doesn't show it again.
  Stop when `next.stage` is `sound`. The tool claims that one itself.
- Rendr's voice and music come from ElevenLabs. Read its current music terms before using a film anywhere but online, such as in film, TV or radio.

## Air and effects
**Air** lies under everything, so that a scene is never empty: `"air": [["sea", 0, 12], ["gulls", 0, 12], ["fire", 12, 20]]`. There are wind sea rain cave room crowd machine town fire crickets birds gulls drips.

**Effects** belong to things that happen, not to joins. 8-20 clear ones in a Short, within two frames of the contact, dry, short, a little cartoonish: `"effects": [["splat", 1.4], ["coins", 1.6, { "for": 1.2, "db": -4 }], ["sounds/saw.wav", 3.2]]`. `sound.py list` names the 44 it makes: steps, thuds, coins, swords, doors, animals, laughs, a cheer, a gasp and more. The biggest event of the story gets the biggest sound.
**No effect covers a word.** The mixer keeps them 9 dB under the voice while somebody speaks and lets them up between the words, so put the loud ones where the narrator breathes, or a tenth of a second before the word. Louder ones were sent back.
Free library recordings are fine here; for a sound nobody has, `rendr audio effect` makes one, charged per 5 seconds.

## Mix
`python3 SKILL/scripts/sound.py mix sound.json --film build/film-silent.mp4 --out final.mp4`

| | the mixer sets it to | the references |
|---|---|---|
| whole film | -14 LUFS, true peak under -1.5 dB | -14 (one at -15.6), -2.1 dB |
| tune | 16-17 dB under the voice, up to 3.5 dB more between sentences | 21-24 dB with the effects |
| air | about 20 dB under the voice | |
| effects | 9 dB or more under a word | |

The tune is a little louder than in the references on purpose: with less of it, the gaps between two sentences sound empty. It prints what it did and warns about pauses of the narrator and holes in the tune. Fix the cause and mix again; it takes seconds.
