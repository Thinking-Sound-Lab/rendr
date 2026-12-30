// Things people hold and animals that walk about, drawn in ink like the people. Units are head widths; y grows downwards; (0, 0) is where the thing is held or stands.
// Animals look to the right; `step` (0-1, over and over) makes them walk, without it they stand. A new thing: copy the closest one and change its shape.
import { INK, at, blob, dark, light, line, oval, path, poly, soft, within } from './ink.js'
const GOLD = '#f7c23c'
export function spear(c, L = 3.9) { line(c, [[0, 1.6], [0, 1.6 - L]], 0.1); line(c, [[0, 1.58], [0, 1.6 - L]], 0.052, '#a5672f'); blob(c, poly([[0, 1.05 - L], [0.12, 1.5 - L], [0.05, 1.66 - L], [-0.05, 1.66 - L], [-0.12, 1.5 - L]]), '#d5dce6', { lw: 0.03, shade: '#8f9ab0' }) }
/** A royal promise in writing. Origin: middle of the page. */
export function scroll(c, lines, { w = 1.5, h = 1.75, sub } = {}) {
  blob(c, path((p) => { p.moveTo(-w / 2, -h / 2); p.lineTo(w / 2, -h / 2); p.quadraticCurveTo(w / 2 - 0.03, 0, w / 2, h / 2); p.lineTo(-w / 2, h / 2); p.quadraticCurveTo(-w / 2 + 0.03, 0, -w / 2, -h / 2) }), '#f6e4b8', { shade: '#d9b878', lw: 0.036, dx: -0.03 })
  for (const s of [-1, 1]) blob(c, path((p) => p.roundRect(-w / 2 - 0.09, (s * h) / 2 - 0.085, w + 0.18, 0.17, 0.085)), '#e9cd92', { shade: '#b98a4e', lw: 0.034, dx: 0, dy: -0.04 })
  c.save(); c.scale(0.01, 0.01); c.textAlign = 'center'; c.textBaseline = 'middle'; const n = lines.length; lines.forEach(([s, px, col = '#2a1418'], i) => { c.font = `${px}px Luminari, Papyrus, serif`; c.fillStyle = col; c.fillText(s, 0, (i - (n - 1) / 2) * (h * 100 * 0.76) / n - (sub ? 8 : 0)) }); c.restore()
  blob(c, soft([[0.46, -0.13], [0.6, -0.16], [0.7, -0.02], [0.64, 0.12], [0.49, 0.14], [0.4, 0.02]].map(([x, y]) => [x * (w / 1.5), y + h / 2 - 0.08])), '#c9283a', { hi: '#ff8a80', lw: 0.026 })
}
export function goose(c, { mad = 1, open = 0, step, wing = 0, tilt = 0, y = 0 } = {}) { // about 0.95 tall
  const foot = (i) => step == null ? [[-0.06, 0.12][i], 0] : [0.03 + Math.cos((step + i / 2) * 6.283) * 0.13, Math.max(0, Math.sin((step + i / 2) * 6.283)) * 0.09]
  c.save(); c.translate(0, -y)
  for (const i of [0, 1]) { const [x, up] = foot(i); line(c, [[[-0.06, 0.12][i], -0.2], [x, -0.02 - up]], 0.04); line(c, [[x - 0.03, -0.01 - up], [x + 0.1, -0.01 - up]], 0.04) }
  c.rotate(tilt)
  blob(c, path((p) => { p.moveTo(0.18, -0.95); p.bezierCurveTo(0.36, -0.98, 0.4, -0.76, 0.3, -0.66); p.bezierCurveTo(0.24, -0.52, 0.42, -0.42, 0.34, -0.22); p.bezierCurveTo(0.2, -0.08, -0.28, -0.08, -0.46, -0.3); p.quadraticCurveTo(-0.56, -0.44, -0.62, -0.52); p.quadraticCurveTo(-0.38, -0.5, -0.14, -0.5); p.bezierCurveTo(0.06, -0.5, 0.12, -0.6, 0.1, -0.74); p.bezierCurveTo(0.08, -0.88, 0.1, -0.94, 0.18, -0.95) }), '#fffefb', { shade: '#cfc6e4', lw: 0.04 })
  if (!wing) line(c, [[0.1, -0.4], [-0.1, -0.2], [-0.42, -0.4]], 0.028); else at(c, 0.06, -0.42, wing, 1, () => blob(c, path((p) => { p.moveTo(0.06, 0.0); p.quadraticCurveTo(-0.1, 0.2, -0.36, 0.1); p.quadraticCurveTo(-0.5, 0.06, -0.6, -0.1); p.quadraticCurveTo(-0.3, -0.12, 0.06, 0) }), '#fffefb', { shade: '#cfc6e4', lw: 0.036 }))
  blob(c, poly([[0.33, -0.86], [0.56, -0.83 - open], [0.33, -0.78]]), '#f08a24', { lw: 0.026 }); if (open) blob(c, poly([[0.33, -0.78], [0.53, -0.74 + open], [0.31, -0.72]]), '#d86a1a', { lw: 0.026 })
  c.fillStyle = INK; c.fill(oval(0.26, -0.83, 0.028, 0.032)); if (mad) line(c, [[0.18, -0.92], [0.33, -0.87]], 0.036)
  c.restore()
}
export function pig(c, { step, y = 0, tilt = 0, nod = 0, shut = 0, beads = false } = {}) { // about 0.75 tall; beads: it wears somebody's necklace
  c.save(); c.translate(0, -y)
  ;[-0.36, -0.2, 0.18, 0.32].forEach((x, i) => { const a = step == null ? 0 : (step + [0, 0.5, 0.5, 0][i]) * 6.283, X = step == null ? x : x + Math.cos(a) * 0.1, up = step == null ? 0 : Math.max(0, Math.sin(a)) * 0.08; line(c, [[x, -0.3], [X, -0.03 - up]], 0.08) })
  c.translate(0, -0.12); c.rotate(tilt)
  c.save(); c.strokeStyle = INK; c.lineWidth = 0.04; c.lineCap = 'round'; c.beginPath(); c.arc(-0.76, -0.54, 0.07, 0.4, 5.4); c.stroke(); c.restore()
  blob(c, soft([[-0.66, -0.74], [0.3, -0.78], [0.62, -0.6], [0.5, -0.08], [-0.5, -0.06], [-0.74, -0.3]]), '#f7a9ae', { dx: -0.08, hi: '#ffd6d4', lw: 0.042 })
  if (beads) for (let i = 0; i < 6; i++) blob(c, oval(0.2 + Math.sin(i * 0.5) * 0.09 - 0.02 * i, -0.62 + i * 0.1, 0.05, 0.05), GOLD, { lw: 0.022, shade: '#d9822b', dx: -0.015 })
  c.translate(0.3, -0.5); c.rotate(nod); c.translate(-0.3, 0.5)
  blob(c, oval(0.52, -0.5, 0.29, 0.27), '#f7a9ae', { dx: -0.05, lw: 0.042 }); for (const [x, r] of [[0.36, -0.5], [0.6, 0.35]]) at(c, x, -0.74, r, 1, () => blob(c, poly([[-0.09, 0.04], [0.02, -0.16], [0.1, 0.03]]), '#e58a94', { lw: 0.034 }))
  blob(c, oval(0.68, -0.42, 0.12, 0.1), '#ec8a95', { lw: 0.03, dx: -0.03 }); c.fillStyle = INK; for (const x of [0.65, 0.72]) c.fill(oval(x, -0.42, 0.016, 0.03))
  for (const x of [0.45, 0.63]) { if (!shut) within(c, path((p) => p.rect(x - 0.1, -0.58, 0.2, 0.2)), () => c.fill(oval(x, -0.56, 0.036, 0.042))); line(c, [[x - 0.06, -0.58], [x + 0.06, -0.58]], 0.028) }
  c.restore()
}
export const coin = (c, x, y, r = 0.08, a = 0, sq = 0.62) => at(c, x, y, a, 1, () => { blob(c, oval(0, 0, r, r * sq), GOLD, { lw: 0.022, shade: '#d9822b', dx: -0.015, dy: -0.015 }); c.save(); c.strokeStyle = '#c9742a'; c.lineWidth = 0.014; c.stroke(oval(0, 0, r * 0.55, r * sq * 0.55)); c.restore() })
export function chicken(c) { // the bone sits in the hand at (0, 0), meat upwards
  line(c, [[0, 0.1], [0, -0.16]], 0.12); line(c, [[0, 0.1], [0, -0.16]], 0.062, '#fff6e6'); for (const x of [-0.035, 0.035]) blob(c, oval(x, 0.13, 0.045, 0.04), '#fff6e6', { lw: 0.024 })
  blob(c, soft([[-0.17, -0.2], [-0.24, -0.5], [0, -0.62], [0.24, -0.5], [0.17, -0.2], [0, -0.1]]), '#c1662a', { hi: '#f0a35a', lw: 0.036 }); blob(c, oval(0.13, -0.47, 0.085, 0.075), '#f3cf9d', { lw: 0.02 })
}
/** A flat puddle of mud, for a drawing. A Mud from effects.js is the real one. */
export function mud(c, w = 1.6, h = 0.24) { blob(c, soft([[-w, -h * 0.5], [-w * 0.5, -h], [w * 0.4, -h * 0.9], [w, -h * 0.4], [w * 0.9, h * 0.6], [w * 0.1, h], [-w * 0.8, h * 0.7]]), '#7a4a2e', { shade: '#5a3222', dx: 0, dy: 0.06, lw: 0.034 }); for (const [x, y, r] of [[-w * 0.5, 0, 0.18], [w * 0.45, h * 0.1, 0.24]]) { c.fillStyle = '#a8704a'; c.fill(oval(x, y, r, r * 0.2)) } }
export function chest(c) { // origin: middle of the box
  const W = 0.46, H = 0.28, wood = '#a5602e'
  blob(c, path((p) => { p.moveTo(-W, -H); p.lineTo(W, -H); p.lineTo(W * 0.94, H); p.lineTo(-W * 0.94, H); p.closePath() }), wood, { hi: '#d9925a', lw: 0.04 }); line(c, [[-W, 0], [W, 0]], 0.018, dark(wood, 0.5))
  for (const x of [-0.3, 0.3]) blob(c, path((p) => p.rect(x - 0.045, -H, 0.09, H * 2)), '#5a5262', { lw: 0.02 }); blob(c, path((p) => p.roundRect(-0.065, -H - 0.02, 0.13, 0.17, 0.03)), GOLD, { lw: 0.024, shade: '#d9822b' })
}
export function bag(c, full) { // hangs from (0, 0)
  blob(c, full ? soft([[-0.16, 0.02], [-0.5, 0.42], [-0.42, 0.86], [0.42, 0.86], [0.5, 0.42], [0.16, 0.02]]) : path((p) => { p.moveTo(-0.2, 0); p.quadraticCurveTo(-0.27, 0.3, -0.17, 0.52); p.quadraticCurveTo(-0.05, 0.59, 0, 0.5); p.quadraticCurveTo(0.09, 0.59, 0.18, 0.5); p.quadraticCurveTo(0.25, 0.26, 0.2, 0) }), '#c9a46a', { hi: '#ecd3a0', lw: 0.038 })
  blob(c, oval(0, 0, 0.21, 0.06), '#6b4a2e', { lw: 0.03, dx: 0, dy: 0.02 })
}
/** About 1.9 tall and 2.7 long. nod: head up (-) or down (+), 0.9 grazes; tail: swings; chew: 0-1; mad: angry brows; hide, patch: its colours (patch null: one colour). */
export function cow(c, { step, y = 0, tilt = 0, nod = 0, tail = 0, shut = 0, chew = 0, mad = 0, hide = '#fff6ea', patch = '#8a5232', horns = '#f0e2b8', bell = true } = {}) {
  const legs = [[-0.78, 0.5, 0], [0.5, 0, 0], [-0.98, 0, 1], [0.3, 0.5, 1]], foot = (x, ph) => (step == null ? [x, 0] : [x + Math.cos((step + ph) * 6.283) * 0.24, Math.max(0, Math.sin((step + ph) * 6.283)) * 0.16])
  c.save(); c.translate(0, -y)
  const leg = ([x, ph, near]) => { const [X, up] = foot(x, ph), col = near ? hide : dark(hide, 0.35); blob(c, poly([[x - 0.15, -0.95], [x + 0.17, -0.95], [X + 0.1, -0.12 - up], [X - 0.1, -0.12 - up]]), col, { lw: 0.04, dx: -0.03 }); blob(c, path((p) => p.roundRect(X - 0.12, -0.15 - up, 0.25, 0.15, 0.03)), '#4a3a44', { lw: 0.034 }) }
  legs.filter((l) => !l[2]).forEach(leg); c.save(); c.translate(-0.2, -1.1); c.rotate(tilt); c.translate(0.2, 1.1)
  at(c, -1.2, -1.62, 0.25 + tail, 1, () => { line(c, [[0, 0], [-0.1, 0.35], [-0.06, 0.8]], 0.07); line(c, [[0, 0], [-0.1, 0.35], [-0.06, 0.8]], 0.03, hide); blob(c, soft([[-0.06, 0.74], [-0.17, 1.0], [-0.05, 1.12], [0.06, 0.98]]), patch || dark(hide), { lw: 0.034 }) })
  const body = soft([[-1.22, -1.66], [-0.4, -1.72], [0.5, -1.78], [0.86, -1.5], [0.78, -0.92], [0.2, -0.72], [-0.7, -0.72], [-1.2, -0.92]])
  blob(c, oval(-0.45, -0.68, 0.2, 0.14), '#f7b3b0', { lw: 0.034 }); legs.filter((l) => l[2]).forEach(leg); blob(c, body, hide, { lw: 0.045, dx: -0.1, dy: -0.08 })
  if (patch) { within(c, body, () => { c.fillStyle = patch; for (const q of [soft([[-1.4, -1.9], [-0.75, -1.9], [-0.6, -1.4], [-0.95, -1.1], [-1.4, -1.2]]), soft([[-0.25, -1.95], [0.35, -1.95], [0.3, -1.45], [-0.02, -1.25], [-0.3, -1.5]]), oval(-0.35, -0.85, 0.24, 0.17)]) c.fill(q) }); c.save(); c.strokeStyle = INK; c.lineWidth = 0.045; c.lineJoin = 'round'; c.stroke(body); c.restore() }
  c.save(); c.translate(0.72, -1.45); c.rotate(nod) // the neck turns here, the head with it
  blob(c, soft([[-0.22, -0.3], [0.22, -0.42], [0.42, -0.1], [0.22, 0.2], [-0.1, 0.42]]), hide, { lw: 0.04, dx: -0.05 })
  if (bell) { line(c, [[0.02, 0.36], [0.24, 0.16]], 0.07, '#a8412f'); at(c, 0.16, 0.34, -nod, 1, () => { blob(c, path((p) => { p.moveTo(-0.06, -0.08); p.lineTo(0.06, -0.08); p.lineTo(0.11, 0.12); p.lineTo(-0.11, 0.12); p.closePath() }), GOLD, { lw: 0.028, shade: '#d9822b' }) }) }
  c.translate(0.36, -0.2); c.rotate(-nod * 0.35)
  for (const [x, k] of [[-0.12, -1], [0.2, 1]]) { blob(c, path((p) => { p.moveTo(x - 0.06, -0.26); p.quadraticCurveTo(x + 0.1 * k, -0.44, x + 0.2 * k, -0.56); p.quadraticCurveTo(x + 0.2 * k, -0.34, x + 0.07, -0.22) }), horns, { lw: 0.034 }); at(c, x + (k < 0 ? -0.12 : 0.13), -0.18, k * 0.35, 1, () => blob(c, oval(0.1 * k, 0, 0.15, 0.075), k < 0 ? patch || hide : hide, { lw: 0.034 })) }
  blob(c, soft([[-0.24, -0.26], [0.24, -0.28], [0.34, 0.02], [0.3, 0.26], [-0.02, 0.28], [-0.22, 0.06]]), hide, { lw: 0.042, dx: -0.05 })
  if (patch) blob(c, soft([[-0.2, -0.22], [0.02, -0.25], [0.02, -0.02], [-0.14, 0.04]]), patch, { lw: 0.0001, edge: false })
  c.fillStyle = INK; for (const x of [-0.05, 0.19]) { if (shut) line(c, [[x - 0.05, -0.06], [x + 0.05, -0.06]], 0.03); else { c.fillStyle = '#fff'; c.fill(oval(x, -0.07, 0.066, 0.075)); c.fillStyle = INK; c.fill(oval(x + 0.02, -0.06, 0.036, 0.046)) } if (mad) line(c, [[x - 0.08, x < 0 ? -0.2 : -0.13], [x + 0.08, x < 0 ? -0.13 : -0.2]], 0.036); else line(c, [[x - 0.06, -0.15], [x + 0.06, -0.15]], 0.026) }
  const j = 0.05 * Math.sin(chew * 6.283); blob(c, oval(0.17 + j, 0.26, 0.2, 0.1), dark('#f2b7ae', 0.12), { lw: 0.034 }); blob(c, oval(0.17, 0.18, 0.24, 0.14), '#f7c3ba', { lw: 0.036, dx: -0.03 }); c.fillStyle = INK; for (const x of [0.09, 0.26]) c.fill(oval(x, 0.16, 0.024, 0.034))
  c.restore(); c.restore(); c.restore()
}
/** A gull in the air. flap: -1 (wings down) to 1 (up). */
export function gull(c, { flap = 0.4, tilt = 0 } = {}) {
  c.save(); c.rotate(tilt); for (const k of [-1, 1]) blob(c, path((p) => { p.moveTo(0.02 * k, -0.02); p.quadraticCurveTo(0.3 * k, -0.12 - 0.3 * flap, 0.72 * k, -0.4 * flap); p.quadraticCurveTo(0.36 * k, 0.04 - 0.16 * flap, 0.06 * k, 0.08) }), '#fffefb', { lw: 0.036, shade: '#b9c4dc' })
  blob(c, oval(0.03, 0.02, 0.22, 0.1), '#fffefb', { lw: 0.036, shade: '#cfc6e4' }); blob(c, oval(0.24, -0.05, 0.1, 0.09), '#fffefb', { lw: 0.034 }); blob(c, poly([[0.32, -0.07], [0.46, -0.02], [0.32, 0.0]]), '#f2a33a', { lw: 0.022 }); c.fillStyle = INK; c.fill(oval(0.26, -0.07, 0.018, 0.02)); c.restore()
}
/** Held by the grip, the blade upwards. */
export function sword(c, L = 1.25) { blob(c, poly([[-0.055, -0.1], [0.055, -0.1], [0.05, -L + 0.14], [0, -L], [-0.05, -L + 0.14]]), '#dfe6ee', { lw: 0.032, shade: '#8f9bb5' }); line(c, [[0, 0.02], [0, 0.14]], 0.08); line(c, [[0, 0.02], [0, 0.12]], 0.04, '#a5602e'); blob(c, path((p) => p.roundRect(-0.19, -0.13, 0.38, 0.075, 0.03)), GOLD, { lw: 0.028, shade: '#d9822b' }); blob(c, oval(0, 0.17, 0.05, 0.05), GOLD, { lw: 0.026 }) }
/** Held by the handle on its left; full of something that foams. */
export function mug(c, { foam = true, col = '#a5602e' } = {}) { c.save(); c.strokeStyle = INK; c.lineWidth = 0.1; c.beginPath(); c.arc(0.06, 0, 0.12, 1.4, 4.9); c.stroke(); c.strokeStyle = col; c.lineWidth = 0.045; c.beginPath(); c.arc(0.06, 0, 0.12, 1.4, 4.9); c.stroke(); c.restore(); blob(c, path((p) => p.roundRect(0.06, -0.22, 0.36, 0.44, 0.04)), col, { lw: 0.036, hi: light(col, 0.4) }); for (const y of [-0.12, 0.12]) blob(c, path((p) => p.rect(0.05, y - 0.03, 0.38, 0.06)), '#5a5262', { lw: 0.02 }); if (foam) blob(c, soft([[0.04, -0.2], [0.08, -0.34], [0.2, -0.32], [0.28, -0.38], [0.44, -0.28], [0.42, -0.18]]), '#fffaf0', { lw: 0.032, shade: '#d9cfe4' }) }
/** A letter, a bill, a contract. seal: a red one at the foot. Origin: the lower edge, where a hand holds it. */
export function letter(c, { w = 0.62, h = 0.8, lines = 5, seal = true, col = '#fff4d8' } = {}) { blob(c, path((p) => { p.moveTo(-w / 2, -h); p.lineTo(w / 2, -h); p.quadraticCurveTo(w / 2 - 0.02, -h / 2, w / 2, 0.06); p.lineTo(-w / 2, 0.06); p.quadraticCurveTo(-w / 2 + 0.02, -h / 2, -w / 2, -h) }), col, { lw: 0.034, shade: dark(col, 0.2) }); for (let i = 0; i < lines; i++) line(c, [[-w * 0.36, -h * 0.84 + (i * h * 0.66) / lines], [w * (i === lines - 1 ? 0.05 : 0.36), -h * 0.84 + (i * h * 0.66) / lines]], 0.022, '#6b5058'); if (seal) blob(c, oval(w * 0.24, -h * 0.12, 0.075, 0.07), '#c9283a', { lw: 0.022 }) }
/** Held by its lower end; glow: the colour of the screen. */
export function phone(c, { col = '#2f3550', glow = '#8fd6ff' } = {}) { blob(c, path((p) => p.roundRect(-0.13, -0.42, 0.26, 0.5, 0.045)), col, { lw: 0.032 }); c.fillStyle = glow; c.fill(path((p) => p.roundRect(-0.095, -0.37, 0.19, 0.38, 0.02))) }
/** Hangs from the hand at (0, 0). Put a Fire at the same place for its light. */
export function lantern(c, { col = '#5a5262', glow = '#ffd257' } = {}) { line(c, [[0, 0], [0, 0.14]], 0.045); blob(c, poly([[-0.14, 0.26], [0, 0.1], [0.14, 0.26]]), col, { lw: 0.032 }); blob(c, path((p) => p.rect(-0.13, 0.26, 0.26, 0.32)), glow, { lw: 0.036, shade: '#ff9a2e' }); line(c, [[0, 0.27], [0, 0.57]], 0.026); blob(c, path((p) => p.roundRect(-0.17, 0.57, 0.34, 0.08, 0.02)), col, { lw: 0.03 }) }
/** Any tool on a stick, held by the lower end. head: hammer, axe, pick, broom, fork. */
export function tool(c, head = 'hammer', L = 1.1) {
  line(c, [[0, 0.15], [0, -L]], 0.1); line(c, [[0, 0.14], [0, -L]], 0.05, '#a5672f'); const iron = { lw: 0.034, shade: '#7f8aa0' }
  ;({ hammer: () => blob(c, path((p) => p.roundRect(-0.24, -L - 0.12, 0.48, 0.25, 0.04)), '#a9b3c4', iron), axe: () => blob(c, path((p) => { p.moveTo(-0.06, -L - 0.06); p.lineTo(0.08, -L - 0.08); p.quadraticCurveTo(0.26, -L - 0.2, 0.38, -L - 0.26); p.quadraticCurveTo(0.48, -L + 0.04, 0.36, -L + 0.3); p.quadraticCurveTo(0.24, -L + 0.18, 0.08, -L + 0.14); p.lineTo(-0.06, -L + 0.12); p.closePath() }), '#c3ccd8', iron),
    pick: () => blob(c, path((p) => { p.moveTo(-0.5, -L + 0.14); p.quadraticCurveTo(0, -L - 0.26, 0.5, -L + 0.14); p.quadraticCurveTo(0, -L - 0.06, -0.5, -L + 0.14) }), '#a9b3c4', iron), broom: () => { blob(c, soft([[-0.08, -L + 0.1], [-0.24, -L - 0.42], [0.24, -L - 0.42], [0.08, -L + 0.1]]), '#e2bb5b', { lw: 0.036 }); line(c, [[-0.12, -L - 0.06], [0.12, -L - 0.06]], 0.05, '#a8412f') },
    fork: () => { for (const x of [-0.17, 0, 0.17]) line(c, [[0, -L + 0.06], [x, -L - 0.08], [x, -L - 0.45]], 0.055); line(c, [[0, -L + 0.06], [0, -L - 0.42]], 0.02, '#a9b3c4') } })[head]()
}
/** A sack tied at the neck; stands on (0, 0). */
export function sack(c, { col = '#c9a46a', s = 1 } = {}) { c.save(); c.scale(s, s); blob(c, path((p) => { p.moveTo(-0.12, -0.92); p.bezierCurveTo(-0.62, -0.8, -0.72, -0.2, -0.5, 0); p.quadraticCurveTo(0, 0.06, 0.5, 0); p.bezierCurveTo(0.72, -0.2, 0.62, -0.8, 0.12, -0.92) }), col, { lw: 0.042, hi: light(col, 0.5) }); blob(c, soft([[-0.12, -0.9], [-0.24, -1.12], [0, -1.06], [0.24, -1.12], [0.12, -0.9]]), col, { lw: 0.036 }); line(c, [[-0.13, -0.91], [0.13, -0.91]], 0.07, '#6b4a2e'); c.restore() }
/** How the wardrobe sheet shows them. */
const show = { spear: { s: 52, y: 205 }, scroll: { args: [[['A PROMISE', 21], ['in writing', 16]]], s: 120, y: 160 }, goose: { s: 190, y: 270 }, pig: { s: 150, y: 260 }, coin: { args: [0, 0, 0.4], s: 200, y: 160 }, chicken: { s: 220, y: 240 }, mud: { s: 70, y: 180 }, chest: { s: 200, y: 160 }, bag: { args: [true], s: 180, y: 70 }, cow: { s: 78, x: 0, y: 270 }, gull: { s: 150, y: 170 }, sword: { s: 150, y: 240 }, mug: { s: 260, x: -50, y: 170 }, letter: { s: 220, y: 250 }, phone: { s: 300, y: 220 }, lantern: { s: 260, y: 70 }, tool: { s: 140, y: 260 }, sack: { s: 170, y: 270 } }
for (const [f, o] of Object.entries({ spear, scroll, goose, pig, coin, chicken, mud, chest, bag, cow, gull, sword, mug, letter, phone, lantern, tool, sack })) f in show && (o.demo = show[f])
