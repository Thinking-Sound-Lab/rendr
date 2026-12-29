// The camera never stands. In a scene it circles slowly round what it looks at, or cuts (shots.js); between two scenes it travels: it is already moving
// when one picture melts into the next, and arrives with the same speed in the same direction. One trip takes 1.0-1.3 s and moves 3-6 % of the picture's width a frame at its fastest
// (2.5-5 % on the reference Shorts): about 10 degrees of pan in half a second. Faster than that it is a whip, and feels like a cut.
import { THREE } from './base.js'
const rad = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), cl = (x) => Math.min(1, Math.max(0, x)), V = () => new THREE.Vector3()
/** Round what the lens is focused on: turn in degrees (minus: the background runs to the left), push: 0.9 is 10 % closer, lift in units. */
export function orbit(k, { turn = 0, push = 1, lift = 0, reach = k.focus }) {
  const f = V().set(0, 0, -1).applyQuaternion(k.q), P = k.p.clone().addScaledVector(f, reach), R = new THREE.Quaternion().setFromAxisAngle(UP, turn * rad)
  k.p.sub(P).applyQuaternion(R).multiplyScalar(push).add(P); k.p.y += lift; k.q.premultiply(R); if (lift) k.q.multiply(new THREE.Quaternion().setFromAxisAngle(V().set(1, 0, 0), -Math.atan(lift / reach))); k.focus *= push; return k
}
/** The camera itself turns (pan: degrees to the right, tilt: degrees up) and goes (x right, y up, z forward). */
export function step(k, { pan = 0, tilt = 0, x = 0, y = 0, z = 0 }, f) {
  k.p.add(V().set(x * f, y * f, -z * f).applyQuaternion(k.q)); k.q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, -pan * f * rad)).multiply(new THREE.Quaternion().setFromAxisAngle(V().set(1, 0, 0), tilt * f * rad)); return k
}
/** How far a trip has gone: 0 at rest, 1 where the pictures change, then on at the same speed. */
export const leave = (u, e = 2) => (u <= 0 ? 0 : u < 1 ? u ** e : 1 + e * (u - 1)), arrive = (u, e = 2) => leave(1 - u, e)
/** starts, trips: trips[i] leads from part i to part i + 1 at time `at`: {at, out: seconds of leaving, in: seconds of arriving, melt: half of the time both are seen, by: what the camera does, into: the same for the other side}.
 *  drifts[i]: {from, to: [turn, push, lift] at the first and the last moment of part i}. */
export class Journey {
  constructor({ trips, drifts, start, end }) { this.trips = trips.map((q) => ({ out: 0.5, in: 0.75, melt: 0.133, ...q })); this.drifts = drifts; this.at = [start, ...trips.map((q) => q.at), end] }
  move(k, t, part) {
    const d = this.drifts[part]; if (d) { const [a, b] = d.span || [this.at[part], this.at[part + 1]], u = (t - a) / (b - a), m = (i, z) => { const p = d.from[i] ?? z, q = d.to[i] ?? z; return p + (q - p) * u }; orbit(k, { turn: m(0, 0), push: m(1, 1), lift: m(2, 0), reach: d.reach }) }
    const o = this.trips[part], n = this.trips[part - 1]; if (o?.by) step(k, o.by, leave((t - o.at + o.out) / o.out)); if (n?.by || n?.into) { const by = n.into || n.by, s = n.into ? 1 : n.in / n.out; step(k, by, -s * arrive((t - n.at) / n.in)) } return k
  }
  /** At this moment: which part is seen, or which two and how much of the second. */
  seen(t) { for (let i = 0; i < this.trips.length; i++) { const q = this.trips[i], u = (t - q.at + q.melt) / (2 * q.melt || 1); if (q.melt && u > 0.001 && u < 0.999) return [i, i + 1, u * u * (3 - 2 * u)] } let p = 0; for (const q of this.trips) if (t > q.at - 0.001) p++; return [p] }
}
