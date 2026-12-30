// The 3D world's building kit: painted materials, ink outlines, stone walls, grass, sky. One unit is one head width, y is up.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
export { THREE, mergeGeometries, mergeVertices }
export const INK3 = '#1b1016'

/** The same "random" numbers on every run, so a frame can be drawn again exactly. */
export const seeded = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
export const TIME = { value: 0 }
export const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c }
export const texture = (cv, { repeat = false, color = true } = {}) => { const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t }

/** Brush marks, pits and scratches around middle grey; every painted surface is multiplied by one of these in world space. */
function marks(kind, seed) {
  const r = seeded(seed), N = 1024
  return texture(canvas(N, N, (c) => {
    c.fillStyle = 'rgb(128,128,128)'; c.fillRect(0, 0, N, N)
    const wrap = (x, y, f) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { c.save(); c.translate(x + dx, y + dy); f(); c.restore() } }
    const each = (n, f) => { for (let i = 0; i < n; i++) { const x = r() * N, y = r() * N, a = r(), b = r(), d = r(); wrap(x, y, () => f(a, b, d)) } }
    each(130, (a, b, d) => { const R = 40 + b * 130, g = c.createRadialGradient(0, 0, 0, 0, 0, R), v = a > 0.5 ? 255 : 0; g.addColorStop(0, `rgba(${v},${v},${v},${0.05 + d * 0.08})`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(-R, -R, R * 2, R * 2) })
    if (kind === 'stone') {
      each(900, (a, b, d) => { c.fillStyle = a > 0.45 ? `rgba(0,0,0,${0.1 + b * 0.16})` : `rgba(255,255,255,${0.1 + b * 0.16})`; c.beginPath(); c.ellipse(0, 0, 1.5 + d * 6, 1 + b * 3, a * 6, 0, 7); c.fill() })
      each(110, (a, b, d) => { c.rotate(a * 0.7 - 0.35); c.strokeStyle = `rgba(20,5,20,${0.2 + b * 0.35})`; c.lineWidth = 1.5 + d * 2; c.lineCap = 'round'; const L = 14 + b * 50; c.beginPath(); c.moveTo(-L, 0); c.quadraticCurveTo(0, 6 * (d - 0.5), L, 5 * (a - 0.5)); c.stroke() })
    }
    if (kind === 'wood') each(700, (a, b, d) => { const L = 60 + b * 300; c.strokeStyle = a > 0.6 ? `rgba(255,240,210,${0.06 + d * 0.13})` : `rgba(25,5,10,${0.08 + d * 0.24})`; c.lineWidth = 1 + d * 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -L); c.bezierCurveTo(7 * (b - 0.5), -L / 3, 9 * (d - 0.5), L / 3, 0, L); c.stroke() })
    if (kind === 'dirt') {
      each(1500, (a, b, d) => { c.fillStyle = a > 0.5 ? `rgba(20,0,0,${0.07 + b * 0.16})` : `rgba(255,235,200,${0.06 + b * 0.16})`; c.beginPath(); c.ellipse(0, 0, 2 + d * 9, 1.5 + b * 5, a * 6, 0, 7); c.fill() })
      each(170, (a, b, d) => { c.rotate(a * 6.3); c.strokeStyle = `rgba(20,0,5,${0.12 + b * 0.2})`; c.lineWidth = 1.5 + d * 2; c.beginPath(); c.moveTo(-22 * b - 6, 0); c.quadraticCurveTo(0, 10 * (d - 0.5), 22 * b + 6, 0); c.stroke() })
    }
  }), { repeat: true, color: false })
}
const MARKS = {}; export const marksOf = (k) => (MARKS[k] ??= marks(k, { stone: 7, wood: 21, dirt: 33 }[k]))

/** A painted surface: flat colour x brush marks laid on in world space (so no two stones match), darker near the ground, violet in the shade. */
export function paint(col, { kind = 'stone', scale = 0.11, strength = 1, rough = 0.92, metal = 0, env = 0.35, ground = null, along = null, keep = 0.3, ...rest } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal, envMapIntensity: env, ...rest })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMarks: { value: marksOf(kind) }, uScale: { value: scale }, uStrength: { value: strength }, uGround: { value: ground ?? 0 }, uGroundOn: { value: ground == null ? 0 : 1 }, uKeep: { value: keep } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn; varying float vRnd;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal; vRnd = 0.0;
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn; vRnd = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        #endif
        vWp = ${along ? along : '(modelMatrix * wq).xyz'}; vWn = ${along ? 'objectNormal' : 'normalize(mat3(modelMatrix) * wn)'};`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn; varying float vRnd; uniform sampler2D uMarks; uniform float uScale, uStrength, uGround, uGroundOn, uKeep;')
      .replace('#include <opaque_fragment>', `{ vec3 lw = vec3(0.3, 0.59, 0.11); outgoingLight = mix(outgoingLight, diffuseColor.rgb * dot(outgoingLight, lw) / max(dot(diffuseColor.rgb, lw), 0.02), uKeep); }\n#include <opaque_fragment>`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tw = pow(abs(vWn), vec3(4.0)); tw /= tw.x + tw.y + tw.z; vec3 wp = vWp * uScale + vRnd * vec3(3.1, 7.7, 5.3);
        float mk = texture2D(uMarks, wp.zy).r * tw.x + texture2D(uMarks, wp.xz).r * tw.y + texture2D(uMarks, wp.xy).r * tw.z;
        diffuseColor.rgb *= mix(1.0, mk * 2.0, uStrength);
        if (uGroundOn > 0.5) { float g = smoothstep(2.6, 0.0, vWp.y - uGround); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.68, 0.72), g * 0.75); }`)
  }
  m.customProgramCacheKey = () => 'paint' + (along || '')
  return m
}

/** Ink outline: the shape once more, a little fatter, inside out and nearly black. The line keeps about the same width on screen. */
const inkMat = {}
export const inkMaterial = (w = 0.03) => (inkMat[w] ??= (() => {
  const m = new THREE.MeshBasicMaterial({ color: INK3, side: THREE.BackSide, fog: true })
  m.onBeforeCompile = (s) => { s.uniforms.uW = { value: w }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uW;').replace('#include <project_vertex>', `
    vec4 mvPosition = vec4(transformed, 1.0); vec3 nn = normal;
    #ifdef USE_INSTANCING
      mat3 im = mat3(instanceMatrix); nn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); nn = im * nn; mvPosition = instanceMatrix * mvPosition;
    #endif
    mvPosition = modelViewMatrix * mvPosition; nn = normalize(normalMatrix * nn);
    mvPosition.xyz += nn * uW * clamp(-mvPosition.z * 0.17, 0.45, 3.2);
    gl_Position = projectionMatrix * mvPosition;`) }
  m.customProgramCacheKey = () => 'ink'; return m
})())
export const smooth = (g) => { const h = g.clone(); for (const k of Object.keys(h.attributes)) if (k !== 'position') h.deleteAttribute(k); const o = mergeVertices(h, 1e-3); o.computeVertexNormals(); return o }

export const solid = (g, mat, { ink = 0.03, at = [0, 0, 0], rot = [0, 0, 0], cast = true, receive = true } = {}) => {
  const o = new THREE.Mesh(g, mat); o.position.set(...at); o.rotation.set(...rot); o.castShadow = cast; o.receiveShadow = receive
  if (ink) o.add(new THREE.Mesh(smooth(g), inkMaterial(ink))); return o
}
/** Many copies of one shape. list: {p, s, r (euler) or q, c (colour)} */
export function many(g, mat, list, { ink = 0.03, cast = true, receive = true } = {}) {
  const o = new THREE.InstancedMesh(g, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), C = new THREE.Color()
  list.forEach((d, i) => { o.setMatrixAt(i, M.compose(p.set(...d.p), d.q || q.setFromEuler(e.set(...(d.r || [0, 0, 0]))), s.set(...(d.s || [1, 1, 1])))); if (d.c) o.setColorAt(i, C.set(d.c)) })
  o.castShadow = cast; o.receiveShadow = receive; o.frustumCulled = false
  if (ink) { const h = new THREE.InstancedMesh(smooth(g), inkMaterial(ink), list.length); h.instanceMatrix = o.instanceMatrix; h.frustumCulled = false; o.add(h) }
  return o
}
/** A box with cut-off edges, 1 x 1 x 1. b: cut as a share of each side (give three for a long box). */
export function bevel(b = 0.08) {
  const [bx, by, bz] = Array.isArray(b) ? b : [b, b, b], pts = []
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push([x * (0.5 - bx), y * (0.5 - by), z * 0.5], [x * (0.5 - bx), y * 0.5, z * (0.5 - bz)], [x * 0.5, y * (0.5 - by), z * (0.5 - bz)])
  const P = (x, y, z, k) => pts[((x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0)) * 3 + k], v = [], c0 = new THREE.Vector3()
  const face = (...q) => { const a = q.map((p) => new THREE.Vector3(...p)), n = a[1].clone().sub(a[0]).cross(a[2].clone().sub(a[0])); const m = a.reduce((s, x) => s.add(x), c0.set(0, 0, 0)).divideScalar(a.length); if (n.dot(m) < 0) a.reverse(); for (let i = 1; i < a.length - 1; i++) for (const x of [a[0], a[i], a[i + 1]]) v.push(x.x, x.y, x.z) }
  for (const s of [-1, 1]) { face(P(-1, -1, s, 0), P(1, -1, s, 0), P(1, 1, s, 0), P(-1, 1, s, 0)); face(P(-1, s, -1, 1), P(1, s, -1, 1), P(1, s, 1, 1), P(-1, s, 1, 1)); face(P(s, -1, -1, 2), P(s, 1, -1, 2), P(s, 1, 1, 2), P(s, -1, 1, 2)) }
  for (const a of [-1, 1]) for (const d of [-1, 1]) { face(P(-1, a, d, 0), P(1, a, d, 0), P(1, a, d, 1), P(-1, a, d, 1)); face(P(a, -1, d, 0), P(a, 1, d, 0), P(a, 1, d, 2), P(a, -1, d, 2)); face(P(a, d, -1, 1), P(a, d, 1, 1), P(a, d, 1, 2), P(a, d, -1, 2)) }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face(P(x, y, z, 0), P(x, y, z, 1), P(x, y, z, 2))
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); return g
}

/** Pale stone: the colour comes from the light, gold where the sun is and deep blue in the shade. */
const STONES = ['#a5836e', '#927a86', '#b8946d', '#83749a', '#a37b66', '#c0a078', '#8c7490']
/** Collects stones from every wall and draws them all at once. */
export class Masonry {
  constructor(seed = 5) { this.r = seeded(seed); this.list = []; this.back = [] }
  /** A straight wall: from (x0, z0) to (x1, z1). holes(y): [[from, to], ...] along the wall at that height (doors, windows). */
  wall([x0, z0], [x1, z1], h, { y = 0, thick = 0.9, row = 0.62, wide = [0.85, 1.7], holes = () => [], back = true, out = 0.05 } = {}) {
    const r = this.r, L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(-(z1 - z0), x1 - x0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, rows = Math.round(h / row), rh = h / rows
    for (let j = 0; j < rows; j++) {
      const Y = y + (j + 0.5) * rh, cut = holes(Y).sort((p, q) => p[0] - q[0]), runs = []; let from = 0; for (const [p, q] of cut) { if (p > from) runs.push([from, p]); from = Math.max(from, q) } runs.push([from, L])
      for (const [A, B] of runs) {
        for (let s = A; s < B - 0.05;) {
          let w = wide[0] + r() * (wide[1] - wide[0]); if (s === A && j % 2) w *= 0.55; if (B - (s + w) < 0.45) w = B - s; const m = s + w / 2; s += w
          const k = (r() - 0.5) * out * 2; this.stone([x0 + ux * m - uz * k, Y, z0 + uz * m + ux * k], [w - 0.045, rh - 0.045, thick], a + (r() - 0.5) * 0.012, (r() - 0.5) * 0.012)
        }
        const e0 = A === 0 ? 0.3 : 0.06, e1 = B === L ? 0.3 : 0.06, mid = (A + e0 + B - e1) / 2 // the dark filling stays behind the stones
        if (back && B - A > e0 + e1) this.back.push({ p: [x0 + ux * mid, Y, z0 + uz * mid], s: [B - A - e0 - e1, rh + 0.01, thick - 0.14], r: [0, a, 0] })
      }
    }
  }
  stone(p, s, ry = 0, rz = 0, c) { this.list.push({ p, s, r: [0, ry, rz], c: c || new THREE.Color(STONES[Math.floor(this.r() * STONES.length)]).multiplyScalar(0.88 + this.r() * 0.24) }) }
  /** Teeth on top of a wall. */
  teeth([x0, z0], [x1, z1], y, { w = 1.25, gap = 0.95, h = 1.25, thick = 0.9 } = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(-(z1 - z0), x1 - x0), n = Math.max(1, Math.round((L + gap) / (w + gap))), stepL = (L + gap) / n
    for (let i = 0; i < n; i++) { const m = i * stepL + (stepL - gap) / 2, W = stepL - gap, X = x0 + ((x1 - x0) / L) * m, Z = z0 + ((z1 - z0) / L) * m; this.stone([X, y + h * 0.28, Z], [W - 0.03, h * 0.54, thick], a); this.stone([X, y + h * 0.78, Z], [W - 0.05, h * 0.42, thick], a); this.stone([X, y + h * 1.05, Z], [W + 0.12, 0.15, thick + 0.14], a, 0, '#b8977a') }
  }
  round([x, z], R, h, { y = 0, row = 0.66, n = 13, taper = 0 } = {}) {
    const rows = Math.round(h / row), rh = h / rows
    for (let j = 0; j < rows; j++) { const q = R * (1 - taper * (j / rows)), w = (Math.PI * 2 * q) / n; for (let i = 0; i < n; i++) { const a = ((i + (j % 2) * 0.5 + (this.r() - 0.5) * 0.14) / n) * Math.PI * 2; this.stone([x + Math.cos(a) * (q - 0.3), y + (j + 0.5) * rh, z + Math.sin(a) * (q - 0.3)], [w - 0.02, rh - 0.045, 0.62], -a + Math.PI / 2) } }
    this.back.push({ round: [x, z], R: R - 0.12, h, y })
  }
  /** The ring of wedge stones around a door or window. (cx, cy): middle of the round part; dir: the way the wall runs. */
  arch([cx, cy, cz], R, { n = 11, deep = 1.05, thick = 0.62, ang = 0, legs = 0, wide = 0.62 } = {}) {
    const q = new THREE.Quaternion(), e = new THREE.Euler(), Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang)
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI, d = R + thick / 2, x = Math.cos(a) * d, y = Math.sin(a) * d; q.setFromEuler(e.set(0, 0, a - Math.PI / 2)); this.list.push({ p: [cx + x * Math.cos(ang), cy + y, cz - x * Math.sin(ang)], s: [(Math.PI * d) / n - 0.03, thick * (i === (n - 1) / 2 ? 1.25 : 1), deep], q: Y.clone().multiply(q), c: new THREE.Color('#b8977a').multiplyScalar(0.9 + this.r() * 0.16) }) }
    for (const s of [-1, 1]) for (let j = 0, k = Math.round(legs / 0.7); j < k; j++) { const d = s * (R + wide / 2 + (j % 2) * 0.07), h = legs / k; this.stone([cx + d * Math.cos(ang), cy - (j + 0.5) * h, cz - d * Math.sin(ang)], [wide + (j % 2) * 0.14, h - 0.04, deep], ang, 0, new THREE.Color('#b8977a').multiplyScalar(0.88 + this.r() * 0.18)) }
  }
  build(mat) {
    const g = new THREE.Group(); g.add(many(bevel(0.07), mat, this.list, { ink: 0.016 }))
    const dark = new THREE.MeshStandardMaterial({ color: '#241a24', roughness: 1 })
    for (const b of this.back) if (b.round) { const o = new THREE.Mesh(new THREE.CylinderGeometry(b.R, b.R, b.h, 24), dark); o.position.set(b.round[0], b.y + b.h / 2, b.round[1]); o.castShadow = true; g.add(o) }
    g.add(many(new THREE.BoxGeometry(1, 1, 1), dark, this.back.filter((b) => !b.round), { ink: 0 }))
    return g
  }
}

/** Grass: thousands of bent blades that sway together. spots: [x, y, z, height, tint 0-1] */
export function grass(spots, { root = '#2f7a34', tip = '#a6dc4c', w = 0.055 } = {}) {
  const pos = [], idx = [], K = 4; for (let i = 0; i <= K; i++) { const u = i / K, q = (1 - u) * 0.5 + 0.02; pos.push(-q, u, 0, q, u, 0); if (i < K) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx)
  const r = seeded(91), a = new Float32Array(spots.length * 4), b = new Float32Array(spots.length * 4); spots.forEach(([x, y, z, h, k = r()], i) => { a.set([x, y, z, h], i * 4); b.set([r() * 6.283, 0.25 + r() * 0.5, k, r()], i * 4) })
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = spots.length
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uT: TIME, uRoot: { value: new THREE.Color(root) }, uTip: { value: new THREE.Color(tip) }, uWide: { value: w } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA, aB; uniform float uT, uWide; varying float vU; varying vec2 vK;')
      .replace('#include <begin_vertex>', `float u = position.y, c0 = cos(aB.x), s0 = sin(aB.x), gust = sin(uT * 2.1 + aA.x * 0.45 + aA.z * 0.3) * 0.5 + sin(uT * 3.7 + aA.x * 1.3) * 0.25;
        float bend = (aB.y + gust * 0.22) * aA.w * u * u; vec3 transformed = vec3(aA.x + position.x * uWide * c0 * (0.7 + aB.w * 0.7) + bend * s0 + gust * 0.1 * aA.w * u * u, aA.y + aA.w * u * (1.0 - 0.18 * u * aB.y), aA.z + position.x * uWide * s0 * -1.0 + bend * c0); vU = u; vK = aB.zw;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRoot, uTip; varying float vU; varying vec2 vK;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(uRoot * 0.55, mix(uTip, uTip * vec3(1.18, 1.0, 0.62), vK.x), pow(vU, 0.85)) * (0.82 + 0.3 * vK.y);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
  }
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; return o
}

const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);} float fbm(vec2 p){float a=0.5,s=0.0;for(int i=0;i<6;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return s;}`
/** A painted sky: bands of blue, big brushed clouds that drift, and a sun that sets the horizon near it on fire. warm: the horizon's colour under the sun. */
export function sky({ top = '#1553b8', mid = '#4f97e6', low = '#cfe6f5', warm = low, cloud = '#ffffff', shade = '#8fa6d6', cover = 0.5, glow = 0, sun = [0, 1, 0] } = {}) {
  const C = (c) => ({ value: new THREE.Color(c) })
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: TIME, a: C(top), b: C(mid), d: C(low), w: C(warm), cl: C(cloud), sh: C(shade), cov: { value: cover }, gl: { value: glow }, sun: { value: new THREE.Vector3(...sun).normalize() } },
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 v; uniform float uT, cov, gl; uniform vec3 a, b, d, w, cl, sh, sun; ${NOISE}
      void main(){ vec3 n = normalize(v); float y = max(n.y, 0.0), s = max(dot(n, sun), 0.0), near = pow(0.5 + 0.5 * dot(normalize(n.xz + 1e-5), normalize(sun.xz + 1e-5)), 9.0);
        vec3 c = mix(mix(d, w, near), b, smoothstep(0.0, mix(0.22, 0.5, near * gl), y)); c = mix(c, a, smoothstep(0.18, 0.72, y));
        vec2 p = n.xz / (n.y + 0.22) * 1.25 + vec2(uT * 0.035, uT * 0.01); float f = fbm(p + 0.6 * fbm(p * 1.7)), k = smoothstep(cov, cov + 0.09, f) * smoothstep(0.0, 0.1, n.y), lit = smoothstep(cov + 0.02, cov + 0.26, fbm(p + vec2(0.12, 0.09) + 0.6 * fbm(p * 1.7)));
        vec3 q = mix(mix(cl, vec3(1.0, 0.52, 0.2), near * gl), mix(sh, vec3(0.62, 0.16, 0.2), near * gl), lit * 0.85); c = mix(c, q, k * 0.94);
        c *= mix(vec3(1.0), vec3(1.0, 0.82, 0.5), gl * pow(s, 24.0)); c += vec3(1.0, 0.6, mix(0.36, 0.2, gl)) * (pow(s, 24.0) * mix(0.22, 0.07, gl) + gl * (pow(s, 260.0) * 0.7 + smoothstep(0.9991, 0.99935, s) * 4.0)); gl_FragColor = vec4(c, 1.0); }` })
  const o = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); o.frustumCulled = false; o.renderOrder = -10; return o
}
/** Smooth random hills, the same on every run. */
export const noise2 = (() => { const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }, n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b }; return (x, y, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5 } return s } })()
