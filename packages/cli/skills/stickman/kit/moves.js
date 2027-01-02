// Every move, written once for the stickman's body, so every character can do all of them.
// A move is a function of time (seconds) that gives a pose. Times follow what was read off the reference Shorts at 30 fps:
// a face changes in 1 frame, a hand takes 4-5, the whole body 9-12, then a small settle. Nobody is ever completely still.
import { FACES, INK, at, blob, dark, light, line, oval, path, person, poly } from './stick.js'
import { chest, chicken, coin } from './props.js'
const T = Math.PI * 2, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), sin = Math.sin, cos = Math.cos, abs = Math.abs
const snap = (u) => { u = cl(u); const k = 1.3; return 1 + (k + 1) * (u - 1) ** 3 + k * (u - 1) ** 2 } // arrives fast, goes 5 % past, settles
export const gently = (u) => { u = cl(u); return u * u * (3 - 2 * u) }
const mixv = (a, b, u) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * u) : a + (b - a) * u
/** A value through time: tr(t, start, [at, value, seconds], ...). It holds between moves. */
export const tr = (t, v, ...keys) => { for (const [at0, to, d = 0.3, e = snap] of keys) { if (t <= at0) break; v = mixv(v, to, e((t - at0) / d)) } return v }
const step = (t, first, ...keys) => { let v = first; for (const [a, x] of keys) if (t >= a) v = x; return v }
export const hop = (t, a, d, h) => { const u = (t - a) / d; return u > 0 && u < 1 ? 4 * h * u * (1 - u) : 0 }
const flap = (t) => ['small', 'tiny', 'o', 'small', 'flat', 'shout', 'small', 'tiny'][Math.floor(t * 9.5) % 8] // about five syllables a second

/** Places a hand can go, from the middle of the shoulder line. */
export const spots = (ch) => { const s = ch.body.shoulder, F = (ch.headH || 0.94) / 2, y0 = -F + (ch.sink ?? 0.12) - ch.body.shoulderY; return { s, out: (k, dx, dy) => [k * (s + dx), dy], face: (x, y) => [x, y + y0], hang: (k) => [k * (s + 0.13), 0.7] } }
/** A point in the world as seen from the body, for hands that touch things. */
export const reach = (ch, p, wx, wy) => { const B = ch.body, x = wx - (p.hipX || 0), y = wy + ch.legs - (p.crouch || 0) + (p.y || 0), a = -(p.lean || 0); return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a) + B.h - B.shoulderY] }

/** Legs of a walk: heel lands, foot rolls back, toe pushes, knee bends forward. */
export function stride(t, { cyc = 0.667, A = 0.32, lift = 0.15, dir = 1, tip = 0, toe = 0.24 } = {}) {
  const legs = {}, f = t / cyc
  for (const [side, off] of [['L', 0], ['R', 0.5]]) {
    const p = (((f + off) % 1) + 1) % 1; let x, y = 0, a = 0
    if (p < 0.55) { x = A - 2 * A * (p / 0.55); a = p < 0.1 ? -0.3 * (1 - p / 0.1) : p > 0.4 ? 0.6 * ((p - 0.4) / 0.15) : 0 } else { const u = (p - 0.55) / 0.45; x = -A + 2 * A * gently(u); y = -lift * sin(Math.PI * u); a = 0.6 * (1 - u) - 0.3 * u }
    a += tip; y -= a > 0 ? Math.sin(a) * toe : -a * 0.1 // turn the foot on its toe or heel, not through the ground
    legs[side] = { to: [dir * x, y], a: dir * a, flip: dir, knee: dir }
  }
  return { legs, f, bob: 0.03 + 0.045 * cos(2 * T * f), roll: sin(T * f) }
}
export const walking = (t, ch, o = {}) => {
  const w = stride(t, { toe: ch.toe, ...o }), { s } = spots(ch), d = o.dir || 1, sw = cos(T * w.f), g = o.swing ?? 0.24
  return { legs: w.legs, hipW: 0.55, crouch: w.bob + (o.low || 0), lean: d * (o.lean ?? 0.05) + 0.02 * w.roll, face: o.face || ch.rest, head: { turn: 0.5 * d, rot: 0.035 * sin(2 * T * w.f - 0.8), dy: 0.02 * cos(2 * T * w.f - 1) },
    arms: { L: { to: [-(s + 0.08) + d * g * -sw, 0.68 - 0.08 * abs(sw)], z: d * sw > 0 ? -1 : 1 }, R: { to: [s + 0.08 + d * g * sw, 0.68 - 0.08 * abs(sw)], z: d * sw < 0 ? -1 : 1 } } }
}
const face = (name, o) => ({ ...FACES[name], ...o })

export const MOVES = {
  stand: { label: 'Stand', dur: 2.2, f: (t, ch) => ({ face: ch.rest, sq: 0.014 * sin(T * t / 2.2), lean: 0.014 * sin(T * t / 2.2 + 1), head: { rot: 0.02 * sin(T * t / 2.2 - 0.7) } }) },
  look: { label: 'Look around', dur: 2.2, f: (t, ch) => ({ face: face('wide', { eye: ['open', tr(t, 0, [0.2, -1, 0.1], [0.95, 1, 0.1], [1.8, 0, 0.1]), 0] }), lean: tr(t, 0, [0.3, -0.05], [1.05, 0.06], [1.85, 0]), head: { turn: tr(t, 0.35, [0.25, -0.6, 0.2], [1.0, 0.7, 0.25], [1.85, 0.35, 0.2]), rot: tr(t, 0, [0.25, -0.05], [1.0, 0.06], [1.85, 0]) } }) },
  lookdown: { label: 'Look down', dur: 2.2, f: (t, ch) => ({ face: face('down', { eye: ['down', 0.5 * sin(t * 2.1)] }), head: { turn: 0.05, down: tr(t, 0, [0.03, 1.12, 0.2], [0.26, 1, 0.16]), dy: tr(t, 0, [0.03, 0.07, 0.22]), rot: 0.025 * sin(t * 2.1) } }) },
  talk: { label: 'Talk', dur: 2.2, f: (t, ch) => { const { out } = spots(ch), n = 0.03 * sin(T * 2.3 * t); return { face: face('calm', { eye: ['open', 0.4, 0], mouth: flap(t) }), head: { rot: n, dy: 0.02 * sin(T * 2.3 * t + 1) }, lean: tr(t, 0, [0.2, 0.05], [1.1, -0.04], [1.9, 0]), arms: { R: { to: tr(t, out(1, 0.13, 0.7), [0.15, out(1, 0.34, 0.12), 0.24], [0.6, out(1, 0.42, 0.2), 0.2], [1.1, out(1, 0.13, 0.7), 0.3]), hand: t > 0.2 && t < 1.15 ? 'open' : 'ball' }, L: { to: tr(t, out(-1, 0.13, 0.7), [1.0, out(-1, 0.36, 0.1), 0.24], [1.45, out(-1, 0.42, 0.22), 0.2], [1.9, out(-1, 0.13, 0.7), 0.3]), hand: t > 1.05 && t < 1.95 ? 'open' : 'ball' } } } } },
  whisper: { label: 'Whisper', dur: 2.2, f: (t, ch) => { const p = spots(ch); return { face: t < 0.65 ? face('side', { eye: ['half', t < 0.35 ? -1 : 1, 0], mouth: 'flat' }) : face('whisper', { mouth: Math.floor(t * 8) % 3 ? 'small' : 'tiny' }), lean: tr(t, 0, [0.1, -0.04], [0.55, 0.17]), head: { turn: tr(t, 0.35, [0.1, -0.5, 0.2], [0.55, 0.6, 0.2]), rot: tr(t, 0, [0.55, 0.08]) + 0.015 * sin(T * 4 * t) }, arms: { R: { to: tr(t, p.hang(1), [0.55, p.face(0.52, 0.2), 0.24]), hand: t > 0.6 ? 'open' : 'ball', a: t > 0.6 ? -1.35 : undefined } } } } },
  walk: { label: 'Walk', dur: 2, roll: 1.92, f: (t, ch) => walking(t, ch) },
  /** Straight at us or away from us: in a directed film one foot comes to the front while the other goes back. From the side, `walk` is the better one. */
  stroll: { label: 'Walk straight at us', dur: 1.24, roll: 2.4, f: (t, ch) => { const q = (T * t) / 0.62, side = sin(q + 0.35), { s } = spots(ch), g = 0.07 * sin(q - 0.3); return { ...walking(t, ch, { cyc: 0.62, A: 0.4, lift: 0.3 }), toUs: true, hipX: 0.07 * side, lean: -0.035 * side, crouch: 0.06 + 0.05 * cos(2 * q), head: { turn: 0.15, rot: 0.045 * side, dy: 0.02 * cos(2 * q - 1) }, arms: { L: { to: [-(s + 0.16) - g, 0.64 - g], z: 1 }, R: { to: [s + 0.16 - g, 0.64 + g], z: 1 } } } } },
  run: { label: 'Run', dur: 1.9, roll: 4.6, f: (t, ch) => { const { s } = spots(ch), o = { cyc: 0.42, A: 0.46, lift: 0.36, lean: 0.2, face: 'panic' }, p = walking(t, ch, o), sw = cos(T * t / 0.42); return { ...p, y: 0.05 + 0.07 * cos(2 * T * t / 0.42 + 2.4), arms: { L: { to: [-s - 0.02 - sw * 0.4, 0.3 + 0.24 * sw], z: sw > 0 ? -1 : 1 }, R: { to: [s + 0.02 + sw * 0.4, 0.3 - 0.24 * sw], z: sw < 0 ? -1 : 1 } } } } },
  sneak: { label: 'Sneak', dur: 2.4, roll: 0.8, f: (t, ch) => { const p = walking(t, ch, { cyc: 1.2, A: 0.28, lift: 0.3, tip: 0.35, low: 0.1, lean: 0.1, face: face('side', { mouth: 'tiny' }) }), { s } = spots(ch), b = 0.04 * sin(T * t / 0.6); return { ...p, head: { ...p.head, turn: 0.55 }, arms: { L: { to: [-s + 0.12, 0.06 + b], a: 1.3, elbow: 1 }, R: { to: [s + 0.3, 0.0 - b], a: 1.3, elbow: 1 } } } } },
  point: { label: 'Point', dur: 2, f: (t, ch) => { const { out, s } = spots(ch), jab = 0.09 * (hop(t, 0.95, 0.22, 1) + hop(t, 1.2, 0.22, 1)); return { face: t < 0.42 ? ch.rest : 'sneer', lean: tr(t, 0, [0.12, -0.1, 0.2], [0.38, 0.12, 0.26], [1.7, 0]), head: { turn: tr(t, 0.35, [0.38, 0.6, 0.15]), rot: tr(t, 0, [0.12, -0.06], [0.38, 0.05]) }, arms: { R: { to: tr(t, out(1, 0.13, 0.7), [0.12, [s - 0.05, 0.08], 0.2], [0.4, [s + 0.98, -0.1], 0.18], [1.68, out(1, 0.13, 0.7)]).map((v, i) => v - (i ? 0 : jab)), hand: t > 0.4 && t < 1.72 ? 'point' : 'ball', a: t > 0.4 && t < 1.72 ? 0.02 : undefined, elbow: -1 }, L: { to: tr(t, out(-1, 0.13, 0.7), [0.3, out(-1, 0.02, 0.5)]) } } } } },
  laugh: { label: 'Laugh', dur: 2.4, f: (t, ch) => { const h = ch.body.h * 0.33, go = t > 0.3 ? 1 : 0, sh = go * sin(T * 5.2 * t); return { face: t < 0.28 ? 'smirk' : t > 1.3 ? 'howl' : 'laugh', sq: tr(t, 0, [0.08, 0.05], [0.3, 0]) + 0.022 * sh, lean: tr(t, 0, [0.1, -0.05], [0.3, -0.2, 0.3], [1.25, 0.3, 0.32]) + 0.012 * sh, crouch: tr(t, 0, [1.25, 0.12]), head: { rot: tr(t, 0, [0.3, -0.16], [1.25, 0.12]) + 0.03 * sh, dy: 0.02 * sh, turn: 0.35 }, arms: { L: { to: tr(t, spots(ch).hang(-1), [0.3, [-0.12, h]]) }, R: { to: t < 1.25 ? tr(t, spots(ch).hang(1), [0.34, [0.18, h + 0.12]]) : [ch.body.shoulder + 0.18, 0.52 + 0.2 * abs(sin(T * 2.4 * (t - 1.25)))] } } } } },
  shock: { label: 'Shock', dur: 2.2, f: (t, ch) => { const { out } = spots(ch), y = hop(t, 0.22, 0.42, 0.5), shiver = t > 0.8 ? 0.012 * sin(T * 13 * t) : 0; return { face: t < 0.2 ? ch.rest : t < 1.05 ? 'shock' : 'panic', y, sq: tr(t, 0, [0.06, -0.13, 0.14], [0.2, 0.12, 0.12], [0.62, -0.16, 0.1], [0.74, 0, 0.3]), lean: tr(t, 0, [0.62, -0.09]) + shiver, head: { turn: 0.4, hatY: hop(t, 0.26, 0.62, 0.52), rot: shiver * 2 }, legs: y > 0.02 ? { L: { to: [-0.34, -y * 0.25], a: 0.4 }, R: { to: [0.34, -y * 0.25], a: -0.4 } } : {}, arms: { L: { to: tr(t, out(-1, 0.13, 0.7), [0.2, out(-1, 0.5, -0.5), 0.16], [0.95, out(-1, -0.12, -0.06), 0.24]), hand: 'open', a: t < 0.95 ? -2.2 : -1.2 }, R: { to: tr(t, out(1, 0.13, 0.7), [0.2, out(1, 0.5, -0.5), 0.16], [0.95, out(1, -0.12, -0.06), 0.24]), hand: 'open', a: t < 0.95 ? -0.9 : -1.9 } } } } },
  shrug: { label: 'Shrug', dur: 2, f: (t, ch) => { const { out } = spots(ch), up = tr(t, 0, [0.2, 1, 0.26], [1.5, 0, 0.3]), on = t > 0.25 && t < 1.55; return { face: on ? face('calm', { eye: ['shut'], brow: [-0.08, -0.06], mouth: 'frown' }) : ch.rest, sq: 0.03 * up, head: { dy: 0.09 * up, rot: 0.1 * up + 0.01 * sin(T * t) }, arms: { L: { to: mixv(out(-1, 0.13, 0.7), out(-1, 0.48, 0.12), up), hand: on ? 'open' : 'ball', a: on ? -2.5 : undefined }, R: { to: mixv(out(1, 0.13, 0.7), out(1, 0.48, 0.12), up), hand: on ? 'open' : 'ball', a: on ? -0.64 : undefined } } } } },
  think: { label: 'Think, then idea', dur: 2.6, f: (t, ch) => { const p = spots(ch), idea = t > 1.5; return { face: idea ? face('smirk', { eye: ['open', 0.3, -0.4], brow: [-0.08, -0.06] }) : face('calm', { eye: ['half', 0.9, 0], brow: [0.02, -0.07], mouth: 'flat' }), y: hop(t, 1.5, 0.22, 0.1), head: { rot: tr(t, 0, [0.1, 0.09], [1.5, -0.03, 0.2]), turn: tr(t, 0.35, [0.1, 0.5], [1.5, 0.2, 0.15]) }, lean: tr(t, 0, [0.1, -0.04], [1.5, 0]), arms: { L: { to: tr(t, p.hang(-1), [0.1, [0.12, 0.34]], [1.5, p.hang(-1)]) }, R: { to: tr(t, p.hang(1), [0.12, p.face(0.2, 0.5), 0.26], [1.5, p.out(1, 0.3, -0.82), 0.2]).map((v, i) => v + (i && !idea && t > 0.45 ? 0.025 * sin(T * 3 * t) : 0)), hand: idea ? 'point' : 'ball', a: idea ? -1.57 : undefined } } } } },
  no: { label: 'Arms crossed: no', dur: 2, f: (t, ch) => { const q = t > 0.5 && t < 1.5 ? sin(T * 2.2 * (t - 0.5)) : 0; return { face: 'stern', lean: tr(t, 0, [0.1, -0.05]), sq: 0.01 * sin(T * t), head: { turn: 0.1 + 0.6 * q, rot: 0.03 * q }, arms: { L: { to: tr(t, spots(ch).hang(-1), [0.1, [0.2, 0.3]]), z: 1 }, R: { to: tr(t, spots(ch).hang(1), [0.16, [-0.2, 0.22]]), z: 1 } } } } },
  angry: { label: 'Anger', dur: 2.4, f: (t, ch) => { const { out } = spots(ch), n = Math.floor(t / 0.36), u = (t / 0.36) % 1, up = u < 0.62 ? sin(Math.PI * u / 0.62) : 0, hit = u > 0.62 ? 1 - (u - 0.62) / 0.38 : 0, L = n % 2 === 0, fist = (k) => ({ to: out(k, 0.24, 0.5 - 0.1 * hit) }); return { face: t < 1.05 ? 'angry' : 'rage', sq: -0.05 * hit + 0.02 * up, crouch: 0.04 * hit, lean: (L ? 0.05 : -0.05) * up, head: { droop: t > 1.05, turn: 0.35, rot: 0.02 * sin(T * 9 * t), hatY: t > 1.05 ? 0.05 * hit : 0 }, legs: { L: { to: [-0.24, L ? -0.3 * up : 0] }, R: { to: [0.24, L ? 0 : -0.3 * up] } }, arms: { L: fist(-1), R: fist(1) } } } },
  sad: { label: 'Sad', dur: 2.6, f: (t, ch) => { const { out } = spots(ch), sigh = tr(t, 0, [1.0, 0.045, 0.4, gently], [1.45, -0.04, 0.5, gently]); return { face: t < 0.2 ? ch.rest : t > 1.0 && t < 1.5 ? face('sad', { eye: ['shut'] }) : 'sad', sq: sigh, crouch: tr(t, 0, [0.2, 0.05, 0.6, gently]), lean: tr(t, 0, [0.2, 0.07, 0.6, gently]), head: { droop: t > 0.2, dy: tr(t, 0, [0.2, 0.1, 0.5, gently]), rot: tr(t, 0, [0.2, 0.16, 0.6, gently]) + 0.02 * sin(T * t / 2.6), turn: 0.45 }, arms: { L: { to: tr(t, out(-1, 0.13, 0.7), [0.2, out(-1, 0.05, 0.8), 0.6, gently]) }, R: { to: tr(t, out(1, 0.13, 0.7), [0.2, out(1, 0.05, 0.8), 0.6, gently]) } }, legs: { R: { to: [0.24 + 0.1 * hop(t, 1.9, 0.4, 1), -0.06 * hop(t, 1.9, 0.4, 1)] } } } } },
  cheer: { label: 'Cheer', dur: 2.1, f: (t, ch) => { const { out } = spots(ch), y = hop(t, 0.2, 0.46, 0.55) + hop(t, 0.9, 0.46, 0.55), land = Math.max(0, 1 - abs(t - 0.74) / 0.1) + Math.max(0, 1 - abs(t - 1.44) / 0.1) + Math.max(0, 1 - abs(t - 0.12) / 0.09), w = 0.08 * sin(T * 4 * t); return { face: 'laugh', y, sq: -0.12 * land + 0.06 * cl(y * 3), head: { hatY: y * 0.35, rot: 0.05 * sin(T * 2 * t) }, legs: y > 0.03 ? { L: { to: [-0.44, y * 0.2 - 0.1], a: 0.22 }, R: { to: [0.44, y * 0.2 - 0.1], a: -0.22 } } : {}, arms: { L: { to: tr(t, out(-1, 0.13, 0.7), [0.14, out(-1, 0.34, -0.92), 0.16]).map((v, i) => v + (i ? 0 : w)), hand: 'open', a: -1.9 }, R: { to: tr(t, out(1, 0.13, 0.7), [0.14, out(1, 0.34, -0.92), 0.16]).map((v, i) => v + (i ? 0 : w)), hand: 'open', a: -1.24 } } } } },
  wave: { label: 'Wave', dur: 2, f: (t, ch) => { const { out } = spots(ch), w = t > 0.3 && t < 1.65 ? sin(T * 2.7 * (t - 0.3)) : 0; return { face: t < 0.15 ? ch.rest : face('tender', { eye: ['open', 0.2, 0] }), lean: tr(t, 0, [0.12, -0.05], [1.65, 0]), head: { rot: tr(t, 0, [0.12, 0.07], [1.65, 0]), turn: 0.35 }, arms: { R: { to: tr(t, out(1, 0.13, 0.7), [0.12, out(1, 0.42, -0.62), 0.24], [1.65, out(1, 0.13, 0.7)]).map((v, i) => v + (i ? 0 : 0.12 * w)), hand: t > 0.2 && t < 1.7 ? 'open' : 'ball', a: t > 0.2 && t < 1.7 ? -1.45 + 0.45 * w : undefined } } } } },
  carry: { label: 'Carry something heavy', dur: 2, roll: 1.1, f: (t, ch) => { const p = walking(t, ch, { cyc: 0.86, A: 0.24, lift: 0.1, lean: -0.1, low: 0.09, face: t % 2 < 1.2 ? 'strain' : 'puff' }), y = 0.42, sway = 0.03 * sin(T * t / 0.86); return { ...p, arms: { L: { to: [-0.4 + 0.1, y + 0.2] }, R: { to: [0.56, y + 0.2] } }, held: (c, z) => { if (z === 1) at(c, 0.13, -ch.body.h + ch.body.shoulderY + y, sway * 1.5, 1, () => { for (const [x, yy, a] of [[-0.24, -0.3, 0.2], [0.02, -0.36, 0.5], [0.24, -0.3, 0.1], [-0.1, -0.33, 0.9]]) coin(c, x, yy, 0.09, a); chest(c) }) } } } },
  push: { label: 'Push', dur: 2.1, roll: 0.5, f: (t, ch) => { const w = stride(t, { cyc: 0.72, A: 0.2, lift: 0.09, toe: ch.toe }), heave = 0.04 * sin(2 * T * t / 0.72), p = { lean: 0.36 + heave * 0.5, crouch: 0.16 + heave * 0.4, hipX: -0.42, hipW: 0.6, face: 'strain', head: { turn: 0.55, rot: 0.1 } }; for (const s of ['L', 'R']) { p.legs ??= {}; p.legs[s] = { ...w.legs[s], to: [w.legs[s].to[0] - 0.72, w.legs[s].to[1]] } } const X = 0.86; return { ...p, arms: { L: { to: reach(ch, p, X, -1.12), z: 1, elbow: -1 }, R: { to: reach(ch, p, X, -1.42), z: 1, elbow: 1 } }, before: (c) => { blob(c, path((q) => q.roundRect(X, -1.62, 0.42, 1.62, 0.06)), '#a9a2b4', { lw: 0.045, hi: '#e4dfec' }); line(c, [[X + 0.1, -1.1], [X + 0.24, -0.92], [X + 0.2, -0.7]], 0.02, '#6f6680') } } } },
  sit: { label: 'Sit down', dur: 2.2, f: (t, ch) => { const seat = 0.4, C = ch.legs - seat - 0.1, c0 = tr(t, 0, [0.15, -0.03, 0.14, gently], [0.3, C, 0.3]), on = cl((t - 0.3) / 0.25), kick = t > 0.8 ? 0.12 * sin(T * 1.1 * (t - 0.8)) : 0, K = (k) => ({ to: [k * 0.2 + 0.36 * on + (k > 0 ? 1 : -1) * kick * 0.5, -0.02 * on - abs(kick) * 0.3], flip: on > 0.5 ? 1 : k, knee: on > 0.5 ? 1 : k, a: on ? -0.15 - kick * k : 0 }); return { face: t < 0.6 ? ch.rest : face('smug', { mouth: 'smile' }), crouch: c0, sq: tr(t, 0, [0.52, -0.07, 0.08], [0.62, 0, 0.3]), lean: tr(t, 0, [0.15, 0.08, 0.15, gently], [0.4, -0.04]), hipW: 0.8, legs: { L: K(-1), R: K(1) }, head: { rot: tr(t, 0, [0.5, 0.06, 0.12], [0.65, 0]) + 0.02 * sin(T * 1.1 * t), dy: tr(t, 0, [0.52, 0.05, 0.08], [0.62, 0]) }, arms: { L: { to: tr(t, spots(ch).hang(-1), [0.3, [-ch.body.shoulder - 0.16, 0.74]]) }, R: { to: tr(t, spots(ch).hang(1), [0.3, [ch.body.shoulder + 0.02, 0.72]]) } }, before: (c) => { const w = ch.body.w / 2 + 0.16; for (const x of [-w, w]) line(c, [[x * 0.8, -seat], [x, 0]], 0.09); blob(c, path((q) => q.roundRect(-w - 0.04, -seat - 0.04, w * 2 + 0.08, 0.13, 0.04)), '#a5602e', { lw: 0.04, hi: '#d9925a' }) } } } },
  fall: { label: 'Fall over', dur: 2.4, f: (t, ch) => { const { out } = spots(ch), C = ch.legs - 0.06, y = hop(t, 0.3, 0.36, 0.45), on = t > 0.62, air = t > 0.3 && !on; return { face: t < 0.25 ? ch.rest : t < 1.0 ? 'shock' : face('sad', { eye: ['half', 0, 0], mouth: 'wavy' }), y, crouch: tr(t, 0, [0.34, C, 0.3, gently]), sq: tr(t, 0, [0.62, -0.2, 0.07], [0.72, 0, 0.35]), lean: tr(t, 0, [0.1, 0.1, 0.18], [0.3, -0.28, 0.25], [0.7, -0.06, 0.4]) + (t > 1 ? 0.05 * sin(T * 0.9 * (t - 1)) : 0), hipW: 1, legs: air || on ? { L: { to: tr(t, [-0.2, 0], [0.28, [-0.4, -0.45], 0.2], [0.55, [-0.62, -0.02], 0.16]), a: 0.9 }, R: { to: tr(t, [0.2, 0], [0.28, [0.5, -0.5], 0.2], [0.55, [0.62, -0.02], 0.16]), a: -0.9 } } : {}, head: { turn: 0.35, hatY: hop(t, 0.35, 0.6, 0.55), rot: tr(t, 0, [0.3, -0.12], [0.62, 0.12, 0.12], [0.8, 0]) + (t > 1 ? 0.07 * sin(T * 0.9 * (t - 1) - 0.8) : 0), stars: t > 0.95 ? t * 4.4 : undefined }, arms: { L: { to: tr(t, out(-1, 0.13, 0.7), [0.24, out(-1, 0.55, -0.4), 0.18], [0.62, out(-1, 0.36, 0.82), 0.16]), hand: t < 0.7 ? 'open' : 'ball' }, R: { to: tr(t, out(1, 0.13, 0.7), [0.24, out(1, 0.55, -0.4), 0.18], [0.62, out(1, 0.36, 0.82), 0.16]), hand: t < 0.7 ? 'open' : 'ball' } }, after: on && t < 1.05 ? (c) => { const u = (t - 0.62) / 0.43; c.globalAlpha = 1 - u; for (const k of [-1, 1]) blob(c, oval(k * (0.7 + 0.5 * u), -0.08 - 0.12 * u, 0.14 + 0.1 * u, 0.1 + 0.08 * u), '#efdcc0', { lw: 0.024, shade: '#cdb394' }); c.globalAlpha = 1 } : undefined } } },
}

/** A throw with both arms, like emptying a bucket: the thing is pulled down and back while the body turns away and one foot leaves the ground (8 frames),
 *  held for a breath, hurled with the whole body (5 frames), then the body falls after it, lands on the front foot and enjoys it.
 *  back: when the pull starts, hit: when it flies. flung: starts out of the throw before instead of standing. prop(c): drawn round its middle, opening upwards. */
export const hurl = ({ back = 0.35, hit = 0.86, flung = false, prop = (c) => chest(c), full = (c) => { for (const [x, y, a] of [[-0.3, -0.29, 0.2], [0.3, -0.29, 0.5], [-0.12, -0.35, 1.1], [0.14, -0.36, 0.1], [0, -0.3, 0.6]]) coin(c, x, y, 0.1, a) }, faces = {} } = {}) => {
  const go = hit - 0.1, F = { flung: face('strain', { sweat: 0 }), back: face('angry', { eye: ['half', 1, 0], brow: [0.09, -0.07], mouth: 'puff' }), hurl: face('shout', { eye: ['squeeze'], brow: [0.02, -0.1] }), after: face('smug', { mouth: 'grin', brow: [-0.08, -0.03] }), end: face('smirk', { eye: ['half', 0, 0], brow: [0.03, -0.1] }), ...faces }, pull = hit - back - 0.14
  /** Where the thing is, from the middle of the shoulder line: x, y, how far it's tipped. */
  const thing = (t) => {
    const th = tr(t, flung ? -0.16 : 0.75, [back, 2.2, pull, gently], [go, -0.4, 0.17, gently], [hit + 0.1, -0.08, 0.2, gently], [hit + 0.34, 0.86, 0.3, gently]), r = tr(t, flung ? 0.94 : 0.66, [back, 0.74, pull, gently], [go, 0.98, 0.17, gently], [hit + 0.34, 0.78, 0.3, gently]), a = tr(t, flung ? 1.75 : 0.06, [back, 0.46, pull, gently], [go + 0.05, 1.86, 0.14, gently], [hit + 0.34, 2.25, 0.26, gently])
    return [r * cos(th), r * sin(th) + 0.05, a + (t > hit + 0.1 ? 0.07 * sin(T * 8 * t) * cl(1 - (t - hit - 0.1) / 0.5) : 0)]
  }
  const f = (t, ch) => {
    const [x, y, a] = thing(t), H = (u, v) => [x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a)], y0 = -ch.body.h + ch.body.shoulderY, w = 0.012 * sin(T * 11 * t) * (t > back + pull * 0.6 && t < go ? 1 : 0), up = hop(t, go + 0.04, 0.2, 0.1), land = tr(t, 0, [go + 0.23, 1, 0.05, gently], [go + 0.29, 0, 0.22, gently]), lift = tr(t, 0, [back + 0.03, 1, pull, gently], [go, 0, 0.13, gently]), kick = tr(t, flung ? 0.55 : 0, [back, 0, 0.2, gently], [go + 0.03, 1, 0.14, gently], [hit + 0.3, 0, 0.2, gently])
    return { face: t < back + (flung ? 0 : 0.05) ? (flung ? F.flung : ch.rest) : t < go ? F.back : t < hit + 0.13 ? F.hurl : t < hit + 0.42 ? F.after : F.end, y: up,
      lean: tr(t, flung ? 0.3 : 0, [back, -0.36, pull + 0.03, gently], [go, 0.4, 0.17, gently], [hit + 0.12, 0.26, 0.14, gently], [hit + 0.24, -0.1, 0.26, gently]) + w, hipX: tr(t, flung ? 0.1 : 0, [back, -0.08, pull, gently], [go, 0.18, 0.17, gently], [hit + 0.24, 0.04, 0.28, gently]),
      crouch: tr(t, flung ? 0.02 : 0, [back, 0.17, pull, gently], [go, -0.03, 0.12, gently], [hit + 0.34, 0, 0.2]) + 0.12 * land, sq: tr(t, 0, [back, -0.07, pull, gently], [go, 0.1, 0.1, gently], [hit + 0.04, 0, 0.14, gently]) - 0.1 * land, hipW: 0.95,
      head: { turn: tr(t, 0.5, [back, 0.62, 0.16], [hit + 0.36, 0.16, 0.18]), rot: tr(t, flung ? 0.12 : 0, [back, -0.12, pull, gently], [go + 0.02, 0.2, 0.17, gently], [hit + 0.2, -0.1, 0.26, gently]) + w * 2, dy: 0.05 * land + tr(t, 0, [back, 0.05, pull, gently], [go, -0.03, 0.12, gently], [hit + 0.2, 0, 0.2]), level: 0.45 },
      legs: { L: { to: [-0.22 - 0.24 * kick, -0.2 * kick], a: 0.75 * kick, knee: kick > 0.05 ? 1 : -1 }, R: { to: [0.24 + 0.08 * lift + 0.18 * tr(t, flung ? 1 : 0, [back, 0, 0.2, gently], [go, 1, 0.13, gently], [hit + 0.34, 0, 0.25, gently]), -0.17 * lift], a: -0.32 * lift, knee: 1 } },
      arms: { L: { to: H(-0.33, 0.2), z: 1 }, R: { to: H(0.42, 0.04), z: 1 } },
      held: (c, z) => { if (z === 1) at(c, x, y0 + y, a, 1, () => { if (t < hit - 0.02 && a < 0.95) full(c); prop(c) }) } }
  }
  /** The opening of the thing as seen from the feet, x to the right and y up: where whatever is thrown leaves it. */
  const mouth = (t, ch) => { const [x, y, a] = thing(t), p = f(t, ch), sq = p.sq, X = (x + 0.36 * sin(a)) * (1 - sq * 0.6), Y = (y - 0.36 * cos(a) - ch.body.h + ch.body.shoulderY) * (1 + sq), l = p.lean; return [p.hipX + X * cos(l) - Y * sin(l), ch.legs - p.crouch + p.y - X * sin(l) - Y * cos(l)] }
  return { f, mouth, hit }
}
MOVES.throw = { label: 'Throw', dur: 2.4, ...hurl() }

const mixNum = (a, b, u, d = 0) => (a ?? d) + ((b ?? d) - (a ?? d)) * u
/** A pose between p and q. Numbers, hands and feet travel; the face, the kind of hand and what is held are q's at once. */
export function blend(p, q, u, ch) {
  const o = { ...q }, s = ch.body.shoulder + 0.13, h = (ch.hips ?? 0.16) + 0.03
  for (const k of ['y', 'sq', 'lean', 'crouch', 'hipX']) o[k] = mixNum(p[k], q[k], u)
  o.hipW = mixNum(p.hipW, q.hipW, u, 1); o.head = { ...q.head, turn: mixNum(p.head?.turn, q.head?.turn, u, 0.35) }
  for (const k of ['dx', 'dy', 'rot', 'hatY', 'down']) o.head[k] = mixNum(p.head?.[k], q.head?.[k], u)
  o.arms = {}; o.legs = {}
  for (const [side, k] of [['L', -1], ['R', 1]]) {
    const a = p.arms?.[side] || {}, b = q.arms?.[side] || {}, f = p.legs?.[side] || {}, g = q.legs?.[side] || {}, rest = [k * s, 0.7], foot = [k * h, 0]
    o.arms[side] = { ...b, to: mixv(a.to || rest, b.to || rest, u) }; o.legs[side] = { ...g, to: mixv(f.to || foot, g.to || foot, u), a: mixNum(f.a, g.a, u) }
  }
  return o
}
/** Several moves one after another: [[second, move, {speed}], ...]. Each move runs on its own clock from its own second. The face changes at once, the body takes d seconds. */
export const play = (list, { d = 0.17 } = {}) => {
  const L = list.map(([t, m, o = {}]) => ({ t, speed: 1, ...o, f: typeof m === 'string' ? MOVES[m].f : m.f || m }))
  const pose = (i, t, ch) => L[i].f(Math.max(0, t - L[i].t) * L[i].speed, ch)
  return { f: (t, ch) => { let i = L.length - 1; while (i > 0 && t < L[i].t) i--; const q = pose(i, t, ch), u = (t - L[i].t) / d; return i && u < 1 ? blend(pose(i - 1, t, ch), q, gently(u), ch) : q } }
}
/** Where somebody is who walks from a to b ([x, z] each), starting at t0. The speed is the walk's own (1.92 head widths a second; run 4.6, sneak 0.8), so no foot slides. Has .end: when they are there. */
export const go = (a, b, t0, speed = MOVES.walk.roll) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]), f = (t) => mixv(a, b, cl(((t - t0) * speed) / (n || 1))); f.end = t0 + n / speed; return f }

/** Somebody who walks along points ([x, z] each) from second t0 on and turns round at every corner: `{ who, ...route([door, corner, desk], t0), act: 'walk' }` in the cast of a directed film.
 *  at and dir are functions of time, there: the second at which each point is reached, end: the last of them. then: which way they face at the end. */
export const route = (points, t0, speed = MOVES.walk.roll, { then } = {}) => {
  const there = [t0], way = []; points.slice(1).forEach((b, i) => { const a = points[i]; there.push(there[i] + Math.hypot(b[0] - a[0], b[1] - a[1]) / speed); way.push((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI) }); if (then != null) way.push(then)
  const leg = (t) => { let i = 0; while (i < points.length - 2 && t >= there[i + 1]) i++; return i }
  return { there, end: there.at(-1), at: (t) => { const i = leg(t); return mixv(points[i], points[i + 1], cl((t - there[i]) / (there[i + 1] - there[i] || 1))) }, dir: (t) => way.slice(1).reduce((d, w, i) => { const u = cl((t - there[i + 1]) / 0.2 + 0.5); return d + ((((w - way[i] + 180) % 360) + 360) % 360 - 180) * u * u * (3 - 2 * u) }, way[0]) }
}
/** A move with something in a hand: hold('walk', (c, t) => mug(c), { hand: 'R' }). rot: how it is turned; dx, dy: from the hand; z 1: before the body, -1: behind it. from, to: seconds of the move while it is held. */
export const hold = (move, thing, { hand = 'R', rot = 0, dx = 0, dy = 0, z = 1, from = -1, to = 1e9 } = {}) => {
  const m = typeof move === 'string' ? MOVES[move] : Array.isArray(move) ? play(move) : move
  return { ...m, f: (t, ch) => {
    const p = m.f(t, ch), k = hand === 'L' ? -1 : 1, [x, y] = p.arms?.[hand]?.to || [k * (ch.body.shoulder + 0.13), 0.7], was = p.held
    return t < from || t >= to ? p : { ...p, held: (c, q) => { was?.(c, q); if (q === z) at(c, x + dx, y - ch.body.h + ch.body.shoulderY + dy, typeof rot === 'function' ? rot(t) : rot, 1, () => thing(c, t)) } }
  } }
}

/** Draws one person doing a move, with blinking and everything loose (scarf, crown, feather, skirt, hair) trailing behind the body.
 *  clock: the frame's own time, when t runs through an open shutter: the body may blur, a face never changes inside a frame. */
export function act(c, ch, move, t, { off = 0, clock = t } = {}) {
  const m = typeof move === 'string' ? MOVES[move] : move, at0 = (x) => m.f(Math.max(0, x), ch), p = at0(t), H = ch.body.h + 0.4
  const pos = (q) => [(q.hipX || 0) + sin(q.lean || 0) * H + (q.head?.rot || 0) * 0.5 + (q.head?.turn || 0) * 0.12, (q.y || 0) - (q.crouch || 0) + (q.sq || 0) * H - (q.head?.dy || 0)]
  const a = pos(p), b = pos(at0(t - 0.06)), d = pos(at0(t - 0.12)), lx = a[0] - (b[0] + d[0]) / 2, ly = a[1] - (b[1] + d[1]) / 2
  if (clock !== t) p.face = at0(clock).face; p.head = { ...p.head }; p.head.flop = (p.head.flop || 0) + cl(-lx * 1.5, -0.5, 0.5) + 0.02 * sin(4 * t); p.head.feather = (p.head.feather || 0) + cl(lx * 1.4 - ly * 1.1, -0.6, 0.6) + 0.04 * sin(3.1 * t + 1); p.head.crown = p.head.crownAt ?? -0.08 + cl(-lx * 0.7, -0.2, 0.2); p.swing = cl(-lx * 0.7, -0.14, 0.14)
  const f = typeof p.face === 'string' ? FACES[p.face] : p.face, bl = (clock + off + 0.4) % 2.3; if (bl < 0.09 && ['half', 'open'].includes(f.eye[0])) p.face = { ...f, eye: ['shut'] }
  person(c, ch, p); return p
}
