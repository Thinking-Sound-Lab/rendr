# Build the film from the spoken beats

The director owns the question, the answer and the first image. Save an original script in `01_script.md`. A line belongs in the film when the viewer can see what changes because of it. For a silent brief, use the same beat table with action cues in place of spoken words.

## Write and edit before recording

For an original short, consult the [Shorts script library](shorts-script-library.md). Pick one case whose audience question fits the brief. In the planning notes, record the case, one writing choice to borrow and one element that must change for this story. If none fits, explain the story's own structure instead. Keep research and case names out of the narration. The examples illustrate writing craft. Verify factual claims separately.

**Identify what keeps the viewer watching.** Finish one sentence in your planning notes. “By the end, the viewer will know ___.” For fiction, give someone a specific want and a reason it matters now. For a true story, start with the most surprising verified detail and identify what still needs explaining. When the brief is a demonstration, show the problem the viewer wants solved.

**Study the reference by function.** When a reference is available, identify its first unanswered question, the moment the viewer's prediction changes and the detail that makes the ending work. Notice which information comes from the image alone. Close the reference before writing. If the draft follows the same sequence of jokes or reveals with a few nouns swapped, try a different premise. Keep the user's requested facts and constraints intact.

**Compare openings and endings together.** For original shorts, sketch three short alternatives. Try starting with a wager, an impossible-looking result or a failed attempt where appropriate. Give each a possible last image. Choose the pair with the clearest reason to watch and the most satisfying answer that fits the brief. A factual explanation can end on a clear demonstration. Never invent a twist for a true story.

**Draft the middle from consequences.** For each attempt, ask what changed and why that makes the next choice necessary. If the next action would make equal sense before the previous one, check for a missing cause or cut the detour. Let the viewer predict a result before revealing what happened. If the picture already shows the action, use the voice to add motive, a rule, a discovery or a consequence. Leave room for a sound or a silent look to carry a beat.

For example, “You put springs on a frame. You stretch a mat over it. You add legs.” lists parts. “On his first bounce, he hits the ground. So you lift the whole thing two feet.” gives the legs a purpose. Show the assembly under the line. For an engineering brief, keep the details needed to explain the mechanism.

**Read once as an editor.** Cover the last line. What ending would someone expect? Check that the actual ending answers the opening and makes sense given what the viewer saw. Cut commentary like “Genius!” when it only tells people how to react. Replace vague lines like “You're a little late” with the visible consequence, such as “Every photo shows his feet on the ground.” Remove any explanation after the joke lands. Revise the weakest passage and read the whole draft again.

**Budget time before buying a take.** Subtract planned stretches without speech from the requested runtime. Estimate the remaining word budget using a comparable recording at its natural pace, including its normal pauses. For example, 105 words in 37.6 seconds leaves room for about 75 words in a 30-second short with three extra seconds for visual reactions. This is a planning estimate. Without a comparable take, time a natural read if possible and label any estimate. Cut a secondary plot or repeated explanation before compressing the payoff. Never rewrite locked user copy without permission.

Keep the selected script in `01_script.md` and the exact narration in `spoken.txt`. Keep alternatives, timing assumptions and staging outside the spoken text. Finish this pass before requesting any generated speech. The director can proceed automatically within the brief.

## Pick the mechanism that carries the story

| Format | Opening image | Middle | Payoff |
| --- | --- | --- | --- |
| Physical challenge | Show the prize, constraint and object in the first action | Let a plausible attempt fail. Move inside the object so the audience can diagnose why. Give the viewer a chance to predict the next move. | Show the successful action and its physical consequence before the closing reaction. |
| Discovery | Begin with a person moving something familiar. Reveal a spatial contradiction early. | Follow a sequence of testable clues. Keep a familiar edge or landmark visible when crossing into a new space. | Return to the opening landmark with a changed understanding. |
| Comparison or true story | Show the anomalous detail. Establish ownership, time or value only when the viewer needs it. | Match the two objects at the same scale and orientation. Isolate the decisive difference, then show the causal event. | Make the consequence readable in one image. Hold any final number long enough to read it on a phone. |
| Product or process | Begin on a visible result or a concrete frustration | Follow the same object as its state changes. Reveal its interior only when the exterior no longer explains the action. | Repeat the opening test to show what changed. |

Use the supplied story and reference style to pick a structure. For nonfiction keep a source log, separate confirmed facts from illustrative staging, and preserve uncertainty in the script. Never lift a reference's narration, character identity or images into a new production.

## Write the picture alongside the words

Read the script with the camera covered. Is each pronoun unambiguous? Now mute the sound. Can the viewer tell what is being attempted and what stopped it? Replace a reaction shot under an important noun with a prop, insert or spatial cue. Save a reaction for the moment the character actually learns something.

For each beat record its spoken phrase, **anchor word**, visible subject, state before and after, hand or prop target, camera destination, sound cue and text exclusion area. Mark which details are indispensable and which can be dropped. A beat can be a change inside a continuous take. Count actual planned shots for the storyboard handoff.

Example for an original film about a jammed music box

| Beat | Anchor | Picture and camera | Timing test |
| --- | --- | --- | --- |
| Wind the key | wind | Follow the fingers to the key. Keep the still dancer visible above it. | Can we see the dancer fail to turn? |
| Find the cause | catches | Push through the casing to the tooth trapped against a bent tab. | Hold contact through the stressed syllable. |
| Release | slips | Track the tab as it clears. Move back out along the spinning shaft. | Spot the click to actual release. |
| Result | turns | Land on the same dancer in motion and let the key settle. | Check the answer with captions off. |

## Use the recording as the clock

Separate a performance reference from a take approved for use. For a reference, note where the speaker speeds up, breaks a pattern, stresses a word or waits before the reveal. Transfer those choices to the new script. For an approved take, keep the audio and measure its timing directly.

For a rhythmic short, lead with a conversational setup. Follow a longer explanation with a pair of quick thoughts, then give the turn its own space. Read the words aloud. Save the punctuation and paragraph breaks in the actual spoken text. Here is one possible reading of the music box scene.

```text
You turn the key, and the little dancer just stands there.
One more turn. Still nothing.

Then you notice the tiny tooth caught under her shoe.
You lift it...

and the whole stage spins.
```

When the user records the narration, give them the spoken text and time their take with [align-voice.py](../scripts/align-voice.py). Otherwise, during claimed planning, check `production_voices`. Follow the requested voice first. Otherwise choose `jeremy` for this kind of short. Check the [narration profile](sound-design.md) before generating. Send the short as one continuous performance through `production_audio` so the narrator can build toward the ending. Keep directions and labels out of the spoken text. Split only when necessary at natural paragraph boundaries within 2,000 characters per call, retaining the same voice. Keep speakers separate.

Before the board, run [cue-sheet.py](../scripts/cue-sheet.py) with `--words words.json --transcript spoken.txt`, the project `--fps` and `--frames` covering the measured recording. Keep the original script line breaks. Compare each line’s `duration_seconds` and `gap_before_seconds` to the intended rhythm. The first gap is the lead-in. Word boundaries only estimate pauses. Check the audio for breaths and trailing syllables.

Listen without music or picture. Mark the actual stressed word in each beat and the gap just before the turn. If every line has the same cadence, revise sentence lengths and punctuation before considering another authorized take. Avoid repeated blind generations. If the take runs long, cut redundant setup first. Keep a natural payoff and use the measured voice to time the board.

Save `file`, `wordsFile` and `profile.json` together. Each take starts at zero. Offset words by each take’s actual placement. For locked picture, inspect the waveform before trimming quiet interiors with short fades. Preserve consonants and breaths. Adjust individual phrases only where necessary, avoid a global speed change and remap every affected word, caption and picture cue.

Run [cue-sheet.py](../scripts/cue-sheet.py) on the **edited** alignment. Check the script against the actual spoken text before assigning captions. Use the first frame of an anchor word as a starting point, then inspect the frames on either side. The camera may begin its move earlier and arrive as the word is understood. Picture can cut during a word. Avoid a sequence of mechanical sentence-end cuts.

Save `02_beats.json` and a timed board in `03_board/`. Test the opening, the hardest explanation and the payoff together as a rough cut. Anchor the render plan to the measured take. If the client supplies a new reading later, preserve the original clock and remap picture, captions and sound together using the [edit guide](edit-and-delivery.md).
