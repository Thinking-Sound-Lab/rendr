// Ink drawing helpers. Units are head widths; y grows downwards; every shape is a Path2D.
export const INK = '#1d1418'
export const path = (f) => { const p = new Path2D(); f(p); return p }
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('') }
/** Shadows go towards plum, never towards grey. */
export const dark = (h, t = 0.3) => mix(h, '#3a1840', t)
export const light = (h, t = 0.35) => mix(h, '#fff3d6', t)

/** A filled shape: ink edge heavier at the bottom right, a shadow crescent on the same side. */
export function blob(c, p, fill, { shade = dark(fill), lw = 0.045, dx = -0.07, dy = -0.045, hi, edge = true } = {}) {
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round'
  if (edge) {
    c.strokeStyle = INK; c.lineWidth = lw * 1.9; c.stroke(p)
    c.save(); c.translate(lw * 0.3, lw * 0.36); c.stroke(p); c.restore()
  }
  c.save(); c.clip(p); c.fillStyle = shade; c.fill(p); c.translate(dx, dy); c.fillStyle = fill; c.fill(p); c.restore()
  if (hi) { c.save(); c.clip(p); c.translate(0.05, 0.045); c.strokeStyle = hi; c.lineWidth = 0.03; c.stroke(p); c.restore() }
  c.restore()
}
/** Paint inside a shape only. */
export function within(c, p, f) { c.save(); c.clip(p); f(c); c.restore() }

/** A bendy limb along points [from, bend, to] (one curve) or a longer smooth run. */
export function tube(c, pts, w, fill, { lw = 0.045, shade = dark(fill) } = {}) {
  const p = path((q) => {
    q.moveTo(...pts[0])
    if (pts.length === 2) q.lineTo(...pts[1])
    else if (pts.length === 3) q.quadraticCurveTo(...pts[1], ...pts[2])
    else {
      for (let i = 1; i < pts.length - 2; i++) q.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
      q.quadraticCurveTo(...pts.at(-2), ...pts.at(-1))
    }
  })
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round'
  c.strokeStyle = INK; c.lineWidth = w + lw * 2; c.stroke(p)
  c.strokeStyle = shade; c.lineWidth = w; c.stroke(p)
  c.translate(-w * 0.13, -w * 0.09); c.strokeStyle = fill; c.lineWidth = w * 0.7; c.stroke(p)
  c.restore()
}
export function line(c, pts, w = 0.035, col = INK) {
  c.save(); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(...pts[0])
  if (pts.length === 3) c.quadraticCurveTo(...pts[1], ...pts[2]); else for (const q of pts.slice(1)) c.lineTo(...q)
  c.stroke(); c.restore()
}
export const oval = (x, y, rx, ry, r = 0) => path((p) => p.ellipse(x, y, rx, ry, r, 0, 7))
export const poly = (pts, close = true) => path((p) => { p.moveTo(...pts[0]); for (const q of pts.slice(1)) p.lineTo(...q); if (close) p.closePath() })
/** A closed soft shape through the middles of its corner points. */
export const soft = (pts) => path((p) => {
  const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length
  p.moveTo(...m(pts[n - 1], pts[0])); for (let i = 0; i < n; i++) p.quadraticCurveTo(...pts[i], ...m(pts[i], pts[(i + 1) % n])); p.closePath()
})
export const at = (c, x, y, rot, s, f) => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, Math.abs(s)); f(c); c.restore() }
