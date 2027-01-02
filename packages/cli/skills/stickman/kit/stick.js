// The stickman: white ball head, one costume shape for a body, single black lines for arms and legs.
// Units are head widths. Feet stand at (0, 0), y grows downwards.
import { INK, at, blob, dark, light, line, mix, oval, path, poly, within } from './ink.js'
const SKIN = '#fffefb', LILAC = '#cfc6e4', EDGE = 0.05

// eye: kind, look x, look y; brow: inner, outer (minus is up); mouth; extras
export const FACES = {
  bored: { eye: ['half', 0, 0], brow: [0, 0], mouth: 'flat' },
  calm: { eye: ['half', 0.2, 0], brow: [-0.02, 0.01], mouth: 'tiny' },
  side: { eye: ['half', 1, 0], brow: [0.02, -0.04], mouth: 'smirk' },
  smirk: { eye: ['half', 0.4, 0], brow: [0.03, -0.05], mouth: 'smirk' },
  smug: { eye: ['shut'], brow: [-0.07, -0.02], mouth: 'smirk' },
  wide: { eye: ['open', 0, 0], brow: [-0.05, -0.02], mouth: 'tiny' },
  shock: { eye: ['ring', 0, 0], brow: [-0.12, -0.1], mouth: 'o' },
  panic: { eye: ['ring', 0, 0], brow: [-0.13, 0], mouth: 'wavy', sweat: 1 },
  strain: { eye: ['squeeze'], brow: [0.05, -0.05], mouth: 'grit', sweat: 2 },
  puff: { eye: ['half', 0, 0], brow: [-0.05, 0.03], mouth: 'puff', sweat: 1 },
  tender: { eye: ['open', -0.5, 0.3], brow: [-0.07, 0], mouth: 'smile' },
  whisper: { eye: ['half', 1, 0], brow: [0.01, -0.05], mouth: 'small' },
  laugh: { eye: ['happy'], brow: [-0.05, -0.02], mouth: 'laugh' },
  cry: { eye: ['happy'], brow: [-0.09, 0], mouth: 'laugh', tears: 2 },
  sneer: { eye: ['half', 0.6, 0], brow: [0.05, -0.07], mouth: 'grin' },
  howl: { eye: ['squeeze'], brow: [-0.04, -0.06], mouth: 'laugh', tears: 1 },
  angry: { eye: ['half', 0, 0], brow: [0.09, -0.06], mouth: 'frown' },
  shout: { eye: ['open', 0, 0], brow: [0.1, -0.07], mouth: 'shout' },
  rage: { eye: ['ring', 0, 0], brow: [0.12, -0.07], mouth: 'shout', red: 1, steam: 1 },
  proud: { eye: ['shut'], brow: [-0.05, 0], mouth: 'smile' },
  stern: { eye: ['half', 0, 0], brow: [0.06, -0.03], mouth: 'frown' },
  sheepish: { eye: ['open', 0.6, -0.4], brow: [-0.1, 0.01], mouth: 'grin', sweat: 1 },
  sad: { eye: ['half', 0, 0], brow: [-0.09, 0.03], mouth: 'frown' },
  down: { eye: ['down', 0], brow: [-0.05, -0.02], mouth: 'small' }, // looks straight down; goes with `down` of a head
}

function eyes(c, ch, f) {
  const [kind, lx = 0, ly = 0] = f.eye, cx = f.turn * 0.17, y = (ch.eyeY ?? -0.015) + 0.12 * f.down
  for (const s of [-1, 1]) {
    const x = cx + s * 0.142, sq = s * f.turn > 0 ? 1 - Math.abs(f.turn) * 0.12 : 1, hw = 0.092 * sq
    if (kind === 'half') {
      within(c, path((p) => p.rect(x - 0.12, y, 0.24, 0.2)), () => { c.fillStyle = INK; c.fill(oval(x + lx * 0.035, y + 0.022, 0.05 * sq, 0.056)) })
      line(c, [[x - hw, y], [x + hw, y]], 0.036)
    } else if (kind === 'open') {
      const px = x + lx * 0.035, py = y + 0.015 + ly * 0.03; c.fillStyle = INK; c.fill(oval(px, py, 0.052 * sq, 0.064)); c.fillStyle = '#fff'; c.fill(oval(px - 0.015, py - 0.024, 0.015, 0.017)); line(c, [[x - hw * 0.9, y - 0.05], [x, y - 0.083], [x + hw * 0.9, y - 0.05]], 0.032)
    } else if (kind === 'ring') {
      const r = 0.118; c.save(); c.fillStyle = '#fff'; c.fill(oval(x, y, r * sq, r)); c.strokeStyle = INK; c.lineWidth = 0.036; c.stroke(oval(x, y, r * sq, r)); c.restore(); c.fillStyle = INK; c.fill(oval(x + lx * 0.05, y + ly * 0.05, 0.028, 0.03))
    } else if (kind === 'down') { // round and white, the pupils at the very bottom
      const e = oval(cx + s * 0.15, y, 0.1 * sq, 0.115); c.fillStyle = '#fff'; c.fill(e); within(c, e, () => { c.fillStyle = INK; c.fill(oval(cx + s * 0.15 + lx * 0.04, y + 0.07 * Math.min(1, 3 * f.down), 0.052 * sq, 0.055)) }); c.save(); c.strokeStyle = INK; c.lineWidth = 0.034; c.stroke(e); c.restore()
    } else if (kind === 'shut') line(c, [[x - hw, y + 0.005], [x, y + 0.045], [x + hw, y + 0.005]], 0.036)
    else if (kind === 'happy') line(c, [[x - hw, y + 0.035], [x, y - 0.085], [x + hw, y + 0.035]], 0.038)
    else if (kind === 'squeeze') line(c, [[x + s * hw * 0.9, y - 0.055], [x - s * hw * 0.8, y + 0.0], [x + s * hw * 0.9, y + 0.055]].flatMap((p, i) => i === 1 ? [p, p] : [p]), 0.036)
    if (ch.lashes && kind !== 'ring' && kind !== 'squeeze') for (const k of kind === 'shut' ? [0.045, 0.02] : [0, -0.035]) line(c, [[x + s * hw * 0.95, y + (kind === 'open' ? -0.05 : 0) + k * 0.4], [x + s * (hw + 0.05), y - 0.012 + (kind === 'open' ? -0.05 : 0) + k]], 0.024)
    const [bi, bo] = f.brow, up = kind === 'ring' ? 0.215 : 0.15, col = ch.browCol || INK, w = ch.brow || 0.044, p = [[x - s * 0.075, y - up + bi], [x + s * 0.01, y - up + (bi + bo) / 2 - 0.022], [x + s * 0.09, y - up + bo]]
    if (col !== INK) line(c, p, w + 0.04); line(c, p, w, col)
  }
}

function mouth(c, ch, f) {
  const n = f.mouth; c.save(); c.translate(f.turn * 0.19, (ch.mouthY ?? 0.215) + 0.08 * f.down); c.scale(ch.mouthS || 1, ch.mouthS || 1)
  const cave = (p, extra) => { c.save(); c.strokeStyle = INK; c.lineWidth = 0.05; c.lineJoin = 'round'; c.stroke(p); c.restore(); c.fillStyle = '#4d1020'; c.fill(p); within(c, p, () => extra?.()) }
  const teeth = (x0, x1, y0, y1, k, mid) => { c.fillStyle = '#fff'; c.fillRect(x0, y0, x1 - x0, y1 - y0); for (let i = 1; i < k; i++) line(c, [[x0 + ((x1 - x0) * i) / k, y0], [x0 + ((x1 - x0) * i) / k, y1]], 0.016); if (mid != null) line(c, [[x0, mid], [x1, mid]], 0.016); if (ch.gap) { c.fillStyle = '#4d1020'; c.fillRect(0.0, y0, 0.05, mid != null ? mid - y0 : y1 - y0) } }
  if (n === 'flat') line(c, [[-0.06, 0], [0.06, 0]], 0.036)
  if (n === 'tiny') line(c, [[-0.05, 0.0], [0.0, 0.022], [0.05, 0.0]], 0.034)
  if (n === 'smirk') { line(c, [[-0.07, 0.015], [0.03, 0.045], [0.11, -0.035]], 0.036); line(c, [[0.085, -0.055], [0.122, -0.043], [0.13, -0.01]], 0.026) }
  if (n === 'smile') line(c, [[-0.1, -0.02], [0, 0.075], [0.1, -0.02]], 0.036)
  if (n === 'frown') line(c, [[-0.08, 0.03], [0, -0.035], [0.08, 0.03]], 0.036)
  if (n === 'wavy') { c.beginPath(); c.moveTo(-0.12, 0); for (let i = 0; i < 4; i++) c.quadraticCurveTo(-0.09 + 0.06 * i, i % 2 ? 0.05 : -0.05, -0.06 + 0.06 * i, 0); c.strokeStyle = INK; c.lineWidth = 0.034; c.lineCap = 'round'; c.stroke() }
  if (n === 'o') cave(oval(0, 0.045, 0.05, 0.068))
  if (n === 'small') cave(oval(0.01, 0.01, 0.042, 0.032))
  if (n === 'puff') { cave(oval(0.02, 0.02, 0.034, 0.028)); line(c, [[0.1, 0.0], [0.17, -0.015]], 0.024); line(c, [[0.1, 0.045], [0.16, 0.06]], 0.024) }
  if (n === 'grit') cave(path((p) => p.roundRect(-0.13, -0.045, 0.26, 0.115, 0.045)), () => teeth(-0.14, 0.14, -0.06, 0.08, 6, 0.012))
  if (n === 'grin') cave(path((p) => { p.moveTo(-0.155, -0.045); p.quadraticCurveTo(0, 0.01, 0.155, -0.045); p.quadraticCurveTo(0.12, 0.105, 0, 0.105); p.quadraticCurveTo(-0.12, 0.105, -0.155, -0.045) }), () => teeth(-0.17, 0.17, -0.06, 0.12, 7, 0.035))
  if (n === 'laugh') cave(path((p) => { p.moveTo(-0.16, -0.05); p.quadraticCurveTo(0, -0.015, 0.16, -0.05); p.bezierCurveTo(0.17, 0.1, 0.09, 0.165, 0, 0.165); p.bezierCurveTo(-0.09, 0.165, -0.17, 0.1, -0.16, -0.05) }), () => { teeth(-0.18, 0.18, -0.07, 0.015, 1); c.fillStyle = '#e0626a'; c.fill(oval(0.02, 0.155, 0.09, 0.055)) })
  if (n === 'shout') cave(path((p) => { p.moveTo(-0.13, -0.05); p.quadraticCurveTo(0, -0.1, 0.13, -0.05); p.bezierCurveTo(0.17, 0.07, 0.13, 0.16, 0, 0.16); p.bezierCurveTo(-0.13, 0.16, -0.17, 0.07, -0.13, -0.05) }), () => { teeth(-0.18, 0.18, -0.12, -0.03, 1); c.fillStyle = '#e0626a'; c.fill(oval(0, 0.15, 0.09, 0.05)) })
  c.restore()
}
const drop = (c, x, y, r, s) => at(c, x, y, r, s, () => blob(c, path((q) => { q.moveTo(0, -0.13); q.bezierCurveTo(0.03, -0.04, 0.07, -0.01, 0.06, 0.045); q.bezierCurveTo(0.04, 0.1, -0.04, 0.1, -0.06, 0.045); q.bezierCurveTo(-0.07, -0.01, -0.03, -0.04, 0, -0.13) }), '#9be0f7', { shade: '#4fa9de', lw: 0.02, dx: -0.02, dy: -0.01 }))

const ball = (ch) => oval(0, 0, 0.5, (ch.headH || 0.94) / 2)
/** down: 0 to 1, how far the head is tipped forward. What is on the face sinks on the ball, and more of the top of the hat is seen. */
export function drawHead(c, ch, face = 'calm', { turn = 0.35, down = 0, ...more } = {}) {
  const f = { ...(typeof face === 'string' ? FACES[face] : face), turn, down, ...more }, H = (ch.headH || 0.94) / 2, p = ball(ch)
  const low = (k, draw, o = f) => { if (!draw) return; c.save(); c.translate(0, k * down); draw.call(ch, c, o); c.restore() }
  ch.hairBack?.(c, f)
  c.save(); c.strokeStyle = INK; c.lineWidth = EDGE * 2; c.stroke(p)
  const g = c.createRadialGradient(-0.1, -0.13, 0.28, -0.03, -0.04, 0.58), skin = f.red ? '#f0605a' : SKIN; g.addColorStop(0, skin); g.addColorStop(0.55, skin); g.addColorStop(1, f.red ? '#b52f45' : LILAC); c.fillStyle = g; c.fill(p); c.restore()
  within(c, p, () => { const m = turn < 0 ? -1 : 1; c.scale(m, 1); low(0.12, ch.hairIn, { ...f, turn: turn * m }) }) // the hair is thick on the side he turns away from
  if (!f.back) { low(0.09, ch.beard); eyes(c, ch, f); mouth(c, ch, f); low(0.1, ch.stache) } else within(c, p, () => { const col = ch.browCol || INK; c.fillStyle = dark(col, 0.78); c.fillRect(-1, -1, 2, 2); c.fillStyle = col; c.fill(oval(-0.1, -0.08, 0.52, 0.56)); for (const x of [-0.34, -0.17, 0, 0.17, 0.34]) line(c, [[x * 0.8, -0.2], [x * 1.12, 0.14], [x, 0.4 - 0.2 * Math.abs(x)]], 0.024, dark(col, 0.55)) }) // back: seen from behind, only hair
  c.save(); if (ch.looseHat && f.hatY) c.translate(0, -f.hatY); if (down) { c.translate(0, -0.72); c.scale(1, 1 + 0.17 * down); c.translate(0, 0.72) } ch.hat?.(c, f); c.restore()
  if (f.sweat) { drop(c, 0.44, -0.24, 0.35, 1); if (f.sweat > 1) { drop(c, -0.6, -0.12, -0.5, 0.8); drop(c, 0.64, -0.02, 0.7, 0.7) } }
  if (f.tears) for (const s of [-1, 1]) { drop(c, s * 0.52, 0.02, s * 1.1, 0.85); if (f.tears > 1) drop(c, s * 0.68, -0.16, s * 0.8, 0.65) }
  if (f.stars != null) for (let i = 0; i < 4; i++) { const a = f.stars + i * 1.57; at(c, Math.cos(a) * 0.62, -0.62 + Math.sin(a) * 0.14, a, 0.1, () => blob(c, poly([[0, -1], [0.28, -0.32], [1, -0.3], [0.45, 0.16], [0.62, 0.9], [0, 0.45], [-0.62, 0.9], [-0.45, 0.16], [-1, -0.3], [-0.28, -0.32]]), '#ffd23c', { lw: 0.22, shade: '#f09a1e' })) }
  if (f.steam) for (const s of [-1, 1]) for (const [x, y, r] of [[0.62, -0.08, 0.06], [0.77, -0.17, 0.09], [0.96, -0.31, 0.12]]) blob(c, oval(s * x, y * 2 * H, r, r * 0.88), '#ffffff', { shade: '#cfd3e6', lw: 0.024 })
}

/** Feet: a small black foot unless the costume brings shoes. */
export const foot = (c) => blob(c, path((p) => { p.moveTo(-0.045, -0.07); p.quadraticCurveTo(0.05, -0.1, 0.17, -0.05); p.quadraticCurveTo(0.2, 0, 0.16, 0); p.lineTo(-0.045, 0); p.closePath() }), '#2c2127', { lw: 0.018 })
export const boot = (col, { len = 0.3, high = 0.2, sole, cuff, w = 0.09 } = {}) => (c) => {
  blob(c, path((p) => { p.moveTo(-w, -high); p.lineTo(w, -high); p.quadraticCurveTo(w, -high * 0.5, w + 0.06, -high * 0.52); p.quadraticCurveTo(len, -high * 0.52, len, -0.01); p.lineTo(-w - 0.01, -0.01); p.closePath() }), col, { lw: 0.034, hi: light(col, 0.45) })
  if (sole) { c.fillStyle = sole; c.fillRect(-w - 0.005, -0.05, len + w, 0.045); line(c, [[-w, -0.055], [len, -0.055]], 0.02) }
  if (cuff) blob(c, path((p) => p.roundRect(-w - 0.035, -high - 0.045, w * 2 + 0.07, 0.085, 0.03)), cuff, { lw: 0.028 })
}
export const limb = (c, pts, w = 0.075) => { line(c, pts, w); c.save(); c.translate(-w * 0.18, -w * 0.1); line(c, pts, w * 0.2, '#5a4d58'); c.restore() }
export function hand(c, x, y, a, kind = 'ball') {
  at(c, x, y, a, 1, () => {
    const col = '#1d1418'; c.fillStyle = col
    if (kind === 'point') line(c, [[0, 0], [0.21, -0.015]], 0.05)
    if (kind === 'open') for (const r of [-0.8, -0.27, 0.27, 0.8]) line(c, [[0, 0], [0.155 * Math.cos(r), 0.155 * Math.sin(r)]], 0.042)
    c.fill(oval(0.01, 0, 0.078, 0.074)); c.fillStyle = '#5a4d58'; c.fill(oval(-0.012, -0.03, 0.026, 0.016))
  })
}

/** Everyone is this tall without a hat, in head widths: measured on the reference Shorts. Only the width changes. */
export const TALL = 3.05
/** Set body and legs so the person is TALL. robe: how much of what is below the head the costume covers. */
export function fit(ch, robe) {
  const below = TALL - (ch.headH || 0.94) + (ch.sink ?? 0.12), B = ch.body, h = below * robe, k = h / B.h
  Object.assign(B, { sy: k, shoulderY: B.shoulderY * k, h }); ch.legs = below - h; return ch
}
/** A leg: thigh and shin of equal length with a soft knee between them, as in the references. side: which way the knee points, 1 right, -1 left. */
export const kneeOf = (S, T, L, side) => { const dx = T[0] - S[0], dy = T[1] - S[1], d = Math.hypot(dx, dy) || 0.01, b = Math.sqrt(Math.max(0, L * L - d * d)) / 2; return [(S[0] + T[0]) / 2 + (dy / d) * b * side, (S[1] + T[1]) / 2 - (dx / d) * b * side] }
export function leg(c, S, K, T, w = 0.075) {
  // The knee's rounding may use at most 60% of thigh and shin: a tightly folded knee would otherwise send the arc past the foot.
  const u = [S[0] - K[0], S[1] - K[1]], v = [T[0] - K[0], T[1] - K[1]], a = Math.hypot(...u), b = Math.hypot(...v), half = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (a * b || 1)))) / 2
  const p = path((q) => { q.moveTo(...S); q.arcTo(...K, ...T, Math.min(0.13, Math.min(a, b) * 0.6 * Math.tan(half))); q.lineTo(...T) })
  c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = w; c.stroke(p); c.translate(-w * 0.18, -w * 0.1); c.strokeStyle = '#5a4d58'; c.lineWidth = w * 0.2; c.stroke(p); c.restore()
}
/** Bends an arm of a given length like a hose; a longer reach simply stretches it. */
const hose = (S, T, L, side) => { const dx = T[0] - S[0], dy = T[1] - S[1], d = Math.hypot(dx, dy) || 0.01, b = Math.sqrt(Math.max(0, (L - d) * d * 0.375)) + 0.02; return [(S[0] + T[0]) / 2 + (dy / d) * b * 2 * side, (S[1] + T[1]) / 2 - (dx / d) * b * 2 * side] }

/**
 * pose: y (lifted off the ground), sq (stretch + / squash -), lean, crouch, head {dx, dy, rot, turn}, face, held(c, z),
 * arms {L, R}: {to: [x, y] from the middle of the shoulder line, bend, hand, a, z}, legs {L, R}: {to, knee, a, flip}
 */
export function person(c, ch, pose = {}) {
  const { lean = 0, crouch = 0, face = 'calm', head = {}, held, sq = 0 } = pose, B = ch.body, hip = -ch.legs + crouch, sy = -B.h + (B.shoulderY ?? 0.24)
  const inBody = (f) => { c.save(); c.translate(pose.hipX || 0, hip); c.rotate(lean); c.scale(1 - sq * 0.6, 1 + sq); f(); c.restore() }
  const arm = (side) => {
    const k = side === 'L' ? -1 : 1, a = { to: [k * (B.shoulder + 0.13), 0.7], hand: 'ball', ...(pose.arms?.[side] || {}) }
    const S = [k * B.shoulder, sy], T = [a.to[0], sy + a.to[1]], dx = T[0] - S[0], dy = T[1] - S[1], n = Math.hypot(dx, dy) || 1, C = a.bend == null ? hose(S, T, 0.78, k * (a.elbow ?? 1)) : [(S[0] + T[0]) / 2 + (dy / n) * a.bend * 2, (S[1] + T[1]) / 2 - (dx / n) * a.bend * 2]
    limb(c, [S, C, T]); hand(c, T[0], T[1], a.a ?? Math.atan2(T[1] - C[1], T[0] - C[0]), a.hand)
    if (ch.sleeve) ch.sleeve(c, S, C, T, k)
  }
  const armsAt = (z) => { for (const s of ['L', 'R']) if ((pose.arms?.[s]?.z ?? 1) === z && !pose.arms?.[s]?.off) arm(s) }
  c.save(); pose.before?.(c); c.save(); if (pose.y) c.translate(0, -pose.y); if (pose.spin) { c.translate(0, -(pose.pivot ?? 1)); c.rotate(pose.spin); c.translate(0, pose.pivot ?? 1) }
  inBody(() => { ch.back?.(c, pose); armsAt(-1); held?.(c, -1) })
  if (!pose.noLegs) for (const side of ['L', 'R']) {
    const k = side === 'L' ? -1 : 1, g = { to: [k * ((ch.hips ?? 0.16) + 0.03), 0], a: 0, ...(pose.legs?.[side] || {}) }, hx = k * (ch.hips ?? 0.16) * (pose.hipW ?? 1) + (pose.hipX || 0)
    const ankle = (ch.shoe && ch.ankle) || 0.05, T = [g.to[0] + Math.sin(g.a) * ankle, g.to[1] - Math.cos(g.a) * ankle]
    const S = [hx, hip - 0.1]; leg(c, S, kneeOf(S, T, ch.legs + 0.101 - ankle, g.knee ?? k), T); at(c, g.to[0], g.to[1], g.a, 1, () => { c.scale(g.flip ?? k, 1); (ch.shoe || foot)(c, k) })
  }
  inBody(() => {
    const p = new Path2D(); p.addPath(B.path(pose), new DOMMatrix().scale(1, B.sy || 1)); const hy = -B.h - (ch.headH || 0.94) / 2 + (ch.sink ?? 0.12) + (head.dy || 0), hx = head.dx || 0
    c.save(); c.lineJoin = 'round'; c.strokeStyle = INK; c.lineWidth = EDGE * 2; c.stroke(p); c.restore()
    within(c, p, () => {
      c.save(); c.scale(1, B.sy || 1); B.paint(c, pose); c.restore()
      const g = c.createLinearGradient(-B.w * 0.5, 0, B.w * 0.55, 0); g.addColorStop(0, '#fff3d622'); g.addColorStop(0.35, '#fff0'); g.addColorStop(1, '#3a184077'); c.fillStyle = g; c.fillRect(-2, -4, 4, 5)
      c.fillStyle = '#2a103455'; c.fill(oval(hx + 0.05, hy + 0.09, 0.5, (ch.headH || 0.94) / 2))
      c.save(); c.translate(0.062, 0.05); c.strokeStyle = '#ffffffb0'; c.lineWidth = 0.02; within(c, path((q) => q.rect(-3, -4, 3, 6)), () => c.stroke(p)); c.restore()
    })
    held?.(c, 0); armsAt(0)
    if (!head.off) at(c, hx, hy, (head.rot || 0) - lean * (head.level ?? 0.5), 1, () => drawHead(c, ch, face, { turn: 0.35, ...head }))
    held?.(c, 1); armsAt(1); held?.(c, 2)
  })
  c.restore(); pose.after?.(c); c.restore()
}
export { INK, at, blob, dark, light, line, mix, oval, path, poly, within }
