# Voice, music, effects, mix

## Voice
Measured on the narrator, one person in all five: a bright, high male voice, median pitch 177-199 Hz, 13-15 semitones of movement inside a video (16-19.5 by the tracker in `rendr_audio.py`), 4.8-5.15 syllables a second overall (5.4-5.7 while speaking), gaps between sentences .14-.34 s, longest silence .46-.7 s, 2.6-4.6 stressed words in 100. Sentences end down 38-67 % of the time, up 18-38 %.
- The narrator speaks **every** voice himself and acts the quoted lines: the boss louder and slower, the hero flat.
- First word on frame 0. Last word, then .2-.6 s, then the end.
- Energy comes from melody and speed, not from shouting.
- Never clone this narrator or tune a voice to be mistaken for him. Match only pace, gaps and liveliness.
- **Unless the user records it, the voice is made on Rendr:** `rendr_audio.py voice spoken.txt OUT`. It prints the price first, in the account's credits or dollars; add `--pay` after the user's yes. The default narrator is `jeremy`; use him unless they ask for another (`rendr audio voices` lists the rest, and each sample is charged as a clip).
- Acting notes in the text make him lively. Plain he reads at 126 Hz and 3.9 syllables a second; with `[excited, higher pitch, speaking very fast]` at the start of every paragraph and a note before each quoted line (`[mocking, smug]`, `[calm, deadpan]`, `[laughing]`, `[amused]`) he reads at 174 Hz with the same melody range as the references. Notes are not spoken. A preset called "energetic male" measured 105 Hz: trust the measurement, not the name.
- The tool then trims the pauses to .14-.30 s, sets the pace to 4.9 syllables a second, lifts a weak last word, drops the notes from the word times and puts the times back on the sound (Rendr's own run .08 s late, up to .25 s after a pause). Give the reveal its silence with `--hold "stops=.36,rules#2=.5"`. Changing holds is free: run it again on `voice_raw1.mp3`.
- Check that the last word is as loud as the rest; takes tend to drop it.
- After recording: run `scenes.py --script` on the tool's words.json so the script's spelling wins, and have the finished file transcribed once to find skipped or doubled words.

## Music
A different small score for each story, playful and slightly mysterious: glockenspiel, celesta or music box on top, plucked strings and pizzicato bass about every .7 s, short orchestral stabs. Bright major with odd steps.
It follows the story: thins out for night or loneliness (jar 36-46 s: bass and pizzicato), a held drone for danger (railway 47-54 s), a stop of .3 s before a reveal (sleep 30.7 s), back in full for the turn.
**Unless the user brings a track, the music is made on Rendr, for this story:** `rendr_audio.py music score.txt OUT --scenes scenes.json --words words.fixed.json` after the scenes are timed. Charged per 30 seconds, price first, `--pay` after the yes. Make two different scores, fit both under the narration, *the user picks*. No song library and no other generator unless the user asks for one.
- The prompt (up to 450 characters): instruments, tempo, mood, then the arc in the film's own seconds, then how it ends. No artist, song, film or brand names. Example: "Playful, slightly mysterious cartoon score, 115 bpm, bright major with odd steps. Celesta and glockenspiel lead over pizzicato strings and plucked bass, small orchestral stabs. Thin and curious at first, busier from 20 s, only bass and pizzicato from 40 s, full and proud from 48 s, one clear final hit. Leave space in the middle register for a narrator."
- Rendr writes at most 60 s. For a longer film use `--stop click` (silence from the reveal word to the next scene, then the song returns so that its ending lands on the last word); without a stop the tool goes round once on a beat that sounds alike. `--level "out=-14,bills=1"` thins or lifts single scenes. Refitting is free with `fit score_raw1.mp3`; each score gives its own bed file.
- Rendr makes music only at the film's sound step, and the tool says so before sending anything. To get there, hand in each finished step in turn:
  1. `rendr production status $(cat OUT/production)` shows `revision`, `next.stage` and `next.checkpoints`.
  2. Write `handoffs.json`: one `{"stage", "result", "artifact"}` per checkpoint, in order, saying what was really made and where the file is. The storyboard also takes `"shots": 1`, because the film is recorded as one continuous shot. For the render step, name the moving draft and say the final render follows.
  3. `rendr production submit-group ID REVISION STAGE --claim TOKEN --file handoffs.json`, then `rendr production approve ID REVISION STAGE` with the new revision.
  4. `rendr production claim ID REVISION STAGE` for the next step; its answer holds the next token. The first step's token is in `OUT/claim.json`. Keep every token: status doesn't show it again.
  Stop when `next.stage` is `sound`. The tool claims that one itself.
- Rendr's voice and music come from ElevenLabs. Read its current music terms before using a film anywhere but online, such as in film, TV or radio.

## Effects
On things that happen, not on joins: joins carry a sound no more often than random moments do.
Per Short 8-14 clear ones: metal clink, saw, hook on a railing, gate slam, ball in a frog, thud on a ceiling, breaker click, groan of steel, collapse, splash. Dry, short, close, a little cartoonish. The biggest event of the story gets the biggest sound (15-25 dB above the bed, still under the voice). Lay them within two frames of the contact.
No room hum, no whoosh on every move. Free library recordings are fine here; for a sound nobody has, `rendr audio effect` makes one, charged per 5 seconds.

## Mix
| | measured |
|---|---|
| whole film | -14 LUFS (one at -15.6), range 1.8-3.5 LU, true peak -2.1 dB |
| voice above music and effects | 21-24 dB |
| ducking | almost none; the bed is simply quiet |
| width | nearly mono |

`assemble.py` sets the bed (`--bed`, music only) under the voice: 22 dB by default, `--gap 25` is the level that worked best. It sets the film to -14 LUFS. Effects go in their own track (`--fx`), written against a voice at -20 dB: ordinary hits 9-17 dB under the voice, the event of the story 2-3 dB under.
