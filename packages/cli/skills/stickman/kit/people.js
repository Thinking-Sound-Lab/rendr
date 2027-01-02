// People: one white ball head, one costume shape for a body, black lines for arms and legs. A costume is a function, so a whole crowd is a few calls.
// Colours are options; `hat` picks what is on the head. Everybody is TALL (3.05 head widths) without a hat: only the width changes.
// Your own hero: copy the builder that is closest, change shape, hat and colours, and keep it in the film's own folder.
import { INK, at, blob, boot, dark, drawHead, fit, hand, leg, light, limb, line, oval, path, person, poly, within } from './stick.js'
import { soft } from './ink.js'
const GOLD = '#f7c23c'
const strands = (c, pts, col = '#6b5058') => { for (const p of pts) line(c, p, 0.018, col) }
const ermine = (c, pts) => { for (const [x, y, a = 0] of pts) at(c, x, y, a, 1, () => { c.fillStyle = INK; c.fill(path((p) => { p.moveTo(0, -0.055); p.quadraticCurveTo(0.033, 0.02, 0.022, 0.05); p.lineTo(0, 0.03); p.lineTo(-0.022, 0.05); p.quadraticCurveTo(-0.033, 0.02, 0, -0.055) })) }) }

/** Somebody is seen from behind: no tie, badge, buckle or apron, but seams. */
const behind = (pose) => !!pose?.head?.back
/** The seams of a back: over the shoulders at y, and down the middle from there to y1. */
const seams = (c, col, w, y, y1) => { const ink = dark(col, 0.42); line(c, [[-w, y - 0.05], [-w * 0.4, y - 0.01], [0, y], [w * 0.4, y - 0.01], [w, y - 0.05]], 0.022, ink); line(c, [[0, y], [0, y1]], 0.018, ink) }

// ---------------------------------------------------------------- hats and hair that anybody can wear: HATS.name(c, f, colours)
const cap = (p, t) => { p.moveTo(-0.54, -0.1); p.bezierCurveTo(-0.6, -0.5, -0.32, -0.62, 0, -0.62); p.bezierCurveTo(0.32, -0.62, 0.6, -0.5, 0.54, -0.1); p.quadraticCurveTo(0.36 + t, -0.27, t, -0.27); p.quadraticCurveTo(-0.36 + t, -0.27, -0.54, -0.1) }
export const HATS = {
  none() {},
  /** Short hair, parted. */
  short(c, f, { HAIR }) { const t = f.turn * 0.1; blob(c, path((p) => { p.moveTo(-0.55, 0.0); p.bezierCurveTo(-0.62, -0.42, -0.36, -0.62, 0.02, -0.6); p.bezierCurveTo(0.4, -0.62, 0.62, -0.36, 0.54, -0.04); p.quadraticCurveTo(0.46 + t, -0.2, 0.32 + t, -0.22); p.quadraticCurveTo(0.02 + t, -0.2, -0.16 + t, -0.34); p.quadraticCurveTo(-0.3 + t, -0.2, -0.44 + t, -0.17); p.closePath() }), HAIR, { lw: 0.04, hi: light(HAIR, 0.35) }); strands(c, [[[0.1 + t, -0.52], [0.22 + t, -0.42], [0.3 + t, -0.3]], [[-0.2 + t, -0.5], [-0.32 + t, -0.42], [-0.4 + t, -0.28]]], dark(HAIR, 0.4)) },
  /** Hair that nobody has combed today. */
  messy(c, f, { HAIR }) { const t = f.turn * 0.1, w = (f.flop || 0) * 0.2; blob(c, soft([[-0.56, 0.02], [-0.62, -0.32], [-0.46, -0.5], [-0.4 + w, -0.78], [-0.2, -0.6], [-0.06 + w, -0.86], [0.1, -0.62], [0.32 + w, -0.8], [0.36, -0.54], [0.6, -0.4], [0.55, 0.0], [0.42 + t, -0.24], [0.2 + t, -0.17], [0.05 + t, -0.27], [-0.14 + t, -0.16], [-0.32 + t, -0.24]]), HAIR, { lw: 0.04, hi: light(HAIR, 0.35) }) },
  /** Hair pinned up. */
  bun(c, f, { HAIR }) { const t = f.turn * 0.1, w = (f.flop || 0) * 0.15; blob(c, oval(-t * 0.8 + w, -0.7, 0.2, 0.17), HAIR, { lw: 0.036, hi: light(HAIR, 0.3) }); blob(c, path((p) => cap(p, t)), HAIR, { lw: 0.04, hi: light(HAIR, 0.3) }); strands(c, [[[-0.1 + t, -0.56], [-0.3 + t, -0.44], [-0.42 + t, -0.26]], [[0.1 + t, -0.56], [0.3 + t, -0.44], [0.42 + t, -0.26]]], dark(HAIR, 0.4)) },
  /** A white linen cap. */
  linen(c, f, { HAT = '#fff6e6' }) { const t = f.turn * 0.1; blob(c, path((p) => { p.moveTo(-0.56, 0.05); p.bezierCurveTo(-0.62, -0.44, -0.34, -0.6, 0, -0.6); p.bezierCurveTo(0.34, -0.6, 0.62, -0.44, 0.55, 0.05); p.quadraticCurveTo(0.4 + t, -0.27, t, -0.27); p.quadraticCurveTo(-0.4 + t, -0.27, -0.56, 0.05) }), HAT, { lw: 0.042, shade: '#cfc6e4' }) },
  /** A headscarf tied under the chin. */
  scarf(c, f, { HAT = '#4a8f6a', BAND }) { const t = f.turn * 0.1; blob(c, path((p) => { p.moveTo(-0.57, 0.16); p.bezierCurveTo(-0.66, -0.42, -0.36, -0.63, 0, -0.63); p.bezierCurveTo(0.36, -0.63, 0.66, -0.42, 0.56, 0.16); p.quadraticCurveTo(0.48 + t * 0.6, -0.22, 0.02 + t, -0.29); p.quadraticCurveTo(-0.44 + t, -0.22, -0.57, 0.16) }), HAT, { lw: 0.042, hi: light(HAT, 0.45) }); if (BAND) line(c, [[-0.49 + t * 0.4, -0.14], [t, -0.42], [0.49 + t * 0.4, -0.14]], 0.045, BAND) },
  /** A stocking cap with a white bobble. */
  nightcap(c, f, { HAT = '#5a7fb0' }) { const CAP = HAT; const t = f.turn * 0.1, fl = (f.flop || 0) * 0.5; blob(c, path((p) => { p.moveTo(-0.5 + t * 0.3, -0.2); p.bezierCurveTo(-0.5, -0.66, 0.0, -0.86, 0.5 + fl, -0.66); p.quadraticCurveTo(0.74 + fl, -0.52, 0.74 + fl, -0.26); p.quadraticCurveTo(0.56, -0.44, 0.47, -0.36); p.lineTo(0.5 + t * 0.3, -0.2); p.quadraticCurveTo(0, -0.36, -0.5 + t * 0.3, -0.2) }), CAP, { lw: 0.04, hi: light(CAP, 0.5) }); blob(c, oval(0.75 + fl, -0.2, 0.09, 0.09), '#fff6e6', { lw: 0.028 }); blob(c, path((p) => { p.moveTo(-0.54, -0.14); p.quadraticCurveTo(t, -0.36, 0.54, -0.14); p.lineTo(0.52, -0.26); p.quadraticCurveTo(t, -0.48, -0.52, -0.26); p.closePath() }), '#fff6e6', { lw: 0.034, shade: '#cfc6e4' }) },
  /** Bald, but for two hairs. */
  ring(c, f, { HAIR }) { for (const [x, d] of [[-0.03, -0.05], [0.05, 0.08]]) line(c, [[x, -0.46], [x + d, -0.58]], 0.03, HAIR) },
  /** A tall hat for somebody with money. */
  topper(c, f, { HAT = '#4a3f66', BAND = '#c9704a' }) { const t = f.turn * 0.06; blob(c, path((p) => { p.moveTo(-0.38 + t, -0.4); p.quadraticCurveTo(-0.33 + t, -0.8, -0.42 + t, -1.18); p.quadraticCurveTo(t, -1.27, 0.42 + t, -1.18); p.quadraticCurveTo(0.33 + t, -0.8, 0.38 + t, -0.4); p.closePath() }), HAT, { lw: 0.042, hi: light(HAT, 0.45) }); within(c, path((p) => p.rect(-0.36 + t, -0.6, 0.72, 0.17)), () => { c.fillStyle = BAND; c.fillRect(-1, -1, 2, 2) }); line(c, [[-0.35 + t, -0.6], [t, -0.635], [0.35 + t, -0.6]], 0.022); blob(c, path((p) => { p.moveTo(-0.68 + t, -0.4); p.quadraticCurveTo(-0.6 + t, -0.5, -0.4 + t, -0.47); p.quadraticCurveTo(t, -0.53, 0.4 + t, -0.47); p.quadraticCurveTo(0.6 + t, -0.5, 0.68 + t, -0.4); p.quadraticCurveTo(0.5 + t, -0.27, t, -0.29); p.quadraticCurveTo(-0.5 + t, -0.27, -0.68 + t, -0.4) }), light(HAT, 0.1), { lw: 0.042, hi: light(HAT, 0.5) }) },
  /** A wide straw hat. */
  straw(c, f, { HAT = '#e8bf5a', BAND = '#b8452f' }) { const t = f.turn * 0.06; blob(c, path((p) => { p.moveTo(-0.4 + t, -0.36); p.bezierCurveTo(-0.42 + t, -0.78, -0.2 + t, -0.86, t, -0.86); p.bezierCurveTo(0.2 + t, -0.86, 0.42 + t, -0.78, 0.4 + t, -0.36) }), HAT, { lw: 0.04, hi: light(HAT, 0.6) }); within(c, path((p) => p.rect(-0.4 + t, -0.54, 0.8, 0.13)), () => { c.fillStyle = BAND; c.fillRect(-1, -1, 2, 2) }); blob(c, path((p) => { p.moveTo(-0.84 + t, -0.26); p.quadraticCurveTo(-0.5 + t, -0.47, t, -0.47); p.quadraticCurveTo(0.5 + t, -0.47, 0.84 + t, -0.26); p.quadraticCurveTo(0.4 + t, -0.24, t, -0.26); p.quadraticCurveTo(-0.4 + t, -0.24, -0.84 + t, -0.26) }), HAT, { lw: 0.04, hi: light(HAT, 0.6) }); strands(c, [[[-0.62 + t, -0.31], [-0.4 + t, -0.38]], [[-0.2 + t, -0.33], [0.02 + t, -0.38]], [[0.4 + t, -0.33], [0.62 + t, -0.3]]], dark(HAT, 0.35)) },
  /** A sailor's three-cornered hat. */
  tricorn(c, f, { HAT = '#2f3a5c', BAND = '#e8c25a' }) { const t = f.turn * 0.06; blob(c, path((p) => { p.moveTo(-0.4 + t, -0.4); p.bezierCurveTo(-0.38 + t, -0.8, 0.38 + t, -0.8, 0.4 + t, -0.4) }), HAT, { lw: 0.04 }); blob(c, path((p) => { p.moveTo(-0.8 + t, -0.5); p.quadraticCurveTo(-0.46 + t, -0.68, t - 0.02, -0.74); p.quadraticCurveTo(0.44 + t, -0.7, 0.8 + t, -0.52); p.quadraticCurveTo(0.6 + t, -0.26, 0.06 + t, -0.2); p.quadraticCurveTo(-0.58 + t, -0.24, -0.8 + t, -0.5) }), light(HAT, 0.06), { lw: 0.042, hi: light(HAT, 0.4) }); line(c, [[-0.72 + t, -0.5], [-0.42 + t, -0.63], [t - 0.02, -0.685]].flatMap((p, i) => i === 1 ? [p, p] : [p]), 0.032, BAND); line(c, [[t - 0.02, -0.685], [0.42 + t, -0.65], [0.72 + t, -0.52]].flatMap((p, i) => i === 1 ? [p, p] : [p]), 0.032, BAND) },
  /** A flat cap for work. */
  flat(c, f, { HAT = '#6f7f8f' }) { const t = f.turn * 0.12; blob(c, path((p) => { p.moveTo(-0.58, -0.2); p.bezierCurveTo(-0.72, -0.56, -0.2, -0.76, 0.12, -0.7); p.bezierCurveTo(0.5, -0.66, 0.7, -0.46, 0.62, -0.24); p.quadraticCurveTo(0.2 + t, -0.36, -0.58, -0.2) }), HAT, { lw: 0.042, hi: light(HAT, 0.45) }); blob(c, path((p) => { p.moveTo(-0.3 + t, -0.26); p.quadraticCurveTo(0.1 + t, -0.42, 0.56 + t, -0.28); p.quadraticCurveTo(0.34 + t, -0.12, 0.06 + t, -0.15); p.quadraticCurveTo(-0.2 + t, -0.16, -0.3 + t, -0.26) }), dark(HAT, 0.16), { lw: 0.036 }) },
  /** A small plain crown. */
  crown(c, f, { HAT = GOLD, BAND = '#7a2f8f' }) { at(c, f.turn * 0.05, -0.4, f.crown ?? -0.06, 1, () => { blob(c, soft([[-0.34, 0.0], [-0.36, -0.3], [0.36, -0.3], [0.34, 0.0]]), BAND, { lw: 0.034 }); blob(c, path((p) => { p.moveTo(-0.44, 0.02); p.lineTo(-0.48, -0.3); p.lineTo(-0.24, -0.12); p.lineTo(0, -0.42); p.lineTo(0.24, -0.12); p.lineTo(0.48, -0.3); p.lineTo(0.44, 0.02); p.quadraticCurveTo(0, 0.13, -0.44, 0.02) }), HAT, { shade: '#d9822b', hi: '#fff0b0', lw: 0.04 }); for (const [x, y] of [[-0.48, -0.32], [0, -0.45], [0.48, -0.32]]) blob(c, oval(x, y, 0.05, 0.05), HAT, { shade: '#d9822b', lw: 0.024, dx: -0.02, dy: -0.02 }) }) },
  /** A knight's pot with an iron nose. */
  nose(c, f) { const t = f.turn * 0.1; blob(c, path((p) => { p.moveTo(-0.55, -0.1); p.bezierCurveTo(-0.58, -0.52, -0.24, -0.66, 0, -0.9); p.bezierCurveTo(0.24, -0.66, 0.58, -0.52, 0.55, -0.1); p.quadraticCurveTo(0.3 + t, -0.25, t, -0.25); p.quadraticCurveTo(-0.3 + t, -0.25, -0.55, -0.1) }), '#c3ccd8', { shade: '#7f8aa0', hi: '#ffffff', lw: 0.04 })
    if (!f.back) blob(c, path((p) => { p.moveTo(-0.06 + t * 1.9, -0.28); p.lineTo(0.06 + t * 1.9, -0.28); p.lineTo(0.055 + t * 1.9, 0.09); p.lineTo(-0.055 + t * 1.9, 0.09); p.closePath() }), '#d5dce6', { lw: 0.026, shade: '#8f9ab0', dx: -0.02 })
    for (const [x, y] of [[-0.42, -0.24], [-0.22, -0.31], [0.24, -0.31], [0.43, -0.24]]) blob(c, oval(x + t * 0.4, y, 0.028, 0.028), GOLD, { lw: 0.014, dx: -0.01 }) },
  /** An iron hat with a brim. */
  kettle(c, f) { const t = f.turn * 0.1; blob(c, path((p) => { p.moveTo(-0.45, -0.3); p.bezierCurveTo(-0.46, -0.66, -0.2, -0.76, 0, -0.76); p.bezierCurveTo(0.2, -0.76, 0.46, -0.66, 0.45, -0.3) }), '#c3ccd8', { shade: '#7f8aa0', hi: '#ffffff', lw: 0.04 }); blob(c, path((p) => { p.moveTo(-0.72, -0.17); p.quadraticCurveTo(-0.5, -0.38, 0, -0.38); p.quadraticCurveTo(0.5, -0.38, 0.72, -0.17); p.quadraticCurveTo(0.3, -0.27, t, -0.26); p.quadraticCurveTo(-0.3, -0.27, -0.72, -0.17) }), '#d5dce6', { shade: '#7f8aa0', hi: '#ffffff', lw: 0.04 }) },
  /** A hard hat. */
  hard(c, f, { HAT = '#f2b13a' }) { const t = f.turn * 0.08; blob(c, path((p) => { p.moveTo(-0.52, -0.22); p.bezierCurveTo(-0.54, -0.62, -0.28, -0.76, 0, -0.76); p.bezierCurveTo(0.28, -0.76, 0.54, -0.62, 0.52, -0.22); p.closePath() }), HAT, { lw: 0.042, hi: light(HAT, 0.6) }); for (const x of [-0.13, 0.13]) line(c, [[x + t, -0.73], [x * 1.25 + t, -0.5], [x * 1.4 + t, -0.27]], 0.022, dark(HAT, 0.4)); blob(c, path((p) => { p.moveTo(-0.6, -0.17); p.quadraticCurveTo(t, -0.36, 0.6 + t, -0.17); p.quadraticCurveTo(0.7 + t, -0.27, 0.54, -0.31); p.quadraticCurveTo(t, -0.42, -0.54, -0.31); p.closePath() }), HAT, { lw: 0.036, hi: light(HAT, 0.6) }) },
}

/** A bell dress with an apron (APRON: null leaves it out). hat: bun, linen, scarf, straw, or any other of HATS. */
export const woman = ({ name = 'A woman', DRESS = '#4f7fb8', APRON = '#fff1d8', HAIR = '#7a4526', SHOES = '#4a2c3a', hat = 'bun', HAT, BAND, lashes = true, rest = 'calm' } = {}) => fit({
  name, rest, toes: SHOES, toe: 0.22, lashes, legs: 0.52, hips: 0.15, sink: 0.13, shoe: boot(SHOES, { len: 0.22, high: 0.15, w: 0.065 }), ankle: 0.13,
  body: { w: 0.95, h: 1.14, shoulder: 0.285, shoulderY: 0.28,
    path: ({ swing = 0 }) => path((p) => { p.moveTo(-0.2, -1.12); p.quadraticCurveTo(0, -1.2, 0.2, -1.12); p.quadraticCurveTo(0.3, -0.85, 0.27, -0.62); p.quadraticCurveTo(0.36, -0.28, 0.48 + swing, -0.02); p.quadraticCurveTo(swing, 0.08, -0.48 + swing, -0.02); p.quadraticCurveTo(-0.36, -0.28, -0.27, -0.62); p.quadraticCurveTo(-0.3, -0.85, -0.2, -1.12) }),
    paint(c, { swing = 0, head } = {}) {
      c.fillStyle = DRESS; c.fillRect(-1, -2, 2, 3)
      for (const [x, y] of [[-0.36, -0.12], [0.36, -0.12], [0.42, -0.28], [-0.4, -0.3]]) line(c, [[x + swing, 0.06], [x * 0.82, y - 0.24]], 0.018, dark(DRESS, 0.55))
      if (behind({ head })) { const band = APRON || dark(DRESS, 0.3); line(c, [[0, -1.1], [0, -0.7]], 0.018, dark(DRESS, 0.42)); blob(c, path((p) => p.rect(-0.4, -0.68, 0.8, 0.075)), APRON ? dark(APRON, 0.14) : band, { lw: 0.022, dx: 0 }); if (APRON) for (const s of [-1, 1]) { blob(c, soft([[0, -0.64], [s * 0.1, -0.74], [s * 0.2, -0.68], [s * 0.17, -0.58]]), APRON, { lw: 0.022 }); blob(c, poly([[s * 0.01, -0.62], [s * 0.1 + swing * 0.5, -0.24], [s * 0.17 + swing * 0.5, -0.27], [s * 0.06, -0.62]]), APRON, { lw: 0.022 }) } return }
      if (!APRON) return blob(c, path((p) => p.rect(-0.4, -0.68, 0.8, 0.075)), dark(DRESS, 0.3), { lw: 0.022, dx: 0 })
      c.save(); c.strokeStyle = APRON; c.lineWidth = 0.05; c.beginPath(); c.moveTo(-0.52 + swing, -0.1); c.quadraticCurveTo(swing, 0.0, 0.52 + swing, -0.1); c.stroke(); c.restore()
      blob(c, path((p) => { p.moveTo(-0.17, -0.62); p.lineTo(0.19, -0.62); p.quadraticCurveTo(0.27, -0.35, 0.29 + swing, -0.13); p.quadraticCurveTo(swing, -0.04, -0.27 + swing, -0.13); p.quadraticCurveTo(-0.25, -0.35, -0.17, -0.62) }), APRON, { lw: 0.022 })
      blob(c, path((p) => p.roundRect(-0.09, -0.4, 0.2, 0.15, 0.035)), light(APRON, 0.4), { lw: 0.018, dx: -0.02 }); line(c, [[-0.07, -0.365], [0.09, -0.365]], 0.012, dark(APRON, 0.4))
      blob(c, path((p) => p.rect(-0.4, -0.68, 0.8, 0.075)), dark(APRON, 0.14), { lw: 0.022, dx: 0 })
    } },
  hairBack(c) { blob(c, soft([[-0.5, -0.42], [-0.66, 0.1], [-0.52, 0.4], [-0.2, 0.42], [0.2, 0.42], [0.5, 0.36], [0.6, 0.05], [0.5, -0.42]]), HAIR, { lw: 0.035, shade: HAIR === '#2b1c22' ? '#1a1016' : dark(HAIR, 0.5) }); strands(c, [[[-0.52, 0.0], [-0.54, 0.18], [-0.46, 0.33]], [[-0.47, 0.12], [-0.47, 0.24], [-0.4, 0.36]]]) },
  hairIn(c, f) { const t = f.turn * 0.17; c.fillStyle = HAIR; c.fill(path((p) => { p.moveTo(-0.6, 0.45); p.lineTo(-0.6, -0.6); p.lineTo(0.6, -0.6); p.lineTo(0.6, 0.2); p.quadraticCurveTo(0.45 + t * 0.3, 0.0, 0.36 + t, -0.2); p.quadraticCurveTo(0.2 + t, -0.17, 0.12 + t, -0.27); p.quadraticCurveTo(-0.05 + t, -0.15, -0.3 + t, -0.17); p.quadraticCurveTo(-0.4 + t, 0.1, -0.42 + t * 0.6, 0.45); p.closePath() })) },
  hat: (c, f) => HATS[hat](c, f, { HAIR, HAT, BAND }),
}, 0.66)

/** A sack of a man. w: how wide (0.6 thin, 1 a giant), big: his boots. hat: 'bowl' (a bowl cut), ring, short, nightcap, flat, straw, tricorn, topper, hard ... */
export const man = ({ name = 'A man', SHIRT = '#b8553a', HAIR = '#a8662e', BOOT = '#6b4a34', CUFF = '#9a7350', w = 0.62, hat = 'bowl', HAT, BAND, beard = false, big = 0.72, rest = 'calm' } = {}) => fit({
  name, rest, toes: BOOT, toe: 0.46 * big, headH: 0.96, brow: 0.05, mouthY: 0.21, browCol: HAIR, legs: 0.82, hips: 0.24 * w, sink: 0.14, shoe: boot(BOOT, { len: 0.46 * big, high: 0.36 * big, w: 0.13 * big, cuff: CUFF }), ankle: 0.34 * big,
  body: { w: 1.25 * w, h: 1.5, shoulder: 0.585 * w, shoulderY: 0.34,
    path: () => path((p) => { p.moveTo(-0.2 * w, -1.47); p.quadraticCurveTo(0, -1.52, 0.2 * w, -1.47); p.bezierCurveTo(0.52 * w, -1.4, 0.66 * w, -1.1, 0.66 * w, -0.6); p.quadraticCurveTo(0.67 * w, -0.2, 0.6 * w, 0.02); p.quadraticCurveTo(0, 0.12, -0.6 * w, 0.02); p.quadraticCurveTo(-0.67 * w, -0.2, -0.66 * w, -0.6); p.bezierCurveTo(-0.66 * w, -1.1, -0.52 * w, -1.4, -0.2 * w, -1.47) }),
    paint(c, pose) {
      c.fillStyle = SHIRT; c.fillRect(-1, -2, 2, 3); for (const x of [-0.45, 0.42]) line(c, [[x * w, 0.1], [x * 0.95 * w, -0.2]], 0.018, dark(SHIRT, 0.5)); blob(c, path((p) => p.rect(-0.8, -0.44, 1.6, 0.1)), '#5b3524', { lw: 0.024, dx: 0, dy: -0.03 }); if (behind(pose)) return seams(c, SHIRT, 0.62 * w, -1.12, -0.46); blob(c, path((p) => p.roundRect(-0.05, -0.465, 0.15, 0.15, 0.03)), '#cfd6de', { lw: 0.022 })
      blob(c, path((p) => { p.moveTo(-0.16, -1.6); p.lineTo(0.03, -0.92); p.lineTo(0.2, -1.6) }), '#f6ead2', { lw: 0.024 }); line(c, [[-0.03, -1.04], [0.09, -0.99]], 0.018)
    } },
  hairBack(c) { if (hat === 'bowl') blob(c, soft([[-0.5, -0.4], [-0.62, 0.02], [-0.54, 0.24], [-0.3, 0.2], [0.3, 0.2], [0.54, 0.24], [0.61, 0.02], [0.5, -0.4]]), HAIR, { lw: 0.034 }); else for (const s of [-1, 1]) blob(c, soft([[s * 0.36, -0.2], [s * 0.6, -0.2], [s * 0.66, 0.0], [s * 0.6, 0.18], [s * 0.36, 0.22]]), HAIR, { lw: 0.034 }) },
  hairIn(c, f) { const t = f.turn * 0.17; if (hat === 'bowl') { const p = path((q) => { q.moveTo(-0.7, 0.2); q.lineTo(-0.7, -0.7); q.lineTo(0.7, -0.7); q.lineTo(0.7, 0.2); q.lineTo(0.46 + t * 0.4, 0.14); q.quadraticCurveTo(0.45 + t, -0.1, 0.4 + t, -0.17); q.quadraticCurveTo(t, -0.24, -0.38 + t, -0.17); q.quadraticCurveTo(-0.42 + t, -0.1, -0.44 + t * 0.4, 0.14); q.closePath() }); c.fillStyle = HAIR; c.fill(p); c.strokeStyle = INK; c.lineWidth = 0.036; c.stroke(p); strands(c, [[[-0.18 + t, -0.24], [-0.16 + t, -0.36]], [[0.05 + t, -0.26], [0.05 + t, -0.38]], [[0.24 + t, -0.24], [0.22 + t, -0.35]]], dark(HAIR, 0.4)) } c.fillStyle = '#f0787055'; for (const s of [-1, 1]) c.fill(oval(s * 0.27 + t, 0.12, 0.075, 0.045)) },
  beard(c, f) { if (!beard) return; const t = f.turn * 0.13; blob(c, path((p) => { p.moveTo(-0.49, 0.02); p.quadraticCurveTo(-0.3 + t, 0.15, -0.12 + t, 0.12); p.lineTo(0.14 + t, 0.12); p.quadraticCurveTo(0.32 + t, 0.15, 0.49, 0.02); p.bezierCurveTo(0.54, 0.34, 0.3, 0.52, t * 0.5, 0.54); p.bezierCurveTo(-0.3, 0.52, -0.54, 0.34, -0.49, 0.02) }), HAIR, { lw: 0.034, hi: light(HAIR, 0.3) }) },
  hat: (c, f) => HATS[hat]?.(c, f, { HAIR, HAT, BAND }),
}, 0.66)

/** A soldier in a straight tunic. helmet: 'nose' or 'kettle'; badge(c): drawn on the band, round (0, -0.9). */
export const soldier = ({ name = 'Soldier', TUNIC = '#3f7a5a', BAND = '#f0e2c0', HAIR = '#6b3f24', helmet = 'nose', beard = false, rest = 'stern', w = 1, badge } = {}) => fit({
  name, rest, toes: '#5a3a28', toe: 0.24, looseHat: true, headH: 0.96, hips: 0.15 * w, sink: 0.13, legs: 0.8, shoe: boot('#5a3a28', { len: 0.25, high: 0.2, w: 0.075 }), ankle: 0.17, browCol: HAIR, brow: 0.05,
  body: { w: 0.85 * w, h: 1.3, shoulder: 0.33 * w, shoulderY: 0.28,
    path: ({ swing = 0 }) => path((p) => { p.moveTo(-0.24 * w, -1.28); p.quadraticCurveTo(0, -1.36, 0.24 * w, -1.28); p.quadraticCurveTo(0.4 * w, -1.0, 0.36 * w, -0.5); p.lineTo(0.43 * w + swing, 0.02); p.quadraticCurveTo(swing, 0.08, -0.43 * w + swing, 0.02); p.lineTo(-0.36 * w, -0.5); p.quadraticCurveTo(-0.4 * w, -1.0, -0.24 * w, -1.28) }),
    paint(c, { swing = 0, head } = {}) {
      c.fillStyle = TUNIC; c.fillRect(-2, -2, 4, 3); blob(c, path((p) => { p.moveTo(-0.12, -1.6); p.lineTo(0.12, -1.6); p.lineTo(0.14 + swing, 0.3); p.lineTo(-0.14 + swing, 0.3) }), BAND, { lw: 0.022, dx: -0.02 })
      if (!behind({ head })) badge?.(c, swing)
      for (const x of [-0.3, 0.29]) line(c, [[x * w + swing, 0.06], [x * w * 0.94, -0.24]], 0.018, dark(TUNIC, 0.55)); blob(c, path((p) => p.rect(-1, -0.56, 2, 0.1)), '#4a2a1c', { lw: 0.022, dx: 0 }); if (!behind({ head })) blob(c, path((p) => p.roundRect(0.17 * w, -0.59, 0.13, 0.15, 0.02)), '#cfd6de', { lw: 0.02 })
    } },
  hairBack(c) { blob(c, soft([[-0.5, -0.3], [-0.62, 0.1], [-0.5, 0.36], [-0.2, 0.34], [0.2, 0.34], [0.5, 0.34], [0.61, 0.08], [0.5, -0.3]]), helmet === 'nose' ? '#8e98a8' : HAIR, { lw: 0.034, shade: helmet === 'nose' ? '#5c6478' : undefined }); if (helmet === 'nose') for (let i = 0; i < 5; i++) for (const s of [-1, 1]) line(c, [[s * 0.55, 0.02 + i * 0.075], [s * 0.45, 0.05 + i * 0.075]], 0.016) },
  hairIn(c, f) { if (helmet !== 'nose') { const t = f.turn * 0.17; c.fillStyle = HAIR; c.fill(path((p) => { p.moveTo(-0.6, -0.3); p.lineTo(-0.34 + t, -0.2); p.quadraticCurveTo(-0.4 + t * 0.5, 0.02, -0.46, 0.16); p.lineTo(-0.7, 0.2) })) } },
  beard(c, f) { if (!beard) return; const t = f.turn * 0.13; blob(c, path((p) => { p.moveTo(-0.49, 0.0); p.quadraticCurveTo(-0.3 + t, 0.17, -0.1 + t, 0.14); p.lineTo(0.12 + t, 0.14); p.quadraticCurveTo(0.32 + t, 0.17, 0.49, 0.0); p.bezierCurveTo(0.52, 0.38, 0.3, 0.6, t * 0.5, 0.6); p.bezierCurveTo(-0.3, 0.6, -0.52, 0.38, -0.49, 0.0) }), HAIR, { lw: 0.034 }) },
  hat: (c, f) => HATS[helmet](c, f, {}),
}, 0.6)

/** Somebody important: a huge egg of a robe on two thin legs. fur: white edges with black tails, for a king or a judge; without it a rich merchant. */
export const ruler = ({ name = 'The ruler', ROBE = '#7a3f9a', FUR = '#fff6e6', HAIR = '#9a94a6', SPOT = '#e8c25a', SHOES = '#5a2f3a', hat = 'crown', HAT, BAND, fur = true, beard = true, rest = 'proud' } = {}) => fit({
  name, rest, toes: SHOES, toe: 0.24, looseHat: true, browCol: HAIR, brow: 0.055, legs: 0.5, hips: 0.24, sink: 0.18, shoe: boot(SHOES, { len: 0.24, high: 0.13, w: 0.07 }), ankle: 0.1,
  body: { w: 1.36, h: 1.55, shoulder: 0.56, shoulderY: 0.5,
    path: () => path((p) => { p.moveTo(0, -1.55); p.bezierCurveTo(0.44, -1.55, 0.7, -1.0, 0.7, -0.5); p.quadraticCurveTo(0.72, -0.15, 0.66, 0.0); p.quadraticCurveTo(0, 0.13, -0.66, 0.0); p.quadraticCurveTo(-0.72, -0.15, -0.7, -0.5); p.bezierCurveTo(-0.7, -1.0, -0.44, -1.55, 0, -1.55) }),
    paint(c, pose) {
      const back = behind(pose); c.fillStyle = ROBE; c.fillRect(-1, -2, 2, 3); for (const x of [-0.46, 0.46]) line(c, [[x, 0.1], [x * 1.05, -0.4]], 0.02, dark(ROBE, 0.5)); if (SPOT) { c.fillStyle = SPOT; for (const [x, y] of [[-0.44, -0.5], [-0.5, -0.8], [-0.3, -0.34], [0.44, -0.5], [0.5, -0.8], [0.3, -0.34]]) c.fill(oval(x, y, 0.032, 0.032)) }
      const edge = { lw: 0.022, shade: dark(FUR, 0.2), dx: -0.03, dy: -0.02 }; if (back) line(c, [[0, -1.2], [0, 0]], 0.02, dark(ROBE, 0.42)); else blob(c, path((p) => p.rect(-0.09, -1.4, 0.18, 1.6)), FUR, edge); blob(c, path((p) => { p.moveTo(-0.9, -0.14); p.quadraticCurveTo(0, 0.0, 0.9, -0.14); p.lineTo(0.9, 0.3); p.lineTo(-0.9, 0.3); p.closePath() }), FUR, edge)
      if (fur) { ermine(c, [...(back ? [] : [[-0.02, -0.72], [0.03, -0.47], [-0.03, -0.24]]), [-0.5, -0.01, 0.1], [-0.26, 0.03], [0.24, 0.03], [0.5, -0.01, -0.1]]); blob(c, path((p) => { p.moveTo(-0.9, -1.02); p.quadraticCurveTo(0, -0.84, 0.9, -1.02); p.lineTo(0.7, -1.8); p.lineTo(-0.7, -1.8); p.closePath() }), FUR, edge); ermine(c, [[-0.4, -1.08, 0.2], [0.4, -1.08, -0.2], [-0.16, -1.0], [0.16, -1.0]]) } else if (!back) for (const y of [-0.95, -0.7, -0.45]) blob(c, oval(0.0, y, 0.035, 0.035), GOLD, { lw: 0.02, shade: '#d9822b', dx: -0.01 })
    } },
  hairBack(c) { blob(c, soft([[-0.5, -0.36], [-0.63, 0.04], [-0.54, 0.28], [0.54, 0.28], [0.63, 0.04], [0.5, -0.36]]), HAIR, { lw: 0.034 }) },
  hairIn(c, f) { const t = f.turn * 0.17; c.fillStyle = HAIR; c.fill(path((p) => { p.moveTo(-0.6, -0.4); p.lineTo(-0.36 + t, -0.24); p.quadraticCurveTo(-0.41 + t * 0.5, 0.0, -0.46, 0.14); p.lineTo(-0.7, 0.2) })) },
  beard(c, f) { if (!beard) return; const t = f.turn * 0.13; blob(c, path((p) => { p.moveTo(-0.49, 0.0); p.quadraticCurveTo(-0.3 + t, 0.16, -0.12 + t, 0.13); p.lineTo(0.14 + t, 0.13); p.quadraticCurveTo(0.32 + t, 0.16, 0.49, 0.0); p.quadraticCurveTo(0.46, 0.4, 0.12 + t * 0.6, 0.72); p.quadraticCurveTo(t * 0.6, 0.8, -0.12 + t * 0.6, 0.72); p.quadraticCurveTo(-0.46, 0.4, -0.49, 0.0) }), HAIR, { lw: 0.034, hi: light(HAIR, 0.5) }); strands(c, [[[-0.12, 0.42], [-0.08, 0.52], [-0.06, 0.62]], [[0.14, 0.4], [0.1, 0.5], [0.08, 0.6]]], dark(HAIR, 0.4)) },
  hat: (c, f) => HATS[hat](c, f, { HAIR, HAT, BAND }),
}, 0.79)

/** Somebody of today: a jacket or a jumper on two long legs. tie, print(c) (drawn on the chest round (0, -0.75)), back(c) (the same on the back: a stripe, a number), glasses. */
export const today = ({ name = 'Somebody', TOP = '#3f8f9a', TROUSERS = '#3a3f5c', HAIR = '#3a2620', SHOES = '#f2f0ea', TIE, SHIRT = '#fff6e6', hat = 'short', HAT, BAND, open = !!TIE, glasses = false, print, back, lashes = false, w = 1, rest = 'bored' } = {}) => fit({
  name, rest, toes: SHOES, toe: 0.24, lashes, legs: 0.95, hips: 0.15 * w, sink: 0.13, shoe: boot(SHOES, { len: 0.25, high: 0.13, w: 0.07, sole: '#fffaf0' }), ankle: 0.1,
  body: { w: 0.78 * w, h: 1.12, shoulder: 0.29 * w, shoulderY: 0.27,
    path: () => path((p) => { p.moveTo(-0.2 * w, -1.1); p.quadraticCurveTo(0, -1.18, 0.2 * w, -1.1); p.quadraticCurveTo(0.38 * w, -0.9, 0.36 * w, -0.5); p.quadraticCurveTo(0.38 * w, -0.2, 0.35 * w, 0.0); p.quadraticCurveTo(0, 0.09, -0.35 * w, 0.0); p.quadraticCurveTo(-0.38 * w, -0.2, -0.36 * w, -0.5); p.quadraticCurveTo(-0.38 * w, -0.9, -0.2 * w, -1.1) }),
    paint(c, pose) {
      c.fillStyle = TOP; c.fillRect(-1, -2, 2, 3); blob(c, path((p) => p.rect(-0.8, -0.13, 1.6, 0.4)), TROUSERS, { lw: 0.022, dx: 0 })
      if (behind(pose)) { line(c, [[-0.19, -1.05], [0, -1.02], [0.19, -1.05]], 0.03, dark(TOP, 0.45)); seams(c, TOP, 0.7, -0.79, -0.16); return back?.(c) }
      if (open) { blob(c, path((p) => { p.moveTo(-0.17, -1.3); p.lineTo(0.03, -0.42); p.lineTo(0.22, -1.3) }), SHIRT, { lw: 0.024 }); for (const s of [-1, 1]) line(c, [[0.03 + s * 0.2, -1.12], [0.03 + s * 0.13, -0.86], [0.03, -0.42]], 0.022, dark(TOP, 0.5)) } else { line(c, [[-0.16, -1.08], [0.02, -0.98], [0.19, -1.08]], 0.03, dark(TOP, 0.45)); line(c, [[-0.4, -0.17], [0.4, -0.17]], 0.018, dark(TOP, 0.5)) }
      if (TIE) blob(c, poly([[0.0, -1.03], [0.07, -1.03], [0.055, -0.96], [0.09, -0.6], [0.035, -0.5], [-0.02, -0.6], [0.015, -0.96]]), TIE, { lw: 0.02, dx: -0.02 }); print?.(c)
    } },
  hairBack(c) { if (['ring', 'none'].includes(hat)) return; const long = hat === 'bun' ? 0.16 : lashes ? 0.44 : 0.2; blob(c, soft([[-0.46, -0.4], [-0.63, -0.06], [-0.57, long], [-0.38, long + 0.04], [0.38, long + 0.02], [0.57, long], [0.61, -0.06], [0.48, -0.4]]), HAIR, { lw: 0.034 }) },
  hairIn(c, f) { if (!glasses) return; const t = f.turn * 0.17; c.save(); c.strokeStyle = INK; c.lineWidth = 0.026; for (const s of [-1, 1]) c.stroke(path((p) => p.roundRect(t + s * 0.145 - 0.115, -0.115, 0.23, 0.2, 0.07))); c.stroke(path((p) => { p.moveTo(t - 0.03, -0.03); p.lineTo(t + 0.03, -0.03) })); c.restore() },
  hat: (c, f) => HATS[hat](c, f, { HAIR, HAT, BAND }),
}, 0.5)

/** One carries the other on the back, seen from the front: W carries H. Four feet.
 *  legs: of a walk; bob: how low they sink; sway: over which foot; lean: both of them; tuck: the rider pulls the boots up; kick: [left, right] boot swings out;
 *  rider: {rot, dy} the head above; hands: {L, R}: [x, y] from the hips, instead of holding on; between(k): things drawn before the front head, over(k): on top of all. */
export function couple(c, W, H, { face = 'strain', riderFace = 'sheepish', legs, bob = 0, sway = 0, lean = 0, turn = 0.2, riderTurn = 0.2, tuck = 0, kick = [0, 0], rider = {}, head = {}, hands = {}, open = 'open', arms, y = 0, between, over, off } = {}) {
  const s = sway, B = H.body, sx = B.shoulder * 1.14 + 0.043, hip = -W.legs + bob, K = B.sy || 1
  c.save(); c.translate(0, hip - y); c.rotate(lean); c.translate(0, W.legs)
  at(c, 0.05 + s * 0.5, -1.46, 0.04 + s * 0.3, 1.14, () => person(c, H, { noLegs: true, head: { off: true }, arms: { L: { off: true }, R: { off: true } }, crouch: H.legs }))
  at(c, 0.1 + s + (rider.dx || 0), -3.7 + Math.abs(s) * 0.3 + (rider.dy || 0), 0.09 + s * 0.8 + (rider.rot || 0), 1, () => drawHead(c, H, riderFace, { turn: riderTurn, flop: s * 4 + (rider.flop || 0), ...rider.look })) // behind the one who carries
  c.restore(); const reach = (k, d, T) => { const S = [0.03 + d * sx, -1.86], m = [(S[0] + T[0]) / 2 + d * 0.12, (S[1] + T[1]) / 2 + 0.14]; limb(k, [S, m, T], 0.085); hand(k, T[0], T[1], Math.atan2(T[1] - m[1], T[0] - m[0]), open) }
  person(c, W, { y, lean, face, crouch: bob, hipW: legs ? 0.6 : 1, head: { turn, dy: 0.04, rot: s * 0.4, flop: -s * 3, ...head }, legs: legs || { L: { to: [-0.26, 0] }, R: { to: [0.26, 0] } },
    arms: arms || { L: { to: [-0.76, 0.16], bend: 0.1 }, R: { to: [0.76, 0.16], bend: -0.1 } },
    held: (k, z) => {
      if (z === 0) { if (!hands.L) limb(k, [[0.03 - sx, -1.86], [-0.66, -1.36], [-0.07, -1.18]], 0.085); if (!hands.R) limb(k, [[0.03 + sx, -1.86], [0.7, -1.36], [0.09, -1.16]], 0.085); hand(k, 0.02, -1.17, 0); between?.(k) }
      if (z === 1) for (const [i, d] of [[0, -1], [1, 1]]) { const w = s * 0.9 + d * kick[i] * 0.5 - d * 0.62 * Math.min(1, tuck / 1.2), up = -tuck - Math.abs(kick[i]) * 0.16; leg(k, [d * 0.3, -0.86], [d * 0.9, -1.04 + up * 0.5], [d * 0.88 + w, -0.02 - H.ankle + up], 0.085); at(k, d * 0.88 + w, -0.02 + up, d * -0.1 - w * 0.6 - d * kick[i] * 0.4, 1, () => { k.scale(d, 1); if (off !== i) H.shoe(k) }) }
      if (z === 2) { if (hands.L) reach(k, -1, hands.L); if (hands.R) reach(k, 1, hands.R); over?.(k) }
    } })
}
