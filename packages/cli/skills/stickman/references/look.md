# Look, acting, camera

## The one idea
Flat ink drawings of people live inside a real, lit, three-dimensional world. The people never change style. The world changes with every story: painted castle, textured canyon, ink-lined office, cel-shaded sea. If a frame feels wrong, it is usually because the world is not lit, or because the people are not lit by it.

## People (measured, in head widths)
| part | size |
|---|---|
| head | 1.0 wide, .93 high, white, soft lilac-grey shade on the lower edge |
| body | bean .73 wide, .93 high, one costume colour, one thin white light line on the left |
| legs | 1.3 long, single black line .07 thick, small foot or shoe |
| arms | single black line, ball hands, bend like a hose |
| whole | about 3.1 |
| ink line | .045 (16 px on a 358 px head) |

- No neck; the head overlaps the body and drops a small shadow on it.
- Far arm or leg is grey, so the flat drawing has a front and a back.
- Hair is one dark cap with three or four lighter strands.
- **One loud costume idea each**: a striped cap, a chef's hat, a bicorne, a red tie. Recognised at 7 % of the frame width.
- Head size in the frame: 22-36 % of the width when someone acts, 14-20 % in a group, about 7 % in a wide shot. Never hide a face behind the captions.
- Scene light colours the skin: blue in a night room, yellow in a sun patch, pink at sunset.

**Make the cast ours.** The style (flat ink people in a 3D world) is open to anyone; their characters are not. Change at least two of: skin tone, ears, nose, body shape, costume language, eye drawing. Keep one hero across episodes so people learn him. Agree the hero with the user once and save the settings.

## Faces: a small set, swapped in one frame
calm (half-closed eyes, tiny flat mouth) is the hero's normal face, held through chaos. smirk, warm, joy, laugh, smug, shock (ring eyes), panic (ring eyes, wavy mouth), angry (slanted brows, grid teeth), shout, sad, bored, sleep, fake (happy eyes + grid teeth, the lying boss), think. The mouth moves **only** on lines that character says. Blink every 1.6-3.2 s.
Extras on the head: sweat drop, tears, Zzz, steam from the ears, speed lines, impact ticks. One at a time.

## Acting
**How fast things move** (read frame by frame at 30 fps on the five references; frames from the first movement to arrival):

| what | frames | seconds |
|---|---|---|
| expression (eyes, brows, mouth) | 1, often straight out of a 2-3 frame blink | .03 |
| hand gesture: raise a pistol, tap a phone | 4-5 | .13-.17 |
| head tilt or turn, whole person turning round | 4-6 | .13-.20 |
| doubling over with laughter, falling off a bench | 5-7, then a slide of 6-8 | .17-.23 |
| bending down to the rail / standing up again | 9 / 10 | .30-.33 |
| slumping back into a throne | 12 | .40 |
| settling after any of these | 6-9, about 4 % past the mark | .2-.3 |
| hold before the next pose | - | .8-2.5 |
| walking | about 3 steps a second | |
| shaking somebody by the collar | about 5 shakes a second | |
| talking mouth | one dark mouth, open-closed once per syllable (about 5 a second), shape different every 1-2 frames | |

- **Speed follows the size of the move.** A pose that snaps to full in 2-3 frames whatever its size looks jumpy: that was our first draft, every pose 3 frames. Check this by reading single actions frame by frame at 30 fps; an automatic motion meter mostly counts thin wires and roof edges.
- The face changes first, on the word; the head starts with it, the body a frame or two later, the hands last.
- Between poses people are almost still: a blink, a look, a few degrees of drift. The camera carries the time. Laughing is the exception, the whole body shakes.
- A mouth never jumps between teeth, a round O and a grin inside one word.
- A pose per sentence for the subject, two in a long one. Listeners react .1-.2 s later. Big reactions use the whole body: 30-45 degrees, not a nod.
- The authority leans in, points, laughs with the whole body. The hero barely moves. The contrast is the joke.
- One side gag per scene that the narration does not mention: a pigeon, a spider in the machine, a tumbleweed, a moth, a taped-over sign.
- In-world text carries jokes and time: signs, newspapers, calendars, phones, labels. Two to four words, readable for .6 s or more.
- Nobody stands empty: breathing, sway, blinks, a hand doing something.

## Scenes
Median 3.0-4.7 s, from .9 to 12 s, 9-20 scenes a minute. A long scene has two to four places or events inside one flight.
Joins: **a crossfade of 6-9 frames with both cameras still moving.** The next scene starts .05-.09 s after the first word of a clause. A true hard cut happens 0-1 times a Short, on a punch line. Other joins: through a window, through an eye, whiteout from an explosion, a dark object passing the lens.
Do not put a whoosh on joins.

## Camera
Moving 80-96 % of the time; the picture travels 8-30 % of its width a second (median). It is one operator flying, never a slideshow of locked shots.
- **Open with a push**: about 2x closer in the first 1.5 s.
- **Connect facts with a flight**: follow the oil down to the sea and along to the pirates; drop into the canyon, rise over the rim, end on the man with the money.
- Pull back to reveal the joke or the size. Push in on the last word of an idea.
- Point of view for "you": own ball hands, eyelids, looking down at a phone.
- Same framing twice for a comparison (his train, their train).
- Roll 2-6 degrees through a move. Wide lens (24-32 mm on a 24 mm wide sensor), camera at chest or eye height, higher for geography.
- Rack or shallow focus on inserts only. Motion blur about a third of a frame. No hand-held shake.

## Light and colour
| | dark 5 % | middle | bright 95 % | saturation |
|---|---|---|---|---|
| five references | 11-42 | 40-144 | 177-231 | .42-.65 |

- One key colour and its opposite per scene. Warm orange, red or gold against royal or cobalt blue does most of the work. Green is rare and means something is off.
- Shadows are blue, violet or brown. Black belongs to the ink line.
- The light has a visible reason: window patch on a wall, lamp pool, low sun with rays, lanterns, a fire, a glow from the machine.
- **Write the colour story before building**: each scene one line "key colour / opposite / brightness". The mood changes with the plot: safe = warm and bright, doubt = pale, alone = pink or blue, danger = one deep blue, explanation = amber, payoff = the strongest colour of the film.
- Skies are two or three clean bands with drawn clouds, a giant sun or a storm front. Never an empty grey background, never a black screen.

## Captions
One word at a time, a short word joins its neighbour (1.27-1.36 words a card, about .35 s). White heavy grotesque, black edge, small hard shadow lower right, sentence case with the punctuation, centred, middle at 70.5 % of the height, capitals about 55 px high, never wider than ~60 %. No colour, no pop, same place all film. `assemble.py` draws them with Libre Franklin Black, which matched the reference in a side-by-side.

## Building it: scripts/cutout_kit.py (Blender 5.x)
Tested on Blender 5.2.2. People are flat meshes on cards that turn with the camera, so an orbit never shows an edge. One shared light group tints the whole cast with `mood()`.

```python
reset(); mood("sunset")                       # court day office sunset canyon moon storm lamp amber
cam  = Fly([(t, eye, look_at, lens_mm, roll_deg), ...])   # passes through every key, never stops
hero = Cutout("hero", body="#1f8a6d", hair="side", skin="#fbf3e6", ears=True, cam=cam.ob)
hero.body_shape(("band", .2, .3, "#d8402f"))  # draw the costume; body base z=0, top .93
hero.head_shape(("line", [(-.3,.5),(.3,.5)], .03))   # chin 0, crown .93
hero.key(t, pose="point_R", face="smirk", look=(.5,0), at=(x,y,z))   # t = seconds of the finished film
hero.talk(t0, t1); hero.walk(t0, t1, (x,y,z)); hero.sweat(t0, t1); hero.hold("R", prop); hero.reach(.24)
bake_all(f0, f1); cam.bake(f0, f1); frame_report(cam, [hero], f0, f1); render(folder, f0, f1, pct=50)
```
Poses: stand akimbo point_R point_L up_R cheer shrug crossed hold think laugh loom recoil slump sit. Any value can be overridden in `key()` (L, R hand targets, lean, tilt, drop).
World helpers: `solid()` (bevelled shapes with an ink edge), `ink()`, `paint(col, col2, light=.3)`, `glow()`, `gobo(ground, width, depth)` (a big soft shadow from something off screen), `tones(folder)` (dark/middle/bright of stills). `example_scene.py` shows a harbour, a ship with sails, a town, ice, a crowd of four and two flights: copy its structure, not its story.

**Making the cast your own** (all optional, defaults unchanged): `eyes="white"` (eyeballs with a pupil that really looks, skin-coloured lids), `hands="skin"`, `nose="button|long|wide|hook"`, `fat=.8-1.7` (body width), `hair="static"` (always standing up), `hat="peaked"` (officer's cap, blank disc, `hat_band=`) or `"hardhat"`, `face_shape(...)` for things that turn with the look (moustache, glasses, stubble), `glide(t0, t1, to)` for riding or rolling without steps. In a blackout, animate the node `EYEGLOW` of `char.eyeW` so only the eyes stay white.

**Timing in the kit:** `key(t, ...)` starts the move at t; without `ease` it takes .13 s (small gesture) to .33 s (whole body), head first and hands last, with a soft start and a small settle. For a hit on a word or a sound, start early and give the time yourself: `key(hit - .13, ease=.13, ...)`. Fill `cutout_kit.WORDS[:] = [(start, end, word), ...]` once and talking mouths open on the real syllables.

Rules that saved a re-render:
- Animate only through `key()`. Setting `hide_render` or a location by hand is overwritten by the bake.
- A prop thicker than the body hides the hands: give it to one hand and call `reach(half its depth + .04)`.
- **Every contact goes through `touch()`**: `hero.touch("R", t0, t1, (x, y, z) or function of seconds, ease=.18)` puts the hand exactly on a bar, a lever, a page, a pile or the other person's hand, whatever the camera and the pose do. A pose alone always misses the prop by a hand's width. The kit prints `TOUCH ...` when the prop is more than 1.25 arm lengths away: move the person or the prop, never stretch the arm.
- **Handing something over:** both people `touch()` the same world point; the prop changes owner on the one frame where both hands are on it. The person who receives reaches BEFORE that word.
- **Turning pages:** the hand takes the outer edge, lifts it to the middle and goes back while the leaf falls; the other hand rests beside the book. Stand the person about .14 m higher than usual at a desk, or the arms vanish behind the book.
- Props do not appear out of nothing: hang a ticket low in the hand and turn it up, clip the pen on the pad before the hand takes it, change a phone's screen instead of the phone.
- Two people in one 9:16 frame: put them 1.8 m apart at most and check that the outer ears are inside the frame (`frame_report`).
- Hats sit low on the brow; the kit lowers the face for them. Draw new hats at z .60 or higher.
- **Give every scene one deep shadow.** The first test looked pale: its darkest 5 % sat at 78, the references at 11-42. A `gobo()` over the foreground and a violet-blue fill brought it to about 29. `render(..., step=18)` prints the tones of each still.
- Colour view is Standard. Filmic views grey the flats.
- Render four stills per scene (start, .3, .7, end) at 40 % before any motion: it shows covered mouths, hidden props and dark frames in seconds a scene.
- Hold pads and papers at belly height; at chest height they cover the mouth of a big-headed person.
- On a wide body the hand targets move outward; to bring a phone to the ear use x about .60 / (1 + .75 * (fat - 1)).
- Cell bars, window bars, fences: gaps wider than a head (.53 m), and stand the person in a gap seen from the LAST camera key.
- The camera curve swings past a key when the next leg is much faster. Put one more key just before a fast leg, and one at the exact word where a number must be readable.
- Never let the camera leave a face before the end of that person's quoted line.
- In-world text: switch its shadow off, or every letter looks doubled.
- Suns and moons far away need their rings metres apart, or they flicker as stripes.
- Render stills every 18 frames at 50 % first and look at them side by side with the references. Then the full pass.
- Print on a curved page follows the page: build the lines from the same curve as the page, a few millimetres above it, with no shadow. Straight rods over a curved page look fine in a draft and float at full size.
- A rider or a seated person: the near leg goes in front of the machine (`leg_y`), the hands stay on the grips with `touch()` even while the machine moves.
- Before paying for a render, look at one full-size still of every place where a body meets a prop. Drafts at 40 % hide these faults.
