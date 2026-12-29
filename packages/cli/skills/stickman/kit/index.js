// Everything a film uses: `import { film, view, cue, load, man, act, ... } from 'kit'`. references/kit.md says what each thing does.
export { film, load, cue, take, view } from './stage.js'
export { captions, timed } from './caption.js'
// people and what they do
export { HATS, woman, man, soldier, ruler, today, couple } from './people.js'
export { FACES, TALL, fit, person, drawHead, hand, limb, leg, boot, foot } from './stick.js'
export { MOVES, act, blend, go, gently, hold, hop, hurl, play, reach, spots, stride, tr, walking } from './moves.js'
export * from './props.js'
export { INK, at, blob, dark, light, line, mix, oval, path, poly, soft, tube, within } from './ink.js'
// places
export { THREE, INK3, Masonry, bevel, canvas, grass, inkMaterial, many, noise2, paint, seeded, sky, solid, texture } from './world/base.js'
export * from './world/build.js'
export * from './world/effects.js'
export { DAWN, Fire, Motes, shaft, torch } from './world/light.js'
export { MOODS, disc, mixMood, mood, moon, spot } from './world/mood.js'
export { Card } from './world/card.js'
export { circle, fly, glide, whip } from './world/camera.js'
export { shots } from './world/shots.js'
export { orbit, step } from './world/travel.js'
