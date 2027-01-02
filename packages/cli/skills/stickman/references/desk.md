# The director's desk

A page on the user's own computer where they direct the film by hand: drag people and the camera, change poses, faces, light and cuts, set how the camera moves, and write comments on the picture. Everything goes into `direction.json` beside `film.js`, and `film.py` reads it, so the finished pictures are what the desk showed. Nothing leaves the computer.

```sh
python3 SKILL/scripts/desk.py open my-film                     # opens http://127.0.0.1:4747 in the browser; run it in the background and leave it running
python3 SKILL/scripts/desk.py notes my-film --open             # what they changed, and the comments nobody has answered yet
python3 SKILL/scripts/desk.py answer my-film cmye6edaq "He walks in through the door now."
```

## How to direct a film together
1. **Open it as soon as the film moves**, even with half of it missing: the first draft with the voice is the right moment. Tell the user in two lines what it can do: click somebody to change them, drag beside them to turn the camera, press C and click to comment, and say "done" in the chat.
2. **Comments come in rounds.** Our film of a minute took fourteen of them and 44 comments. After each round: `notes --open`, do every one of them, draw stills of what changed, `film.py draft`, then `answer` each comment in one plain sentence. The open page shows new code and answers by itself and keeps what the user is doing.
3. **Read `direction.json` again right before you save your own changes.** The user goes on working while you do. Only `desk.py answer` writes to it; you change `film.js`.
4. What they moved by hand stays as it is, to the number. Need the same shot rebuilt? Write their camera into `film.js` and keep their framing. A shot marked "RIGHT AS IT IS" is not touched, not even to improve it.
5. A comment about one shot is often true for the whole film: "leg movement is not natural" means all walks. Fix it everywhere and say so.
6. **The full render waits until they say the film is finished.** Until then drafts are enough. Rendering early was stopped by the user, and rightly.

## A film the desk can open
`film.js` ends with `directed({ ... })`: the film as a list of shots. `example/film.js` is one.

```js
import { cue, directed, direction, go, load, route } from 'kit'
import * as people from './people.js'                          // everybody the desk may put into a shot
import { yard, hall } from './place.js'
const words = await load('words.fixed.json'), at = cue(words)
export const title = 'Ice for the hottest island'
export default directed({
  words, end: words.at(-1).end + 0.45, people, set: yard, direction: await direction(),
  room: { x: [-9, 9], z: [-4, 11] },                           // drawn on the desk's map
  shots: [
    { id: 'hook', at: 0, mood: 'day',
      move: { wait: 0.4, motion: 'out' },                      // stands still first, goes off at once, comes softly to rest
      cam: [[[0, 1.6, 0], 6, -20, 6, { fov: 44 }], [[0, 1.8, 0], 14, 10, 9]],
      cast: { hero: { who: 'hero', act: [[0, 'talk'], [at('laughs'), 'shrug']], at: [0, 0], dir: 60 } } },
    { id: 'office', at: at('The next') - 0.05, set: hall, mood: 'gold',
      cam: [[[0, 1.7, 0], 9, 0, 6], [[0, 2.1, 0], 4, 25, 4, { u: 0.6, ease: 'in' }], [[0, 1.7, 0], 7, 50, 6]],
      cast: { boss: { who: 'boss', ...route([[-4, 3], [-4, 0], [0, 0]], at('The next'), 1.92, { then: 0 }), act: 'walk' } } },
  ],
})
```

**A shot**: `id`, `at` (the second it begins), `mood`, `cam`, `cast`, and if wanted `hard: true` (a hard cut; otherwise a melt of three frames), `move`, `set` (a place of its own; shots that give the same function share it), `extras`, `dim`, `update`. Shots in a row that play in the same place are usually one shot with more camera keys.

**A camera key**: `[[x, y, z] it looks at, distance, degrees to the right, degrees up, { fov, roll, u, ease }]`. `u` is where in the shot it is reached, 0 to 1; left out, the keys are spread evenly. A `move` holds for the whole shot, an `ease` only for the way up to that key. Both know `even`, `out` (off at once, softly to rest), `in` (slowly off, arrives with speed) and `both`. `move.speed: 2` arrives in half the time and stands there, held by a hand.

**Somebody**: `who` (a name in `people`), `act` and `at` as in `kit.md`, and `dir`, which way they face *in the world*: 0 to the front, 90 right, 180 away, 270 left, or a function of time. From that and the camera the kit works out whether they are seen from the left, the right, the front or from behind, in every frame, however the camera goes round them. `from`, `to`: the seconds between which they are there. `size`, `lit`, `copies`, `card` as in `kit.md`.
`go(a, b, t0)` walks in a straight line (give `dir` too); `route([a, b, c], t0)` walks round corners and brings `at` and `dir` along; `.end` is when they are there, `.there` when they pass each point.

**A thing**: `{ name: 'Bucket', draw: (c, t) => ..., at, card, flip }`. `t` is the second of the film.

`moves: { dig: {...} }`, `moods: { dusk: mood({...}) }`: your own, by name; the desk lists them too. `always(t, { shot, mood })` runs in every shot.

`directed` and `film({ ... })` (kit.md) draw with the same kit. The desk opens only `directed` films. Use `film` and `take` for a flight over several places in one world that no list of shots can say.

## What the user can do there
| | |
|---|---|
| Move people (V) | drag somebody over the floor; Shift lifts them |
| Turn camera (T), slide camera (S), scroll | go round the scene, move sideways, zoom; on the whole shot, or on its start, its end or a point between |
| Comment (C) | click the spot and write |
| Left side | the room from above with the camera in it, lens, tilt, **camera speed** (even, ease out, ease in, both, speed, waiting), light, kind of cut |
| Right side | who somebody is, what they do, their face, direction and size; add somebody, hide somebody |
| Timeline | drag the edge of a shot to cut earlier or later; space plays with the voice; "Loop this shot" |
| This shot is right | nobody touches it any more |
| Undo, hold to compare | every change can be taken back; held, the film is shown as it was |

The last twenty versions of `direction.json` are in `build/direction/`.
