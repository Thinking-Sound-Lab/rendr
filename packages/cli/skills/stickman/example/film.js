// A film of five seconds with two shots, to copy from: `python3 scripts/film.py draft example/film.js`, and `python3 scripts/desk.py open example` to direct it.
// "He loaded a ship with ice and sent it to the hottest island he could find. The whole harbour burst out laughing."
import { Motes, barrel, blob, box, crate, cue, directed, direction, flag, go, gull, house, ice, load, planks, play, pole, poly, sea, ship, trees, seeded, THREE } from 'kit'
import * as people from './people.js'

const words = await load('words.fixed.json'), at = cue(words)

// ------------------------------------------------------------------ the place: built once, used by both scenes
const water = sea({ y: -1.5, amp: 0.16 })
const boat = ship({ L: 13, mark: (c, W, H) => { c.fillStyle = '#4aa8d8'; c.translate(W / 2, H / 2); c.scale(120, 120); c.fill(poly([[0, -1], [0.8, -0.5], [0.8, 0.5], [0, 1], [-0.8, 0.5], [-0.8, -0.5]])) } })

function harbour() {
  const g = new THREE.Group(), r = seeded(5)
  g.add(planks({ x0: -14, x1: 14, z0: -2.2, z1: 9 }))
  for (let x = -13; x <= 13; x += 3.25) g.add(box(0.5, 3.4, 0.5, '#7a4e30', { at: [x, -2.6, -2.3] })) // the posts of the quay
  g.add(crate(1.1).translateX(-4.4).translateZ(-0.9), crate(0.9, '#c48a4a').translateX(-3.4).translateZ(-1.3))
  const b = barrel(); b.position.set(4.9, 0, -0.9); g.add(b)
  const p = pole(6.4); p.position.set(-5.6, 0, -1.7); g.add(p, flag((c, W, H) => { c.fillStyle = '#e8503a'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffe2a0'; c.fillRect(0, H * 0.36, W, H * 0.28) }, 2.4, 1.3, { at: [-5.6, 6.2, -1.7] }))
  // the town on the other side of the water
  const T = trees(), shore = new THREE.Group()
  for (let i = 0; i < 10; i++) { const h = house({ x: 0, seed: 3 + i, plaster: ['#f0dcb0', '#e8b890', '#d8e0d0', '#f2c8a8'][i % 4], shutter: ['#2f7f78', '#a8412f', '#3f6a9a'][i % 3], door: ['#a8412f', '#3f6a9a', '#5a8a4a', '#8a5a34'][i % 4], roof: ['#c9583a', '#a8482f', '#d87a42'][i % 3], thing: null }); h.group.position.set(-38 + i * 8.7, -1.4 + 0.8 * r(), -46 - 5 * r()); h.group.scale.y = 0.85 + 0.35 * r(); shore.add(h.group) }
  for (let i = 0; i < 40; i++) T.add(-56 + i * 2.9, -1 + r(), -57 - r() * 8, 3 + r() * 2.4, r)
  shore.add(T.build(), box(120, 1, 16, '#7f9a5a', { at: [0, -2.1, -52], kind: 'dirt', ink: 0 })); g.add(shore)
  return [
    g, { group: water.group },
    { group: boat.group, update: (t) => { boat.group.position.set(3.4, water.height(3, -6, t) + 0.5, -6.6); boat.group.rotation.set(0.018 * Math.sin(t * 1.3), Math.PI + 0.42, 0.014 * Math.sin(t * 1.1 + 1)) } },
    new Motes([-6, 6, 0.5, 6, -3, 4], 60, { col: '#fff0c8', bright: 0.35 }),
  ]
}

// ------------------------------------------------------------------ what they do
const SET = at('ice') + 0.1 // the block lands on its word
const pile = () => {
  const last = ice([[1.72, 0.96, 0, 0.95, 0.8, 0.8, 0.05]])
  return [ice([[1.4, 0, 0.1, 1.1, 0.95, 1.0, 0.1], [2.6, 0, -0.1, 1.05, 0.95, 1.0, -0.08], [2.75, 0.96, -0.1, 0.9, 0.85, 0.9, 0.2]]), { group: last, update: (t) => { last.visible = t >= SET } }]
}
const cube = (c, s = 0.8) => { blob(c, poly([[-s / 2, -s * 0.42], [s / 2, -s * 0.42], [s / 2, s * 0.42], [-s / 2, s * 0.42]]), '#bfeaff', { shade: '#7cc4ea', hi: '#ffffff', lw: 0.04 }) }
/** He swings the last block on to the pile and lets go: pull back, throw, follow through, and pleased with it. */
const place = {
  f: (t, ch) => {
    const k = [[0, 0.45, 0.35, 0.06, 0.05], [SET - 0.32, 0.2, 0.55, 0.16, -0.12], [SET, 1.5, -0.2, -0.02, 0.2], [SET + 0.22, 0.95, -0.5, 0.03, 0.02]]
    let i = 0; while (i < 3 && t >= k[i + 1][0]) i++
    const a = k[i], b = k[Math.min(3, i + 1)], u = i === 3 ? 1 : ((x) => x * x * (3 - 2 * x))((t - a[0]) / (b[0] - a[0])), m = (j) => a[j] + (b[j] - a[j]) * u, x = m(1), y = m(2), on = t < SET
    return { face: on ? 'strain' : 'proud', lean: m(4), crouch: m(3), hipW: 0.9, head: { turn: 0.6, rot: on ? -0.05 : 0.04 }, legs: { L: { to: [-0.3, 0] }, R: { to: [0.32, 0] } }, arms: { L: { to: [x - 0.34, y + 0.2] }, R: { to: [x + 0.34, y + 0.22] } }, held: (c, z) => { if (z === 0 && on) { c.save(); c.translate(x, -ch.body.h + ch.body.shoulderY + y); c.rotate(m(4) * 0.6); cube(c); c.restore() } } }
  },
}
const bird = (x, y, z, v, f = 0) => ({ name: 'Gull', draw: (c, t) => gull(c, { flap: Math.sin(t * 9 + f), tilt: 0.05 * Math.sin(t * 3 + f) }), at: (t) => [x + v * t, y + 0.3 * Math.sin(t * 1.4 + f), z], flip: v < 0, card: { w: 2, h: 1.4, feet: 0.7, shadow: false } })
const LAUGH = at('burst') - 0.28 // a laugh needs a breath first: on the word it is already loud

// ------------------------------------------------------------------ the shots: dir says which way somebody faces, 90 to the right, 270 to the left, 0 towards us
export const title = 'Ice for the hottest island' // what the desk calls it
export default directed({
  words, end: words.at(-1).end + 0.45, people, set: harbour, room: { x: [-9, 9], z: [-2.2, 6] }, direction: await direction(),
  shots: [
    {
      id: 'dock', at: 0, mood: 'gold', extras: pile,
      // It starts close on him and the ice, then goes back and up, off at once and softly to rest, until the ship and the water say what is going on.
      cam: [[[0.95, 1.8, 0.2], 7.2, -16, 3, { fov: 48 }], [[1.05, 2.0, 0], 7.6, -4, 6, { fov: 48, u: 0.37 }], [[0.6, 2.7, -1.2], 13, 10, 12, { fov: 52, ease: 'out' }]],
      cast: {
        merchant: { who: 'merchant', act: [[0, place], [at('hottest') - 0.1, 'point'], [at('find') + 0.1, 'cheer']], at: [0.2, 0.3], dir: 90 },
        docker: { who: 'docker', act: [[0, 'carry'], [1.35, 'shock'], [2.5, 'shrug']], at: go([-2.3, 0.1], [-1.56, 0.1], 0, 0.55), dir: 90 },
        sailor: { who: 'sailor', act: [[0, 'stand'], [at('hottest'), 'look'], [2.6, 'think']], at: [4.3, 1.0], dir: 270 },
        gull: bird(-6, 6.4, -4, 1.5), gull2: bird(7, 7.6, -8, -1.2, 2), gull3: bird(3, 5.4, -12, 0.9, 4),
      },
    },
    {
      id: 'laugh', at: at('The whole') - 0.05, mood: 'gold', extras: pile, // cut on the first word of the new thought
      cam: [[[-0.1, 2.0, 0.4], 11.5, 14, 6, { fov: 48 }], [[0, 1.85, 0.4], 9.6, -3, 4, { fov: 48 }]],
      cast: {
        merchant: { who: 'merchant', act: [[3.2, 'no']], at: [0, 0.2], dir: 90 },
        docker: { who: 'docker', act: [[3.2, 'point'], [LAUGH, 'laugh']], at: [-1.45, 0.9], dir: 90 },
        fishwife: { who: 'fishwife', act: [[3.2, 'shock'], [LAUGH - 0.12, 'laugh']], at: [1.5, 1.0], dir: 270 },
        sailor: { who: 'sailor', act: [[3.2, 'look'], [LAUGH + 0.06, 'laugh']], at: [2.6, -0.9], dir: 270 },
        boy: { who: 'boy', act: [[3.2, 'cheer'], [LAUGH + 0.12, 'laugh']], at: [-2.7, -0.4], dir: 90 },
        gull: bird(-6, 6.4, -4, 1.5), gull2: bird(9, 7.2, -8, -1.2, 2),
      },
    },
  ],
})
