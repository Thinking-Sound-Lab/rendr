// What dragging does to a camera, and how two versions of the direction become one. Only numbers and plain objects: no page, no film.
// A camera point: { look: [x, y, z] it looks at, dist, az: degrees to the right, el: degrees up, fov, roll, u: 0-1 where in the shot }
const rad = Math.PI / 180, { sin, cos, asin, atan2, hypot, max, min, abs, round } = Math
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x))
export const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
/** The same direction as `a`, said as the number nearest to `b`, so that the camera never goes the long way round. */
export const near = (a, b) => b + wrap(a - b)

export const eye = ({ look: [x, y, z], dist, az, el }) => [x + dist * cos(el * rad) * sin(az * rad), y + dist * sin(el * rad), z + dist * cos(el * rad) * cos(az * rad)]
/** A point that looks from one place at another; everything else as in k. */
export const from = (k, [x, y, z], look) => { const d = [x - look[0], y - look[1], z - look[2]], flat = hypot(d[0], d[2]), dist = hypot(flat, d[1]) || 1e-6; return { ...k, look, dist, az: flat > 1e-4 ? near(atan2(d[0], d[2]) / rad, k.az) : k.az, el: asin(clamp(d[1] / dist, -1, 1)) / rad } }
/** Never under the floor, inside out or upside down. */
export const sane = (k) => {
  const look = [clamp(k.look[0], -60, 60), clamp(k.look[1], 0.05, 20), clamp(k.look[2], -60, 60)], dist = clamp(k.dist, 0.7, 45), low = asin(clamp((0.18 - look[1]) / dist, -1, 1)) / rad
  const r = (x) => round(x * 1e4) / 1e4; return { ...k, look: look.map(r), dist: r(dist), az: r(k.az), el: r(clamp(max(k.el, low), -60, 86)), fov: r(clamp(k.fov, 14, 95)), roll: r(clamp(k.roll || 0, -45, 45)) }
}
export const turn = (k, right, up) => ({ ...k, az: k.az + right, el: k.el + up })
export const zoom = (k, times) => ({ ...k, dist: k.dist * times })
/** The picture's own right and up, in the world. */
export const axes = ({ az, el }) => ({ right: [cos(az * rad), 0, -sin(az * rad)], up: [-sin(el * rad) * sin(az * rad), cos(el * rad), -sin(el * rad) * cos(az * rad)] })
export const shift = (k, d) => ({ ...k, look: k.look.map((x, i) => x + d[i]) })
/** How much of the world one picture height is, at a distance. */
export const tall = (fov, dist) => 2 * Math.tan((fov * rad) / 2) * dist

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
const three = (base, mine, theirs) => (same(mine, base) ? theirs : mine)
/** Two people changed the same direction since `base`. Whatever only one of them touched is taken from them; where both did, mine stays. */
export function merge(base, mine, theirs) {
  const shots = {}, by = (d) => new Map((d.comments || []).map((c) => [c.id, c])), B = by(base), M = by(mine), T = by(theirs), comments = []
  for (const id of new Set([...Object.keys(mine.shots), ...Object.keys(theirs.shots)])) { const s = three(base.shots[id], mine.shots[id], theirs.shots[id]); if (s) shots[id] = s }
  for (const id of new Set([...M.keys(), ...T.keys()])) { const c = three(B.get(id), M.get(id), T.get(id)); if (c) comments.push(c) }
  return { ...theirs, ...mine, shots, comments: comments.sort((a, b) => a.t - b.t) }
}
