# Look, acting, camera

Two kinds of rules are in here: what was measured on the reference Shorts frame by frame, and what had to be corrected after the first film made with this kit was watched scene by scene. The second kind overrules the first.

## The one idea
Flat ink drawings of people live inside a real, lit, three-dimensional world. The people never change style. The world changes with every story: painted castle, textured canyon, ink-lined office, cel-shaded sea. If a frame feels wrong, it is usually because the world is not lit, or because the people are not lit by it.

## People (measured, in head widths)
| part | size |
|---|---|
| head | 1.0 wide, .93 high, white, soft lilac-grey shade on the lower edge |
| body | bean or robe, one costume colour, one thin light line on the left |
| legs, arms | single black lines, .075 thick, ball hands |
| whole | **3.05 for everybody**, without the hat. Only the width changes |
| ink line | .045 (16 px on a 358 px head) |

- The white ball head, bean body and thin black limbs are the format: keep them. Without them nobody recognises it.
- No neck; the head overlaps the body and drops a small shadow on it.
- Knees are nearly straight and point the way somebody goes. A leg that bends like a hose looks broken.
- **One loud costume idea each**: a striped cap, a chef's hat, a bicorne, a red tie. Recognised at 7 % of the frame width, and by the black outline alone.
- Head size in the frame: 22-36 % of the width when someone acts, 14-20 % in a group, about 7 % in a wide shot. Never hide a face behind the captions.
- Two faces stand at least 1.1 heads apart, or hats and arms cover them.
- **In a crowd, no two bodies read as one.** A man who crawls half inside his neighbour is one body with two heads, and a helmet right behind a head is that man's hat: the viewer stops and asks what it is. Give everyone 2 heads of room sideways or clearly another depth, and look at the crowd in every shot, because a new camera place brings a new clash. Nobody notices a man who stands elsewhere after a cut, or after the camera looked away: move him then, rather than empty the picture. The same goes for animals in a doorway and for people who run past each other: give each one a lane of his own. Distances that worked are in `kit.md`, "A crowd".

**Make the cast ours.** The style is open to anyone; other channels' characters are not. Originality comes from costume, silhouette, props and jokes, not from changing the head. Keep one hero across episodes so people learn them.

## Faces
Change in **one frame, on the word**, often straight out of a blink. While somebody acts, a new face about three times a second; the hero's calm (half-closed eyes, tiny flat mouth) holds through chaos. The mouth moves **only** on lines that character says. One extra at a time: sweat, tears, stars, steam.

## Acting
| what | frames at 30 fps |
|---|---|
| expression | 1 |
| hand gesture | 4-5 |
| head tilt or turn, whole person turning round | 4-6 |
| doubling over with laughter, falling off a bench | 5-7, then a slide of 6-8 |
| bending down / standing up | 9-10 |
| settling after any of these | 6-9, about 4 % past the mark |

The kit's moves have these times built in. For a move of your own:
- **Four steps: pull back (about 10 frames), do it (4-5), follow through, reaction.** Without the first step a throw is a twitch; without the last nobody cared.
- Hands travel at least two head widths in a big gesture. A hand that moves less does not read on a phone.
- Hands act before light things: a sheet, a hat, a page follows the hand by 2-3 frames.
- **Everybody in the picture reacts.** Whoever throws, catches, carries, is carried, hears an insult or loses something shows it with face, body and hands. This was the first thing missed in our first film: an arm that throws while the face stays the same looks like a puppet.
- Listeners react .1-.2 s after the word. A laugh needs a breath first: start it .28 s **before** its word.
- Big reactions use the whole body: 30-45 degrees, not a nod. The authority leans in, points, laughs with everything. The hero barely moves. The contrast is the joke.
- One side gag per scene that the narration does not mention: a furious goose, a pig with a necklace, a gull that steals a hat, a taped-over sign.
- Text in the world carries jokes and time: signs, letters, calendars, phones. Two to four words, readable for .6 s or more.
- Two people as one body (carrying, riding, wrestling): count the feet. Four boots, all visible.
- Few things in the air, big and slow, are better than many small fast ones: five coins that turn read as gold, sixty are noise.
- No pose may change between two whole frames. Look at the frames before and after every change of move.

## Camera
**It is one operator who never stands still, and who cuts when the story takes a new breath.** Long moves carry the film; cuts give it a pulse. A film with a hard cut between all its scenes was sent back, and so was one without a single cut.
- Moving 80-96 % of the time in the references; the picture travels 8-30 % of its width a second.
- **The opening is one unbroken move**, 3-12 s long (3.1, 4.8, 6.0 and 11.7 s in the four biggest): the act, then what the hook names. Never cut in it.
- **After that a new shot every 3-4 s on average**, 11-19 in 65 s, none of them at even distances: a detail may last 1.4 s, a good move 6 s.
- **Cut on the first word or two of a new thought**: "The | king gives him", "But | all he says", "So | they", "You see, | ...", "The next | morning". Good reasons: another place or hour; an answer (a reverse shot); a face that reacts; a detail nobody would see otherwise (the ladder under the coat); a punch line that needs the wide picture. No reason, no cut: something that rises, falls, runs or flies is followed instead.
- **How it looks: a melt of 4-6 frames** (`cut: 5` in a camera key, see `kit.md`), so short that it reads as a soft cut. A hard cut (`cut: 0`) is rare: once or twice in a film, for an answer or a shock. No pan, no whoosh, no black; voice and tune run on over it.
- **The new picture is clearly another one**: from wide to close or back, or 30 degrees or more round, and both shots are moving when they meet. The same framing a little closer looks like a mistake.
- **A cut lets you put the camera where it sees best.** Try five places for every new shot, not the one the last move happened to end at.
- **Where a trip shows something, travel instead of cutting.** The camera is already moving when it leaves and arrives with the same speed in the same direction. One trip takes 1.0-1.3 s: .5 s to leave, .75 s to arrive, 8-10 degrees of pan. Never more than about 6 % of the width a frame: faster is a whip and feels like a cut. `film.py speeds` measures it.
- **Build the places of one act into one world** (the castle on its hill, the camp on the hill across the valley): `take` in `kit.md`. Then every change is a choice: go round the building, sink with the arrow, rise from the men to the guard, or cut. Long melts with a pan in every join (8 frames and more) were sent back as "lots of cuts".
- **Change what stands there while nobody sees it.** Night becomes day while the camera swings from one tower to the next; the sixty leave the field while it looks at the archer; the hero of the next place already stands there when the first one has left the picture.
- **Two scenes in the same place are one flight.** Write one scene with more keys, or give the second scene the first one's id.
- **What the narrator names is in the picture, whole, on its word.** "An enemy castle" is a castle from roof to gate, not a wall with a door.
- Keep the speed even. Spread the keys so that `film.py speeds` shows a plateau (about 7 % where the camera circles something that stays in the middle), not peaks.
- Leave towards something open. A trip that starts at a wall shows a wall. Never through black, never a white flash.
- Alternate the direction, or let it follow the story: with the runner, up with the smoke, down with the falling ball.
- Within a scene there is always a slow drift: a few degrees round what it looks at. The same framing for 2 s looks dead even with a drift; go closer, rise, or follow a hand.
- **Open close on the act** for about half a second to a second, then one clear move to the thing the hook names, arriving on its word. All eight openings we looked at do that.
- Connect facts with a flight: follow the oil down to the sea and along to the pirates.
- Pull back to reveal the joke or the size. Push in on the last word of an idea.
- 9:16 is narrow. The picture is about .41 of the distance wide at fov 40: one person acting from 5-7 away, two from 8, three from 9-11 at fov 48, a place at fov 48-55 from 12 or more.
- **What the story is about is filmed so that it can be recognised.** Mud, water, gold or a map on the ground is seen from above (12-20 degrees, or more), with things lying in it: from the side it is a brown line.
- Point of view for "you": own ball hands, eyelids, looking down at a phone.
- Same framing twice for a comparison (his train, their train), and for the reveal: sixty cows on exactly the places where sixty men crawled, seen from the same spot, need no explanation.
- Never let the camera leave a face before the end of that person's quoted line.

## Light and colour
| | dark 5 % | middle | bright 95 % | saturation |
|---|---|---|---|---|
| five references | 11-42 | 40-144 | 177-231 | .42-.65 |
| aim for, by day | about 20 | about 100 | 213-240 | .5-.6 |
| at night | about 15 | about 80 | 200 | .5 |

- One key colour and its opposite per scene. Warm orange, red or gold against royal or cobalt blue does most of the work. Green is rare and means something is off.
- **Strong, not loud.** Full colours on people and props, calmer ones on floors, walls and boards. If everything shines, nothing does.
- **Glow belongs to fire, sun and gold, in small places.** It never lies over a face, and soft bright patches stay under 7 % of the picture. More than that was sent back as too much glow.
- Shadows are blue, violet or brown. Black belongs to the ink line. Every scene needs one deep shadow.
- The light has a visible reason: window patch, lamp pool, low sun, lantern, fire.
- **Write the colour story before building.** The mood changes with the plot: safe = warm and bright, doubt = pale, alone = pink or blue, danger = one deep blue or red, explanation = amber, payoff = the strongest colour of the film.
- Skies have clouds, a giant sun or a storm front. Never an empty grey background, never a black screen.

## Scenes
Median 3.0-4.7 s, from .9 to 12 s, 9-20 scenes a minute. A long scene has two to four places or events inside one flight. The next scene starts on the first word of a clause.

## Captions
One word at a time, a short word joins its neighbour (1.27-1.36 words a card, about .35 s). White heavy grotesque, black edge, small hard shadow, sentence case with the punctuation, centred, middle at 70.5 % of the height. 10 % bigger on the first frame. No colour, same place all film. The kit makes them by itself out of `words.fixed.json`.

## Cover
One still that shows the strange act and makes the title's question visible; nothing in it hints at the answer. Draw it on its own (`cover.js`, `film.py still`) rather than take a frame:
- One big face near the lens, whole, looking at us, 30-40 % of the width. The hero may stand nearer or larger than in the film.
- Behind it, small but clear, the one who ought to stop it. Both read at 180 pixels wide.
- Three or four others, not sixty. No words, no captions.
- What matters lies in the middle 1080x1350: some places cut the rest off.

## Before the full render
1. Four stills a scene at half size: covered mouths, hidden props, dark frames.
2. Every join: `film.py look film.js --joins`.
3. The main action of every scene frame by frame.
4. One full-size still where a body meets a prop, a seat, a page or another body.
5. The whole draft with sound, once, as a viewer: where do you look away?
