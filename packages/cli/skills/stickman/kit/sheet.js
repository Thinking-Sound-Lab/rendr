// Sheets to look at before anything is built: who is in the film, which faces they have, how they move.
import { FACES, at, drawHead, oval, person } from './stick.js'
import { HATS } from './people.js'
import { MOVES, act } from './moves.js'
import * as PROPS from './props.js'

const { ceil, floor, max, min, round } = Math
const SANS = '"Avenir Next", "Segoe UI", Helvetica, Arial, sans-serif', FIELD = ['#a9cf9f', '#e9c46a', '#c7a6dc', '#e8b08c', '#8fb8c9', '#d9b8a0']
const paper = (w, h, bg = '#f3e6cc') => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); c.fillStyle = bg; c.fillRect(0, 0, w, h); return [cv, c] }
const write = (c, s, x, y, px, { font = SANS, align = 'center', col = '#2a1a22' } = {}) => { c.fillStyle = col; c.font = `${px}px ${font}`; c.textAlign = align; c.fillText(s, x, y) }
const put = (c, x, y, s, f) => { c.save(); c.translate(x, y); c.scale(s, s); f(c); c.restore() }
const shadow = (c, x, y, w) => { c.fillStyle = 'rgba(42,16,52,.28)'; c.fill(oval(x, y, w, w * 0.16)) }
const isPerson = (o) => o && typeof o === 'object' && o.body && o.legs != null

/** Everybody a module exports: { hero: man({...}), king: ruler({...}) }. */
export const everybody = (module) => Object.entries(module).filter(([, o]) => isPerson(o)).map(([id, o]) => [id, o])

/** Side by side at one size, then as black shapes: the outline alone must tell who is who. */
export function lineup(list) {
  const w = 440, [cv, c] = paper(max(2, list.length) * w, 1180)
  c.fillStyle = FIELD[0]; c.fillRect(0, 0, cv.width, 790); c.fillStyle = '#c99a62'; c.fillRect(0, 690, cv.width, 110)
  list.forEach(([id, ch], i) => {
    const x = (i + 0.5) * w
    shadow(c, x + 10, 744, 120); put(c, x, 740, 165, (k) => person(k, ch, { face: ch.rest })); write(c, id, x, 850, 36, { font: 'Franklin' }); write(c, ch.name || '', x, 886, 22)
    const [shape, k] = paper(300, 280, '#0000'); k.clearRect(0, 0, 300, 280); put(k, 150, 250, 56, (q) => person(q, ch, { face: ch.rest })); k.globalCompositeOperation = 'source-in'; k.fillStyle = '#3b2430'; k.fillRect(0, 0, 300, 280); c.drawImage(shape, x - 150, 890)
  })
  return cv
}

/** Every face of every person. */
export function faces(list, names = Object.keys(FACES)) {
  const w = 250, cols = 9, rows = ceil(names.length / cols), [cv, c] = paper(cols * w, list.length * rows * 290)
  list.forEach(([id, ch], r) => {
    c.fillStyle = FIELD[r % FIELD.length]; c.fillRect(0, r * rows * 290, cv.width, rows * 290)
    names.forEach((n, i) => { const x = (i % cols + 0.5) * w, y = (r * rows + floor(i / cols)) * 290; put(c, x, y + 150, 130, (k) => drawHead(k, ch, n, { turn: i % 2 ? -0.3 : 0.35 })); write(c, n, x, y + 270, 24) }); write(c, id, 14, r * rows * 290 + 34, 28, { font: 'Franklin', align: 'left' })
  })
  return cv
}

/** Every move, as pictures through time from left to right. */
export function moves(ch, names = Object.keys(MOVES)) {
  const n = 8, w = 250, h = 300, cols = 1 + n, [cv, c] = paper(cols * w, names.length * h)
  names.forEach((m, r) => {
    c.fillStyle = FIELD[r % FIELD.length]; c.fillRect(0, r * h, cv.width, h); write(c, m, 20, r * h + 150, 32, { font: 'Franklin', align: 'left' }); write(c, `${MOVES[m].dur} s`, 20, r * h + 184, 22, { align: 'left' })
    for (let i = 0; i < n; i++) { const t = (MOVES[m].dur * (i + 0.5)) / n, x = (i + 1.5) * w; c.save(); c.beginPath(); c.rect((i + 1) * w, r * h, w, h); c.clip(); shadow(c, x, r * h + 272, 50); put(c, x, r * h + 270, 66, (k) => act(k, ch, m, t)); write(c, t.toFixed(2), x + 100, r * h + 26, 16); c.restore() }
  })
  return cv
}

/** Everything that can be worn on a head and held in a hand. */
export function wardrobe(ch) {
  const hats = Object.keys(HATS), props = Object.entries(PROPS).filter(([, f]) => typeof f === 'function'), w = 260, cols = 8, a = ceil(hats.length / cols), b = ceil(props.length / cols), [cv, c] = paper(cols * w, (a + b) * 330, FIELD[4])
  hats.forEach((h, i) => { const x = (i % cols + 0.5) * w, y = floor(i / cols) * 330; put(c, x, y + 205, 125, (k) => drawHead(k, { ...ch, hat: (q, f) => HATS[h](q, f, { HAIR: '#7a4526' }) }, 'calm')); write(c, h, x, y + 316, 24) })
  c.fillStyle = FIELD[1]; c.fillRect(0, a * 330, cv.width, b * 330)
  props.forEach(([n, f], i) => { const x = (i % cols + 0.5) * w, y = (a + floor(i / cols)) * 330, o = f.demo || {}; c.save(); c.beginPath(); c.rect(x - w / 2, y, w, 330); c.clip(); at(c, x + (o.x || 0), y + (o.y ?? 190), 0, o.s || 130, () => f(c, ...(o.args || []))); c.restore(); write(c, n, x, y + 316, 24) })
  return cv
}

/** Pictures of a film side by side, each with its frame and second. */
export function contact(film, frames, { cols, wide, samples = 8, text = true } = {}) {
  cols ??= min(frames.length, frames.length > 12 ? 8 : 5); wide ??= frames.length <= 3 ? 540 : frames.length <= 10 ? 432 : 300
  const rows = ceil(frames.length / cols); let cv, c, h
  frames.forEach((f, i) => {
    const p = film.draw(f, { samples, text }); h ??= round((wide * p.height) / p.width)
    if (!cv) [cv, c] = paper(cols * wide, rows * h, '#222')
    const x = (i % cols) * wide, y = floor(i / cols) * h; c.drawImage(p, x, y, wide, h); c.lineWidth = 5; c.strokeStyle = '#000'; c.lineJoin = 'round'; c.font = '20px Franklin'; c.textAlign = 'left'; const s = `${(f / film.fps).toFixed(2)} s`; c.strokeText(s, x + 10, y + 28); c.fillStyle = '#fff'; c.fillText(s, x + 10, y + 28)
  })
  return cv
}
