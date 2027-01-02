# The kit

`import { ... } from 'kit'` works in every file `film.py` opens; it is `kit/index.js` in this skill. three.js itself comes with it: `import { THREE } from 'kit'`. Read the source of a part before changing how it looks; every function has a line that says what it does.

**Units.** One unit is one head width; everybody is 3.05 tall. In the world x goes right, y up, z towards the viewer. In drawings (`draw`, `held`, props) y goes **down** and feet stand at (0, 0).
**Times** are seconds of the finished film, never of a scene. Never write a number where a word can stand: with `at('mud')` a new recording moves the whole film along.

## A film
```
my-film/  script.txt  spoken.txt  plan.txt          the words
          voice.wav  words.json  words.fixed.json  scenes.json
          people.js                                  export const hero = man({ ... })
          film.js                                    export default directed({ ... })   shots and moves may be files of their own
          direction.json                             what the user changed at the director's desk
          sound.json
          build/                                     all that film.py makes
```
**New films are written as a list of shots, `directed({ ... })`: `desk.md` says how.** Then the user can open them at the desk and change them by hand. What follows is `film({ ... })`, which `directed` is made of: the same people, moves, things and places, with a camera for flights through several places that don't fit into shots.
```js
import { cue, film, load, view, floor, house } from 'kit'
import { hero, boss } from './people.js'
const words = await load('words.fixed.json'), at = cue(words)      // at('mud') starts, at('mud', { end: true }) ends, at('so', { after: 20 })
const yard = () => [floor(), house({ x: -3, z: -4 }).group]               // built once however many scenes name it
export default film({
  timing: await load('scenes.json'), words,
  scenes: {
    hook: {
      mood: 'dawn', set: yard,
      camera: [view([1.1, 1.7, 0], 12, -12, 5), view([1.1, 1.7, 0], 8.5, 4, 5, { t: at('gold') })],
      cast: [
        { who: hero, act: [[0, 'stand'], [at('gold') - 0.86, 'throw']], at: [0, 0] },   // a throw lets go after .86 s
        { who: boss, act: [[0, 'look'], [at('laughs') - 0.28, 'laugh']], at: [2.2, -0.8], flip: true },
      ],
    },
    after: 'hook',                                                 // goes on in the same flight
  },
})
```
`film({ timing, words, scenes, captions, caption, samples, shutter, size, look })`: `captions: false` or your own `[[text, second], ...]`; `caption: { y: .705, px: 82 }`; `look` changes the grading of the whole film (`sat`, `con`, `vig`, `ex`).
**Several places in one world: `take(base, pieces)`.** The camera flies from place to place, or cuts.
```js
const shot = take(
  { set: world, mood: [[0, 'night'], [5, 'day', 1], [9.7, 'gold', .7]] },            // the light changes on the way
  [{ from: -1, to: 6, camera: [view([0, 6, 0], 33, -16, 10, { t: 2 }), view([2, 9, 0], 10, -172, 25, { t: 4.3 })], cast: [...], extras: () => [...], update },
   { from: 9.4, at: [-21, 78], camera: [...], cast: [...] }],                          // the camp, measured from its own middle
)
export default film({ timing, words, scenes: { hook: shot, guards: 'hook', towers: 'hook', king: 'hook' } })
```
A piece is there from `from` to `to`; `at` is where its own [0, 0] lies in the world. All keys together are one flight that circles what it looks at (`round: true`; also for a single scene): every key is a `view()` with its `t`, and `az` runs on past 180, so 25 down to -360 is once round, clockwise seen from above.

**A cut** is a word in a key: the key begins a new shot there, with a flight of its own.
```js
camera: [view(castle, 9, -362, 4, { t: 9.1 }), view(castle, 8.2, -357, 4, { t: 10.1 }),                       // still moving when it goes
         view(king, 18, -376, 19, { t: 9.95, cut: 5, mood: 'gold' }), view(king, 13, -363, 13, { t: 12 })]    // 5 frames of melt; `cut: 0` is a hard cut
```
Every shot needs two keys or more, in the order of their seconds. `mood` in such a key is the light from there on, so that another hour can begin with the cut. Keep the seconds of all cuts in one list, each hung on its word: `at('the king') + .09`. The melt lies half before and half after that second, so whoever is seen in the new shot has to be there .1 s earlier (`from`), and whoever belongs to the old one .1 s longer (`to`). `alone: true` in a piece of a `take` keeps its people and things out of the other shot while the two melt. `film.cuts` lists them, `film.py look film.js --cuts` draws five stills through each, and `film.py speeds` says how long the shots are.

Scenes that `scenes.json` names and `film.js` does not have yet are drawn grey, so a film can be watched from its first act on.

**What a scene can say**
| | |
|---|---|
| `mood` | a name, a mood, a function of time, or `[[0, 'gold'], [at('night'), 'night', .5]]`: night falls in half a second |
| `dim` | 1 to 0, or a function: switches off everything but fires |
| `set` | a function that builds the place. Scenes that give the **same function** share one |
| `extras` | a function: what only this scene has. Use only constants for times in it, never a variable that changes |
| `camera` | one or more keys, or a function of time. Keys without `t` are spread over the scene |
| `drift` | `{ from: [turn, push, lift], to: [...] }` round what it looks at; `false` for none |
| `leave`, `arrive` | how the camera goes to the next scene and comes into this one: `{ pan: 8, tilt, x, y, z, out: .5, in: .75, melt: .133 }`. Without them it alternates by itself |
| `hand` | how much the operator breathes: 1, or 0 |
| `cast` | see below |
| `update(t, { camera, scene, cast })` | anything else that moves |

`view([x, y, z], dist, az, el, { t, fov, lens, roll, slow, cut, mood })` makes a key from what it looks at: `az` degrees to the right, `el` degrees above. `lens` is the blur of what is not looked at.

**Cast.** Each entry is one drawing on a card that turns with the camera: `who` and `act`, or `draw(c, t, { act })` for anything drawn by hand.
`at`: `[x, z]`, `[x, y, z]` or a function of time (without y it stands on the ground) - `flip`: looks left; can be a function - `size` - `from`, `to`: seconds between which it is there - `off`: blinks at another moment - `copies: [[x, z, { size, flip, y }], ...]`: a crowd for the price of one - `card: { w, h, feet }`: bigger than 5.2 x 5.4 for a wide drawing; `shadow: false` for what flies - `lit: { fire: [r, g, b], at: [x, y, z] }`: light of its own - `roll`.

**A crowd.** `copies` make sixty out of three drawings. People who stand may be packed .9 apart: the front row hides the bodies behind it. People who crawl, sit or lie need room, or one body gets two heads: 3 apart in a row, 4.5-5 from row to row up the slope, every other row shifted by half a step, and nobody right behind somebody the film is about. Copies stand still; a crowd that moves is moved in `update`, card by card.

## People: `kit/people.js`
Everybody has a back and is drawn from behind when a `directed` film sees them so. `man({ name, SHIRT, HAIR, BOOT, CUFF, hat, HAT, BAND, beard, w, big, rest })`, `woman({ DRESS, APRON, HAIR, hat, ... })`, `soldier({ TUNIC, BAND, helmet, beard, badge })`, `ruler({ ROBE, FUR, hat, fur, beard })` for a king, a judge or a rich merchant, `today({ TOP, TROUSERS, TIE, glasses, print, back, ... })` for an office (`print(c)` draws on the chest, `back(c)` on the back).
`hat`: none short messy bun linen scarf nightcap ring topper straw tricorn flat crown nose kettle hard bowl. `rest` is the face somebody has when nothing happens.
`couple(c, below, above, { legs, bob, sway, kick, tuck, face, riderFace, hands })` draws one person carrying another on the back; call it from a cast entry's `draw`.
A hero of your own: copy the closest builder into the film's folder, change its shapes with `blob(c, path, colour)`, `line(c, points, width)`, `oval`, `poly`, `soft`, `at(c, x, y, angle, scale, draw)`, and end with `fit(...)`, which sets the height to 3.05.

**Faces**: bored calm side smirk smug wide shock panic strain puff tender whisper laugh cry sneer howl angry shout rage proud stern sheepish sad down. Or `{ ...FACES.calm, mouth: 'o', eye: ['open', x, y] }`.

## Moves: `kit/moves.js`
stand look lookdown talk whisper walk stroll run sneak point laugh shock shrug think no angry sad cheer wave carry push sit fall throw.
- `act: 'laugh'` runs from the start of the scene; `act: [[0, 'stand'], [at('laughs') - .28, 'laugh'], [12.4, 'point', { speed: .8 }]]` runs each from its own second and blends the body between them.
- `go(from, to, t0, speed)` is an `at` for somebody who walks: `go([-6, 0], [0, 0], 3)`. The speed is the walk's own (`MOVES.run.roll` for the others), so no foot slides. `.end` says when they are there.
- `route([[-6, 8], [-6, 0], [0, 0]], 3, speed, { then: 180 })`: the same round corners, for a `directed` film: `at` and `dir` in one, `.there` the seconds at each point.
- `stroll` and any move with `toUs: true`: in a `directed` film its legs go to the front and back when somebody comes straight at the camera or leaves it.
- `hold('walk', (c, t) => mug(c), { hand: 'R', rot, dx, dy, z: 1 })` puts a thing in a hand.
- `hurl({ back, hit, prop, full, faces })` throws whatever is in both hands; `.mouth(t, who)` is where it leaves them, for a `Pour` or a `Splash`.
- Own move: `{ f: (t, ch) => ({ face, lean, crouch, y, sq, hipX, hipW, head: { turn, rot, dx, dy, down }, arms: { L: { to: [x, y], hand: 'open', z }, R }, legs: { L: { to: [x, y] }, R }, held: (c, z) => {} }) }`. Hands count from the middle of the shoulders, feet from the ground. `tr(t, start, [second, value, seconds], ...)` moves a value and lets it settle; `spots(ch)` gives places for hands (`out`, `face`, `hang`), `reach(ch, pose, x, y)` turns a point of the world into one for a hand, `hop(t, start, seconds, height)` is a jump.

## Things: `kit/props.js`
In a hand or on the ground: spear sword mug letter scroll phone lantern tool('hammer' axe pick broom fork) coin chicken bag sack chest mud. Animals, which look right and walk with `step`: cow pig goose gull. `film.py sheet people.js wardrobe` shows them all, with every hat. A new thing: copy the closest one into the film's folder and change its shape.

## Places: `kit/world/build.js`
Give `set` a list of these (or of any three.js object). `solid(geometry, paint(colour), { at, rot, ink })` and `box(w, h, d, colour, { at, rot, kind })` make everything simple; `many(geometry, material, [{ p, s, r, c }])` makes hundreds of one.
- Ground: `floor` (earth, sand; `hole` for mud), `planks`, `cobbles`, `land` (hills, fields, a road, a wood; gives `.ground`), `sea` (`.height(x, z, t)` for boats), `grass`.
- Buildings: `room` (window, beams), `house` (`.open(0-1)`), `castle` (`.open(0-1)`, `.inside`), `tent`, `Masonry` for walls of single stones.
- Things: `crate barrel table bench cart wheel pole flag cloth sign board ship ice trees`, `lathe(PLATE)`, `silver()`, `silk()`. `board(draw, w, h, { glow })` is any flat picture: a map, a screen, a window. `sign([[text, px, y], ...])`.
- Objects with a `.group` go in as they are when they have an `update` of their own; otherwise give their `.group`.

## Weather, water, smoke: `kit/world/effects.js`
All have `update(t)` and go into `extras`: `Puffs` (smoke, dust), `Smash` (a boulder through a wall), `Sparks`, `Shadows` (a play on a wall), `Pour` (coins out of a chest), `Fling` (coins at the lens), `Mud({ x, z, rx, rz }, hits, { prints })` in a floor with that `hole`, `Splash` and `Crown` for what falls into mud or water (`water: '#bfe6f8'`), `Mist`, `shade` for what is dark behind a gate.
Light: `new Fire([x, y, z], { size, power, reach })` lights the people near it by itself, `torch`, `Motes` (dust in the air), `shaft` (a beam), `moon()`.

## Moods: `kit/world/mood.js`
dawn gold day hot rose night dark lamp room red storm. `mood({ sun, sunCol, sunI, skyCol, skyI, fill, fog, skyLook, ex, people })` makes another; start from the closest one's numbers. Night wants `moon()`, dark and storm want a `Fire`.

## Looking: `scripts/film.py`
`sheet people.js lineup|faces|moves|wardrobe [--who hero] [--moves walk,laugh]`, `look film.js 3.2 4.5`, `look film.js --scene dock --count 12`, `look film.js --joins`, `--full` for full size, `--clean` without captions, `still film.js 2.4 --out cover.jpg` (one picture, full size, no words), `speeds`, `draft`, `render`. For draft and render: `--scene`, `--from`, `--to`, `--again`, `--seconds 500`.
A message like "nobody says ..." or "there is no mood ..." is the kit's own and says what is wrong. `console.log` in `film.js` is printed too.

## What went wrong before
- A camera at a wall, inside a roof, or behind a tree: look at `--joins` after every change of a place.
- People stood inside a wall: a house begins at its own `z`. Put it at -4, people round 0, the camera at 9.
- Two cards at the same depth flicker: keep .2 of z between people.
- A time in `extras` that was a variable changed later: the effect never came. Constants only.
- Something thrown came out of the elbow: ask the move where the hand is, don't guess.
- A flat puddle seen from the side was a line: use `Mud` and look from above.
- A drawing cut off at its edge: give it a bigger `card`.
- The camera stood still or jumped: a key hung on a word that is said twice, and `at('years')` found the first one. Say `at('years', { after: 56 })`; the kit now stops at a key that goes back in time.
- A door, a wall or a wide sheet showed what stood behind it: people and animals who wait inside stand clear of it, 1 or more behind it, and start moving when it opens.
- Somebody was suddenly there in the middle of the picture. Let people come in from behind the camera (start 2-3 in front of the lens, to the side of what it looks at), from the edge, out of a door, or up out of the grass.
