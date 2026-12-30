// Things that fly, splash, smoke and glitter. Each has .group or .mesh to put in the scene and update(t) with t in seconds of the film; the same on every run.
import { THREE, inkMaterial, many, marksOf, noise2, paint, seeded, smooth, solid, texture } from './base.js'
import { spot } from './mood.js'
const V = THREE, G = 13, cl = (x) => Math.min(1, Math.max(0, x))
const lumpy = (seed, k = 0.4) => { const g = new V.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 - k / 2 + k * noise2(x * 1.6 + seed, y * 1.6 + z * 1.2 + seed * 2, 3); p.setXYZ(i, x * q, y * q, z * q) } g.computeVertexNormals(); return g }
/** Cartoon clouds: round puffs with an ink edge that swell and shrink. puffs: {t, life, p: [x, y, z], v: [x, y, z], s, c}. loop: start again after so many seconds. */
export class Puffs {
  constructor(list, { loop = 0, ink = 0.03, keep = 0.55 } = {}) { this.d = list; this.loop = loop; this.mesh = many(lumpy(3, 0.5), paint('#ffffff', { strength: 0.35, keep }), list.map((d) => ({ p: d.p, c: d.c || '#efe2cf' })), { ink }); this.M = new V.Matrix4(); this.q = new V.Quaternion(); this.e = new V.Euler(); this.a = new V.Vector3(); this.b = new V.Vector3() }
  update(t) { this.d.forEach((d, i) => { let u = t - d.t; if (this.loop) u = ((u % this.loop) + this.loop) % this.loop; const k = u / d.life, on = k > 0 && k < 1, s = on ? d.s * Math.min(1, 0.35 + Math.pow(k, 0.45)) * (1 - Math.max(0, (k - 0.45) / 0.55) ** 2) : 0, drag = (1 - Math.exp(-2.4 * Math.max(0, u))) / 2.4; this.mesh.setMatrixAt(i, this.M.compose(this.a.set(d.p[0] + d.v[0] * drag, d.p[1] + (d.rise ? d.v[1] * u : d.v[1] * drag), d.p[2] + d.v[2] * drag), this.q.setFromEuler(this.e.set(i, i * 2 + u * 0.5, i * 3)), this.b.set(s, s * 0.92, s))) }); this.mesh.instanceMatrix.needsUpdate = true }
}
/** A boulder flies in and knocks out every stone near where it lands. stones: {mesh, list} of a Masonry: `const m = new Masonry(); ...; const wall = m.build(mat)`, then {mesh: wall.children[0], list: m.list}. */
export class Smash {
  constructor(stones, { t, at, from, fly = 1.0, R = 2.3, out = [-1, 0, 0] }) {
    Object.assign(this, { t, at, from, fly, stones }); const r = seeded(31), A = new V.Vector3(...at); this.hit = []; this.M = new V.Matrix4(); this.p = new V.Vector3(); this.q = new V.Quaternion(); this.e = new V.Euler(); this.s = new V.Vector3()
    stones.list.forEach((d, i) => { const p = new V.Vector3(...d.p), k = p.distanceTo(A) / R; if (k > 0.75 + r() * 0.35 || p.y < at[1] - 1.5) return; const w = 1.15 - k; this.hit.push({ i, d, v: [out[0] * (2 + r() * 6) * w + (r() - 0.35) * 5, (3 + r() * 6) * w + 1.5, out[2] * 4 * w + (p.z - at[2]) * 1.6 + (r() - 0.5) * 3], w: [(r() - 0.5) * 16, (r() - 0.5) * 16, (r() - 0.5) * 16], dt: k * 0.05 }) })
    this.group = new V.Group(); this.ball = solid(lumpy(12, 0.35), paint('#8c8290', { strength: 0.9 }), { ink: 0.04 }); this.ball.scale.setScalar(0.75); this.group.add(this.ball)
    const c = ['#f3e3c8', '#e2c9a8', '#fff4e0', '#cfb596']; this.dust = new Puffs(Array.from({ length: 34 }, (_, i) => { const a = r() * 6.283, k = 2 + r() * 7; return { t: t + r() * 0.05, life: 0.7 + r() * 0.8, p: [at[0] + 0.6, at[1] - 0.3 + r() * 0.8, at[2] + (r() - 0.5) * 2.2], v: [1 + r() * 4.5, Math.abs(Math.sin(a)) * k * 0.8 + 0.6, Math.cos(a) * k], s: 0.45 + r() * 0.85, c: c[i % 4] } })); this.group.add(this.dust.mesh)
  }
  update(t) {
    const u = t - this.t + this.fly, k = u / this.fly, { from: a, at: b } = this; this.ball.visible = k > 0 && k < 1.02; if (this.ball.visible) { const vy = (b[1] - a[1] + 0.5 * G * this.fly ** 2) / this.fly; this.ball.position.set(a[0] + (b[0] - a[0]) * k, a[1] + vy * u - 0.5 * G * u * u, a[2] + (b[2] - a[2]) * k); this.ball.rotation.set(u * 5, u * 3, 0) }
    for (const h of this.hit) { const w = Math.max(0, t - this.t - h.dt), d = h.d; this.e.set(...(d.r || [0, 0, 0])); if (d.q) this.q.copy(d.q); else this.q.setFromEuler(this.e); if (w > 0) { this.q.multiply(new V.Quaternion().setFromEuler(new V.Euler(h.w[0] * w, h.w[1] * w, h.w[2] * w))) } this.p.set(d.p[0] + h.v[0] * w, d.p[1] + h.v[1] * w - 0.5 * G * w * w, d.p[2] + h.v[2] * w); this.stones.mesh.setMatrixAt(h.i, this.M.compose(this.p, this.q, this.s.set(...(d.s || [1, 1, 1])))) } this.stones.mesh.instanceMatrix.needsUpdate = true; this.dust.update(t)
  }
}
/** Sparks that shower from one point. from(t): the point; t0, t1: from when to when; n: how many; dir: the main way they fly; wide: how far apart. */
export class Sparks {
  constructor({ t0, t1, n = 420, from, dir = [0, 0.5, 1], wide = 0.5, v = [3, 7.5], life = [0.25, 0.6], g = 7, seed = 5, floor = -9 }) {
    const r = seeded(seed), D = new V.Vector3(...dir).normalize(); Object.assign(this, { from, g, floor }); this.d = Array.from({ length: n }, (_, i) => { const b = t0 + ((t1 - t0) * (i + r())) / n, a = D.clone().add(new V.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(2 * wide)).normalize().multiplyScalar(v[0] + (v[1] - v[0]) * r() ** 1.6); return { b, v: a, life: life[0] + (life[1] - life[0]) * r(), s: 0.012 + r() ** 3 * 0.022, k: 0.6 + r() * 0.8, p: from(b) } })
    this.mesh = new V.InstancedMesh(new V.BoxGeometry(1, 1, 1), new V.MeshBasicMaterial({ color: '#ffffff', blending: V.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), n); this.mesh.frustumCulled = false; this.mesh.setColorAt(0, new V.Color(1, 1, 1)); this.M = new V.Matrix4(); this.q = new V.Quaternion(); this.a = new V.Vector3(); this.b = new V.Vector3(); this.s = new V.Vector3(); this.Y = new V.Vector3(0, 1, 0); this.c = new V.Color()
  }
  update(t) { this.d.forEach((d, i) => { const u = t - d.b, on = u > 0 && u < d.life, w = on ? 1 - u / d.life : 0; this.a.set(d.v.x, d.v.y - this.g * u, d.v.z); const L = this.a.length(); this.q.setFromUnitVectors(this.Y, this.b.copy(this.a).normalize()); let y = d.p[1] + d.v.y * u - 0.5 * this.g * u * u; if (y < this.floor) y = this.floor + Math.abs(y - this.floor) * 0.35; this.s.set(d.s * (0.5 + w), 0.035 + L * 0.026, d.s * (0.5 + w)).multiplyScalar(on ? 1 : 0); this.mesh.setMatrixAt(i, this.M.compose(this.b.set(d.p[0] + d.v.x * u, y, d.p[2] + d.v.z * u), this.q, this.s)); this.mesh.setColorAt(i, this.c.setRGB(5.5 * d.k * (0.25 + w), 2.9 * d.k * w * (0.3 + w), 0.75 * d.k * w * w)) }); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true }
}
/** Shadows on a wall, drawn like people and blackened. draw(c): in head widths, feet at (0, 0). */
export class Shadows {
  constructor({ w = 8, h = 6, ppu = 90, col = '#12020a', soft = 5, strength = 0.8 } = {}) { Object.assign(this, { w, h, ppu, col, soft }); const make = () => { const o = document.createElement('canvas'); o.width = w * ppu; o.height = h * ppu; return o }; this.a = make(); this.b = make(); this.map = texture(this.b); this.mesh = new V.Mesh(new V.PlaneGeometry(w, h).translate(0, h / 2, 0), new V.MeshBasicMaterial({ map: this.map, transparent: true, opacity: strength, depthWrite: false, fog: false })) }
  draw(f) { const { a, b, ppu } = this, c = a.getContext('2d'), k = b.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, a.width, a.height); c.setTransform(ppu, 0, 0, ppu, a.width / 2, a.height); f(c); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = this.col; c.fillRect(0, 0, a.width, a.height); c.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, b.width, b.height); k.filter = `blur(${this.soft}px)`; k.drawImage(a, 0, 0); k.filter = 'none'; this.map.needsUpdate = true }
}
/** Gold stays gold in any light: how bright the light is picks the colour, from brown through yellow to a white glint. */
const golden = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float gl = dot(outgoingLight, vec3(0.4, 0.5, 0.1)); vec3 gc = mix(vec3(0.3, 0.09, 0.01), vec3(0.93, 0.43, 0.02), smoothstep(0.03, 0.34, gl)); gc = mix(gc, vec3(1.1, 0.76, 0.12), smoothstep(0.36, 0.85, gl)); outgoingLight = gc + vec3(1.6, 1.25, 0.6) * smoothstep(1.15, 2.3, gl);\n#include <opaque_fragment>`) }; m.customProgramCacheKey = () => 'golden'; return m }
const profile = (R, h) => [[0, h * 0.32], [R * 0.68, h * 0.32], [R * 0.74, h * 0.5], [R * 0.95, h * 0.5], [R, h * 0.3], [R, -h * 0.3], [R * 0.95, -h * 0.5], [R * 0.74, -h * 0.5], [R * 0.68, -h * 0.32], [0, -h * 0.32]].reverse().map((p) => new V.Vector2(...p))
export class Pour {
  /** mouth(t): where coins leave the chest; at: middle of the heap; t0-t1: when coins leave. bursts: several throws instead, [{n, t0, t1, fly: [seconds in the air, at most this much more], loose: how far apart they already are when they leave}] */
  constructor({ n = 320, mouth, at, spread = 0.52, t0, t1, R = 0.115, h = 0.034, floor = 0, sink = 0, bursts = [{ n, t0, t1, fly: [0.58, 0.16] }] } = {}) {
    this.sink = sink; n = bursts.reduce((a, b) => a + b.n, 0)
    const r = seeded(29), gauss = () => Math.sqrt(-2 * Math.log(1 - r() * 0.98)) * Math.cos(r() * 6.283), cell = 0.05, H = new Map(), key = (x, z) => Math.round(x / cell) + ',' + Math.round(z / cell)
    const spots = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j < 6) spots.push([i, j])
    const settle = (x, z, add) => { let m = 0; for (const [i, j] of spots) m = Math.max(m, H.get(key(x + i * cell, z + j * cell)) || 0); if (add) for (const [i, j] of spots) H.set(key(x + i * cell, z + j * cell), m + h * 0.86); return floor + m + h * 0.5 }
    this.coins = []
    for (const { n, t0, t1, fly, loose = 1 } of bursts) for (let i = 0; i < n; i++) {
      const b = t0 + (t1 - t0) * ((i + r() * 2) / n), M = mouth(b), dx = gauss() * spread, dz = gauss() * spread * 0.72, tf = fly[0] + r() * fly[1], hop = r() < 0.55, k = hop ? 0.75 + r() * 0.3 : 1
      const A = [at[0] + dx * k, 0, at[1] + dz * k], B = hop ? [at[0] + dx * (k + 0.28 + r() * 0.2), 0, at[1] + dz * (k + 0.28 + r() * 0.2)] : A; A[1] = settle(A[0], A[2], !hop); if (hop) B[1] = settle(B[0], B[2], true)
      const P = [M[0] + (r() - 0.5) * 0.26 * loose, M[1] + (r() - 0.5) * 0.16 * loose, M[2] + (r() - 0.5) * 0.3 * loose], v = [(A[0] - P[0]) / tf, (A[1] - P[1] + 0.5 * G * tf * tf) / tf, (A[2] - P[2]) / tf], out = Math.hypot(dx, dz) / spread
      const rest = new V.Quaternion().setFromEuler(new V.Euler((r() - 0.5) * (0.4 + out * 0.55) + dz * 0.5, r() * 6.283, (r() - 0.5) * (0.4 + out * 0.55) - dx * 0.5)), axis = new V.Vector3(r() - 0.5, r() * 0.4, r() - 0.5).normalize()
      this.coins.push({ b, P, v, tf, A, B, hop: hop ? 0.12 + r() * 0.12 : 0, up: 0.1 + r() * 0.24, rest, axis, spin: 9 + r() * 14, ph: r() * 6 })
    }
    const g = new V.LatheGeometry(profile(R, h), 22), m = golden(new V.MeshStandardMaterial({ color: '#ffd880', metalness: 0.45, roughness: 0.3, envMapIntensity: 0.7, emissive: '#ffb000', emissiveIntensity: 0.1 }))
    this.mesh = new V.InstancedMesh(g, m, n); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; const ink = new V.InstancedMesh(smooth(g), inkMaterial(0.016), n); ink.instanceMatrix = this.mesh.instanceMatrix; ink.frustumCulled = false; this.mesh.add(ink)
    this.M = new V.Matrix4(); this.q = new V.Quaternion(); this.p = new V.Vector3(); this.s = new V.Vector3()
  }
  update(t) {
    this.coins.forEach((c, i) => {
      const u = t - c.b, { p, q, s } = this; s.setScalar(u < 0 ? 0 : 1)
      if (u < c.tf) { const w = Math.max(0, u); p.set(c.P[0] + c.v[0] * w, c.P[1] + c.v[1] * w - 0.5 * G * w * w, c.P[2] + c.v[2] * w); q.setFromAxisAngle(c.axis, c.ph + c.spin * w) }
      else if (u < c.tf + c.hop) { const k = (u - c.tf) / c.hop; p.set(c.A[0] + (c.B[0] - c.A[0]) * k, c.A[1] + (c.B[1] - c.A[1]) * k + 4 * c.up * k * (1 - k), c.A[2] + (c.B[2] - c.A[2]) * k); q.setFromAxisAngle(c.axis, c.ph + c.spin * c.tf).slerp(c.rest, k * k) }
      else { p.set(...c.B); q.copy(c.rest); p.y -= this.sink * Math.min(1, (u - c.tf) / 0.9) }
      this.mesh.setMatrixAt(i, this.M.compose(p, q, s))
    }); this.mesh.instanceMatrix.needsUpdate = true
  }
}
/** Farm mud: grey-brown and gritty in any light, from nearly black in the holes to a dull wet shine. prints: hoof prints, [x, z, turn]. */
const muddy = ({ prints = [], grit = 0.9, wet = 1, ...o } = {}) => { const m = new V.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.46, metalness: 0, envMapIntensity: 0.35, ...o }), n = prints.length; m.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { uMk: { value: marksOf('dirt') }, uGrit: { value: grit }, uWet: { value: wet }, uPr: { value: prints.map((p) => new V.Vector3(...p)) } })
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMw;').replace('#include <fog_vertex>', `#include <fog_vertex>
    vec4 mw = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      mw = instanceMatrix * mw;
    #endif
    vMw = (modelMatrix * mw).xyz;`)
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vMw; uniform sampler2D uMk; uniform float uGrit, uWet; ${n ? `uniform vec3 uPr[${n}];` : ''}`).replace('#include <opaque_fragment>', `float g1 = texture2D(uMk, vMw.xz * 0.42 + vMw.y * 0.3).r, g2 = texture2D(uMk, vMw.zx * 1.15 + 0.37).r; float gl = 1.3 * dot(outgoingLight, vec3(0.35, 0.5, 0.15)) * mix(1.0, (g1 * 2.0) * (0.45 + g2 * 1.1), uGrit);
    vec3 gc = mix(vec3(0.014, 0.006, 0.003), vec3(0.072, 0.034, 0.015), smoothstep(0.0, 0.1, gl)); gc = mix(gc, vec3(0.17, 0.09, 0.043), smoothstep(0.09, 0.26, gl)); gc = mix(gc, vec3(0.33, 0.2, 0.105), smoothstep(0.26, 0.62, gl));
    ${n ? `for (int i = 0; i < ${n}; i++) { vec2 d = vMw.xz - uPr[i].xy; float c0 = cos(uPr[i].z), s0 = sin(uPr[i].z); vec2 q = vec2(d.x * c0 + d.y * s0, -d.x * s0 + d.y * c0); if (dot(q, q) < 0.09) { float e = 9.0; for (int k = -1; k <= 1; k += 2) { float w = 0.031 * (1.15 - q.x * 4.2); e = min(e, length(vec2((q.x + float(k) * 0.012) / 0.082, (q.y - float(k) * 0.039) / max(w, 0.009)))); } gc = mix(gc, vec3(0.022, 0.01, 0.005), 0.8 * smoothstep(1.12, 0.8, e)); gc *= 1.0 + 0.12 * smoothstep(0.35, 0.0, abs(e - 1.4)); } }` : ''}
    outgoingLight = gc + vec3(0.6, 0.55, 0.5) * smoothstep(0.8, 1.3, gl) * uWet;
    #include <opaque_fragment>`) }; m.customProgramCacheKey = () => 'mud' + n; return m }
const lump = (seed, k = 0.42) => { const g = new V.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 - k / 2 + k * noise2(x * 1.7 + seed, y * 1.7 + z * 1.3 + seed * 2, 3); p.setXYZ(i, x * q, y * q, z * q) } const h = smooth(g); h.setAttribute('uv', new V.Float32BufferAttribute(new Float32Array(h.attributes.position.count * 2), 2)); return h }
const wetness = (water, o) => (water ? new V.MeshStandardMaterial({ color: water, roughness: 0.18, emissive: water, emissiveIntensity: 0.25, ...o }) : muddy({ grit: 0.6, ...o }))
/** Drops of mud thrown up at given moments. hits: {t, x, z, n, v}; y: the ground; water: a colour ('#bfe6f8') makes it water. */
export class Splash {
  constructor(hits, { y = -0.05, water } = {}) {
    const r = seeded(61); this.y = y; this.d = hits.flatMap(({ t, x, z, n, v = 3 }) => Array.from({ length: n }, () => { const a = r() * 6.283, k = v * (0.45 + r() * 0.75); return { t: t + r() * 0.03, x: x + Math.cos(a) * (n > 20 ? 0.36 : 0.12), z: z + Math.sin(a) * (n > 20 ? 0.33 : 0.1), vx: Math.cos(a) * k * 0.42, vz: Math.sin(a) * k * 0.4, vy: k * (0.9 + r() * 0.5), s: 0.018 + r() ** 3 * 0.075 } }))
    this.mesh = new V.InstancedMesh(lump(5), wetness(water), this.d.length); this.mesh.castShadow = true; this.mesh.frustumCulled = false; const ink = new V.InstancedMesh(smooth(this.mesh.geometry), inkMaterial(0.016), this.d.length); ink.instanceMatrix = this.mesh.instanceMatrix; ink.frustumCulled = false; this.mesh.add(ink); this.M = new V.Matrix4(); this.q = new V.Quaternion(); this.a = new V.Vector3(); this.b = new V.Vector3(); this.Y = new V.Vector3(0, 1, 0)
  }
  update(t) { this.d.forEach((d, i) => { const u = t - d.t, y = this.y + d.vy * u - 0.5 * G * u * u, on = u > 0 && y > this.y - 0.05, vy = d.vy - G * u; this.a.set(d.vx, vy, d.vz); const k = 1 + this.a.length() * 0.11; this.q.setFromUnitVectors(this.Y, this.a.normalize()); this.mesh.setMatrixAt(i, this.M.compose(this.a.set(d.x + d.vx * u, y, d.z + d.vz * u), this.q, this.b.set(d.s / Math.sqrt(k), d.s * k, d.s / Math.sqrt(k)).multiplyScalar(on ? 1 : 0))) }); this.mesh.instanceMatrix.needsUpdate = true }
}
/** The crown that stands up for a moment where something heavy lands in the mud, or in water. */
export class Crown {
  constructor({ t, x, z, y = -0.05, R = 0.9, H = 0.62, life = 0.42, water }) {
    Object.assign(this, { t, x, z, y, R, H, life }); const N = (this.N = 72), P = (this.P = 13), idx = [], r = seeded(14); for (let j = 0; j < P - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + ((i + 1) % N); idx.push(a, a + N, b, b, a + N, b + N) }
    const g = (this.g = new V.BufferGeometry()); g.setAttribute('position', new V.BufferAttribute(new Float32Array(N * P * 3), 3)); g.setAttribute('normal', new V.BufferAttribute(new Float32Array(N * P * 3), 3)); g.setIndex(idx); const n = 13, tall = Array.from({ length: n }, () => 0.35 + r() * 0.85), off = Array.from({ length: n }, () => (r() - 0.5) * 0.3)
    this.spike = Array.from({ length: N }, (_, i) => { let s = 0; for (let k = 0; k < n; k++) { const c = (k + 0.5 + off[k]) / n; let d = Math.abs(i / N - c); d = Math.min(d, 1 - d) * n; s = Math.max(s, tall[k] * Math.max(0, 1 - (d * 1.9) ** 2)) } return s })
    this.mesh = new V.Mesh(g, wetness(water, { side: V.DoubleSide })); this.mesh.add(new V.Mesh(g, inkMaterial(0.022))); this.mesh.castShadow = true; this.mesh.frustumCulled = this.mesh.children[0].frustumCulled = false; this.mesh.position.set(x, y, z)
  }
  update(t) {
    const u = (t - this.t) / this.life, on = u > 0 && u < 1; this.mesh.visible = on; if (!on) return; const { N, P } = this, p = this.g.attributes.position, up = Math.sin(Math.PI * Math.min(1, Math.pow(u, 0.62))) , R = this.R * (0.3 + 0.7 * Math.pow(u, 0.5)), half = (P - 1) / 2
    for (let j = 0; j < P; j++) { const inn = j > half, v = 1 - Math.abs(j - half) / half; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, tip = this.spike[i], h = this.H * up * (0.42 * Math.min(1, v * 1.25) + 0.75 * tip * Math.pow(v, 2.2)), th = (0.1 * (1 - v) + 0.035) * (0.5 + 0.5 * up), q = R * (0.8 + 0.34 * v * v * (0.6 + tip)) + (inn ? -th : th) * (1 - 0.6 * v); p.setXYZ(j * N + i, Math.cos(a) * q, h - 0.03, Math.sin(a) * q * 0.94) } }
    p.needsUpdate = true; this.g.computeVertexNormals()
  }
}
/** A wallow: thick lumpy mud, dirty water standing in the low places, clods, stones, straw, hoof prints and bubbles; rings run out from every hit (hits: {t, x, z, k: how strong}). prints: [x, z, turn]. Leave a hole for it: floor({ hole: { x, z, rx, rz } }). Look at it from above (el 12 or more), or it doesn't read as mud. */
export class Mud {
  constructor({ x, z, rx, rz }, hits, { y = -0.05, prints = [], water = -0.028 } = {}) {
    Object.assign(this, { x, z, y, hits }); const g = (this.g = new V.PlaneGeometry(rx * 2.4, rz * 2.4, 250, 230).rotateX(-Math.PI / 2)), p = g.attributes.position, n = p.count, b = (this.base = new Float32Array(n)), r = seeded(23)
    const high = (this.high = (X, Z) => { let h = 0.17 * (noise2(X * 1.25 + 3, Z * 1.4, 3) - 0.43) + 0.05 * (noise2(X * 5.5, Z * 5.5 + 4, 3) - 0.45); for (const [a, q, t] of prints) { const dx = X - a, dz = Z - q, d = Math.hypot(dx, dz); if (d < 0.4) h += 0.02 * Math.exp(-((d - 0.125) ** 2) * 420) - 0.022 * Math.exp(-d * d * 170) + Math.max(0, 0.02 - h) * Math.exp(-d * d * 40) } return h })
    for (let i = 0; i < n; i++) b[i] = high(p.getX(i) + x, p.getZ(i) + z); this.mesh = new V.Mesh(g, muddy({ prints })); this.mesh.position.set(x, y, z); this.mesh.receiveShadow = true
    this.wg = new V.PlaneGeometry(rx * 2.2, rz * 2.2, 110, 100).rotateX(-Math.PI / 2); this.wy = water; const wm = new V.MeshStandardMaterial({ color: '#9a9088', metalness: 0.6, roughness: 0.12, envMapIntensity: 0.9 }); wm.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float gl = dot(outgoingLight, vec3(0.3, 0.45, 0.25)); vec3 gc = mix(vec3(0.03, 0.022, 0.02), vec3(0.13, 0.15, 0.2), smoothstep(0.02, 0.2, gl)); gc = mix(gc, vec3(0.42, 0.52, 0.68), smoothstep(0.2, 0.75, gl)); outgoingLight = gc + vec3(0.5, 0.42, 0.3) * smoothstep(0.9, 1.5, gl);\n#include <opaque_fragment>`) }; wm.customProgramCacheKey = () => 'dirty water'; this.pool = new V.Mesh(this.wg, wm); this.pool.position.set(x, y, z); this.pool.receiveShadow = true
    const round = (n, lo, hi, f) => Array.from({ length: n }, () => { const a = r() * 6.283, d = lo + (hi - lo) * Math.sqrt(r()), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d * 0.95; return f(X, Z, y + high(X, Z)) }), list = []
    round(150, 0.55, 2.5, (X, Z, Y) => { const s = 0.025 + r() * r() * 0.085; list.push({ p: [X, Y + s * 0.15, Z], s: [s * (1 + r() * 0.5), s * 0.72, s], r: [r(), r() * 6, r()] }) }); const clods = new V.InstancedMesh(lump(9, 0.6), muddy({ grit: 0.8 }), 1), M = new V.Matrix4(), e = new V.Euler(), q = new V.Quaternion()
    const put = (geo, mat, L, ink) => { const o = new V.InstancedMesh(geo, mat, L.length); L.forEach((d, i) => { o.setMatrixAt(i, M.compose(new V.Vector3(...d.p), q.setFromEuler(e.set(...d.r)), new V.Vector3(...d.s))); if (d.c) o.setColorAt(i, new V.Color(d.c)) }); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (ink) { const h = new V.InstancedMesh(smooth(geo), inkMaterial(ink), L.length); h.instanceMatrix = o.instanceMatrix; h.frustumCulled = false; o.add(h) } return o }
    const stones = [], straw = []; round(34, 0.9, 2.6, (X, Z, Y) => { const s = 0.035 + r() * 0.06; stones.push({ p: [X, Y + s * 0.1, Z], s: [s * 1.4, s * 0.55, s], r: [0, r() * 6, 0], c: ['#8d8276', '#76706f', '#9c8a70'][Math.floor(r() * 3)] }) }); round(80, 0.6, 2.6, (X, Z, Y) => { straw.push({ p: [X, Y + 0.02, Z], s: [0.014, 0.014, 0.12 + r() * 0.2], r: [(r() - 0.5) * 0.5, r() * 6, 0], c: ['#d8b25a', '#b98f3e', '#e8cc80'][Math.floor(r() * 3)] }) })
    // bubbles that swell and burst
    this.bub = round(22, 0.8, 2.1, (X, Z, Y) => ({ x: X, y: Math.max(Y, y + water), z: Z, s: 0.03 + r() * r() * 0.06, p: r() * 3, v: 0.8 + r() * 0.8 })); this.bm = put(new V.SphereGeometry(1, 18, 12), muddy({ roughness: 0.25, grit: 0.2 }), this.bub.map(() => ({ p: [0, 0, 0], s: [1, 1, 1], r: [0, 0, 0] })), 0.012)
    this.group = new V.Group().add(this.mesh, this.pool, this.bm, put(clods.geometry, clods.material, list, 0.011), put(lump(3, 0.5), paint('#ffffff', { strength: 0.8, keep: 0.75 }), stones, 0.012), put(new V.BoxGeometry(1, 1, 1), paint('#ffffff', { strength: 0.3 }), straw, 0.006)); this.M = M
  }
  update(t) {
    const live = this.hits.filter((h) => t > h.t && t < h.t + 1.4), ring = (x, z) => { let y = 0; for (const h of live) { const u = t - h.t, d = Math.hypot(x - h.x, z - h.z), f = d - 0.2 - u * 1.5; if (f > -0.9 && f < 0.5) y += (h.k ?? 0.05) * Math.exp(-f * f * 30) * Math.cos(f * 14) * Math.exp(-u * 2.6) } return y }
    for (const [g, base] of [[this.g, 0], [this.wg, 1]]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + this.x, z = p.getZ(i) + this.z; p.setY(i, base ? this.wy + ring(x, z) * 0.8 + 0.0022 * Math.sin(x * 9 + t * 3) * Math.sin(z * 11 - t * 2.4) : this.base[i] + ring(x, z)) } p.needsUpdate = true; g.computeVertexNormals() }
    this.bub.forEach((b, i) => { const u = (t * b.v + b.p) % 1.4, s = b.s * (u < 1.1 ? Math.min(1, u / 0.5) : 0) + 1e-5; this.bm.setMatrixAt(i, this.M.makeScale(s, s * 0.72, s).setPosition(b.x, b.y, b.z)) }); this.bm.instanceMatrix.needsUpdate = true
  }
}
/** Soft sheets of mist that drift over the ground. list: [x, y, z, size]. */
export class Mist {
  constructor(list, { col = '#ffd2b4', k = 0.32 } = {}) { this.group = new V.Group(); const m = spot([[0, 0.55], [0.35, 0.3], [0.7, 0.08], [1, 0]]); this.d = list.map(([x, y, z, s], i) => { const o = new V.Sprite(new V.SpriteMaterial({ map: m, color: new V.Color(col), opacity: k, transparent: true, depthWrite: false, fog: false })); o.position.set(x, y, z); o.scale.set(s * 2.2, s, 1); this.group.add(o); return { o, z, i } }) }
  update(t) { for (const { o, z, i } of this.d) o.position.z = z + 0.35 * Math.sin(t * 0.7 + i * 1.7) }
}
/** What can't be seen inside a gate: a sheet of shadow. */
export const shade = (w, h, col = '#0d0814') => new V.Mesh(new V.PlaneGeometry(w, h), new V.MeshBasicMaterial({ color: col, fog: false, side: V.DoubleSide }))
/** Coins thrown up into the lens. from: [x, y, z] where they leave; to: [x, y, z] of the lens. like: a Pour, whose coins these are. */
export class Fling {
  constructor(like, { n = 90, t, from, to, last = 0.34 }) {
    const r = seeded(41); Object.assign(this, { t }); const g = like.mesh.geometry; this.mesh = new V.InstancedMesh(g, like.mesh.material, n); this.mesh.frustumCulled = false; const ink = new V.InstancedMesh(smooth(g), inkMaterial(0.016), n); ink.instanceMatrix = this.mesh.instanceMatrix; ink.frustumCulled = false; this.mesh.add(ink)
    this.d = Array.from({ length: n }, (_, i) => { const a = new V.Vector3(...from).add(new V.Vector3((r() - 0.5) * 0.9, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3)), b = new V.Vector3(...to).add(new V.Vector3((r() - 0.5) * 2.3, (r() - 0.35) * 3.2, -0.3 - r() * 2.1)); return { a, b, d: r() * 0.12, f: last * (0.75 + r() * 0.5), ax: new V.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: 5 + r() * 8, p: r() * 6, s: 1 + r() * 0.7 } }); this.M = new V.Matrix4(); this.q = new V.Quaternion(); this.p = new V.Vector3(); this.s = new V.Vector3()
  }
  update(t) { this.d.forEach((d, i) => { const u = (t - this.t - d.d) / d.f; this.p.lerpVectors(d.a, d.b, Math.max(0, u)); this.p.y += 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))); this.mesh.setMatrixAt(i, this.M.compose(this.p, this.q.setFromAxisAngle(d.ax, d.p + d.w * Math.max(0, u) * d.f), this.s.setScalar(u > 0 ? d.s : 0))) }); this.mesh.instanceMatrix.needsUpdate = true }
}
