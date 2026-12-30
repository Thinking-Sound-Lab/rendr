// Light: sunrise, fires that light what is near them, glow in the air. Everything here is brighter than white on purpose: the camera turns that into glow.
import { THREE, TIME, canvas, seeded, solid, paint, bevel } from './base.js'
const V = THREE, az = (a, e) => [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)], deg = Math.PI / 180
/** Sunrise. The light falls a little steeper than the sun is painted, so the ground isn't all shade. */
export const DAWN = {
  sun: [9, 8.6, 3.4], disc: az(13 * deg, 21 * deg), sunCol: '#ffb050', sunI: 6.2, skyCol: '#5672ff', skyI: 1.0, fill: ['#4058ff', '#7a4430', 0.42], fog: ['#f08a4c', 40, 330],
  skyLook: { top: '#0a2f9e', mid: '#1f66ea', low: '#7fb0ff', warm: '#ff8f36', cloud: '#ffe6cc', shade: '#7f74cf', glow: 1, cover: 0.55 },
}
const soft = (stops, n = 256) => { const t = new V.CanvasTexture(canvas(n, n, (c) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [a, v] of stops) g.addColorStop(a, `rgba(255,255,255,${v})`); c.fillStyle = g; c.fillRect(0, 0, n, n) })); return t }
let HALO, FLAME
const halo = () => (HALO ??= soft([[0, 1], [0.12, 0.5], [0.3, 0.2], [0.6, 0.05], [1, 0]]))
const flame = () => (FLAME ??= new V.CanvasTexture(canvas(256, 384, (c) => { c.filter = 'blur(5px)'; const f = (k, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(128, 366 - 330 * k); c.bezierCurveTo(128 + 26 * k, 366 - 210 * k, 128 + 112 * k, 366 - 140 * k, 128 + 78 * k, 366 - 36 * k); c.quadraticCurveTo(128, 366 + 10 * k, 128 - 78 * k, 366 - 36 * k); c.bezierCurveTo(128 - 108 * k, 366 - 130 * k, 128 - 40 * k, 366 - 190 * k, 128, 366 - 330 * k); c.fill() }; f(1, '#ff5a10'); f(0.74, '#ffa21f'); f(0.46, '#fff0a0') })))
const glowing = (map, col, k, o = {}) => new V.Sprite(new V.SpriteMaterial({ map, color: new V.Color(col).multiplyScalar(k), blending: V.AdditiveBlending, transparent: true, depthWrite: false, fog: false, ...o }))
/** A burning torch, lantern or campfire: flame, halo and the light it throws. */
export class Fire {
  constructor([x, y, z], { size = 0.7, power = 14, reach = 9, wide = 5, col = '#ffa22e', bright = 1, light = true } = {}) {
    Object.assign(this, { size, power, ph: x * 3.1 + z * 1.7, wide, bright }); const g = (this.group = new V.Group()); g.position.set(x, y, z)
    this.f = glowing(flame(), '#ffffff', 1.9, { blending: V.NormalBlending }); this.f.material.map.colorSpace = V.SRGBColorSpace; this.f.center.set(0.5, 0.06); this.h = glowing(halo(), '#ff8a1c', 0.24 * bright); g.add(this.f, this.h); this.h.position.y = size * 0.4; this.h.renderOrder = 1; this.f.renderOrder = 2
    if (light) { this.l = new V.PointLight(col, power, reach, 1.6); this.l.position.y = size * 0.5; g.add(this.l) }
  }
  update(t) { const { ph, size } = this, k = 1 + 0.1 * Math.sin(t * 17 + ph) + 0.07 * Math.sin(t * 29 + ph * 2), b = 1 + 0.12 * Math.sin(t * 21 + ph * 3); this.f.scale.set(size * 0.62 * (2 - k), size * k, 1); this.f.material.rotation = 0.09 * Math.sin(t * 11 + ph); this.h.scale.setScalar(this.wide * (0.95 + 0.05 * b)); if (this.l) this.l.intensity = this.power * b }
}
/** A torch in an iron ring on a wall. n: the way it leans out. */
export const torch = ([x, y, z], [nx, nz] = [0, 1], o) => { const g = new V.Group(), iron = paint('#3a3444', { rough: 0.5, metal: 0.4 }), a = Math.atan2(nx, nz); const s = solid(new V.CylinderGeometry(0.09, 0.05, 0.95, 10), paint('#7a4526', { kind: 'wood', scale: 0.16 }), { rot: [0.42, 0, 0], ink: 0.02 }), r = solid(new V.TorusGeometry(0.12, 0.035, 8, 16), iron, { at: [0, 0.05, 0.02], rot: [Math.PI / 2 + 0.42, 0, 0], ink: 0.012 }), b = solid(new V.BoxGeometry(0.12, 0.12, 0.36), iron, { at: [0, 0, -0.16], ink: 0.012 }), top = solid(new V.CylinderGeometry(0.15, 0.1, 0.2, 12), iron, { at: [0, 0.46, 0.2], rot: [0.42, 0, 0], ink: 0.016 }); g.add(s, r, b, top); g.position.set(x, y, z); g.rotation.y = a; const f = new Fire([x + nx * 0.24, y + 0.52, z + nz * 0.24], o); return { group: new V.Group().add(g, f.group), fires: [f], update: (t) => f.update(t) } }
/** Dust and sparks hanging in the air. box: [x0, x1, y0, y1, z0, z1] */
export class Motes {
  constructor(box, n, { col = '#ffc272', bright = 1.6, size = 0.035, rise = 0.05, seed = 3 } = {}) {
    const r = seeded(seed), g = new V.PlaneGeometry(1, 1); this.box = box; this.rise = rise; this.d = Array.from({ length: n }, () => ({ x: r(), y: r(), z: r(), s: size * (0.5 + r() * r() * 1.8), p: r() * 6.3, v: 0.6 + r() }))
    this.mesh = new V.InstancedMesh(g, new V.MeshBasicMaterial({ map: halo(), color: new V.Color(col).multiplyScalar(bright), blending: V.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), n); this.mesh.frustumCulled = false; this.M = new V.Matrix4(); this.p = new V.Vector3(); this.s = new V.Vector3()
  }
  update(t, q) { const [x0, x1, y0, y1, z0, z1] = this.box, m = (u) => u - Math.floor(u); this.d.forEach((d, i) => { this.p.set(x0 + (x1 - x0) * d.x + 0.25 * Math.sin(t * 0.8 * d.v + d.p), y0 + (y1 - y0) * m(d.y + (t * this.rise * d.v) / (y1 - y0) * 4), z0 + (z1 - z0) * d.z + 0.2 * Math.cos(t * 0.7 * d.v + d.p * 2)); const k = d.s * 4 * (0.65 + 0.35 * Math.sin(t * 5 * d.v + d.p)); this.mesh.setMatrixAt(i, this.M.compose(this.p, q, this.s.setScalar(k))) }); this.mesh.instanceMatrix.needsUpdate = true }
}
/** A shaft of light: a long soft sheet from a to b. */
export function shaft(a, b, w0, w1, { col = '#ffb562', k = 0.22, up = [0, 1, 0] } = {}) {
  const A = new V.Vector3(...a), B = new V.Vector3(...b), U = new V.Vector3(...up), pos = [], uv = []; for (const [P, w, v] of [[A, w0, 0], [B, w1, 1]]) for (const s of [-1, 1]) { const q = P.clone().addScaledVector(U, (s * w) / 2); pos.push(q.x, q.y, q.z); uv.push((s + 1) / 2, v) }
  const g = new V.BufferGeometry(); g.setAttribute('position', new V.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new V.Float32BufferAttribute(uv, 2)); g.setIndex([0, 1, 2, 1, 3, 2])
  const m = new V.ShaderMaterial({ side: V.DoubleSide, transparent: true, depthWrite: false, blending: V.AdditiveBlending, uniforms: { c: { value: new V.Color(col).multiplyScalar(k) }, uT: TIME }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float uT; void main(){ float e = sin(3.1416 * u.x); float s = 0.75 + 0.25 * sin(u.x * 23.0 + uT * 0.7) * sin(u.x * 11.0 - uT * 0.4); gl_FragColor = vec4(c * e * e * s * (1.0 - u.y) * smoothstep(0.0, 0.08, u.y), 1.0); }' })
  const o = new V.Mesh(g, m); o.frustumCulled = false; return o
}
