// Moods: what the light is like. A mood is only numbers, so two moods can be mixed: that is how night falls in half a second.
import { INK3, THREE, TIME, canvas, seeded, sky, texture } from './base.js'
import { DAWN } from './light.js'
const V = THREE, C = (h) => new V.Color(h), deg = Math.PI / 180
let count = 0
/** sun: where the light comes from; disc: where the sun is painted; sunCol, sunI; skyCol, skyI: soft light from above; fill: [sky side, ground side, strength]; fog: [colour, from, to];
 *  skyLook: {top, mid, low, warm, cloud, shade, glow, cover}; people: how the ink drawings are lit: {tint, sun (the bright edge), shade}. */
export const mood = ({ sun, disc = sun, sunCol, sunI, skyCol, skyI, fill, fog, skyLook: k, env = 1, ex = 0.98, rays = 1, people = {} }) => ({ id: ++count, sun: new V.Vector3(...sun).normalize(), disc: new V.Vector3(...disc).normalize(), sunCol: C(sunCol), sunI, skyCol: C(skyCol), skyI, f0: C(fill[0]), f1: C(fill[1]), fI: fill[2], fog: C(fog[0]), near: fog[1], far: fog[2], top: C(k.top), mid: C(k.mid), low: C(k.low), warm: C(k.warm || k.low), cloud: C(k.cloud), shade: C(k.shade), glow: k.glow || 0, cover: k.cover ?? 0.5, env, ex, rays, people: { tint: [1, 0.98, 0.95], sun: [0.75, 0.45, 0.16], shade: [0.55, 0.52, 0.9], fire: [0, 0, 0], ...people } })
/** Where the painted sun stands. az 0: right (+x), 90: behind the viewer (+z), -90: straight ahead (-z), 180: left; el: height in degrees. */
export const disc = (az, el) => [Math.cos(el * deg) * Math.cos(az * deg), Math.sin(el * deg), Math.cos(el * deg) * Math.sin(az * deg)]
const BLUE = { ...DAWN.skyLook, top: '#0f43b8', mid: '#2f7cf0', low: '#9cc6ff', cloud: '#fff0dc', cover: 0.5 }
export const MOODS = {
  /** Low orange sun, deep blue shade: the first choice for a story that starts outside. */
  dawn: mood(DAWN),
  /** Gold from the side, high enough to light every face. */
  gold: mood({ ...DAWN, sun: [9, 8, 4.2], sunCol: '#ffbe66', sunI: 6.2, fill: ['#4a66ff', '#8a5a40', 0.55], fog: ['#ffb070', 44, 320], skyLook: BLUE }),
  /** A plain bright day. */
  day: mood({ ...DAWN, sun: [5, 9, 6], disc: disc(-40, 42), sunCol: '#ffe2ac', sunI: 5.0, skyCol: '#7ea4ff', skyI: 1.35, fill: ['#7f9cff', '#a08a6a', 0.7], fog: ['#a9ccf4', 50, 330], rays: 0.5, skyLook: { top: '#1650c4', mid: '#3f8df2', low: '#bfe0ff', warm: '#ffe6b0', cloud: '#ffffff', shade: '#a9b8e6', glow: 0.5, cover: 0.45 }, people: { tint: [1, 0.99, 0.97], sun: [0.55, 0.4, 0.2], shade: [0.62, 0.62, 0.94] } }),
  /** Heat: a white sun and a yellow haze. */
  hot: mood({ ...DAWN, sun: [3, 10, 5], disc: disc(-75, 40), sunCol: '#ffd27a', sunI: 6.0, skyCol: '#ffd9a0', skyI: 0.9, fill: ['#6fb8ff', '#c98a4a', 0.65], fog: ['#ffe0a0', 30, 240], rays: 0.7, skyLook: { top: '#1c8ad0', mid: '#54bfe6', low: '#ffe9b0', warm: '#ffd060', cloud: '#fff8e4', shade: '#e0c08a', glow: 1, cover: 0.62 }, people: { tint: [1, 0.97, 0.9], sun: [0.8, 0.55, 0.2], shade: [0.66, 0.56, 0.74] } }),
  /** Pink and gold, the sun behind whoever stands on the right. */
  rose: mood({ ...DAWN, sun: [9, 6.4, 1.6], disc: disc(5, 25), sunCol: '#ff9c56', sunI: 5.8, skyCol: '#8f78ff', skyI: 1.2, fill: ['#7d62e8', '#8a4a50', 0.75], fog: ['#ffa07c', 34, 260], skyLook: { top: '#2b3fb4', mid: '#c560a8', low: '#ffb48a', warm: '#ffc24a', cloud: '#ffd9c8', shade: '#a565b0', glow: 1, cover: 0.55 }, people: { tint: [1, 0.94, 0.9], sun: [1, 0.5, 0.2], shade: [0.62, 0.5, 0.78] } }),
  /** Moonlight from the upper left front, so faces stay readable. Add moon(). */
  night: mood({ sun: [-5, 9, 7], sunCol: '#9cbcff', sunI: 4.0, skyCol: '#4468ee', skyI: 1.25, fill: ['#4a66e4', '#46346a', 1.0], fog: ['#16286e', 26, 210], env: 0.5, skyLook: { top: '#061450', mid: '#12349c', low: '#3a6cd4', cloud: '#5e80d8', shade: '#1a2f78', cover: 0.6 }, people: { tint: [0.74, 0.82, 1.03], sun: [0.3, 0.38, 0.6], shade: [0.5, 0.52, 0.86] } }),
  /** Almost nothing but one candle or lamp: bring a Fire. */
  dark: mood({ sun: [-4, 9, 7], sunCol: '#86a8ff', sunI: 2.0, skyCol: '#3a5ce0', skyI: 1.0, fill: ['#3f5cd8', '#30285e', 0.95], fog: ['#0c1a52', 18, 120], env: 0.35, skyLook: { top: '#030824', mid: '#0a1c60', low: '#2548a0', cloud: '#3a56a8', shade: '#0c1848', cover: 0.6 }, people: { tint: [0.56, 0.64, 0.95], sun: [0.12, 0.17, 0.34], shade: [0.5, 0.5, 0.84] } }),
  /** A warm lamp in a room. */
  lamp: mood({ sun: [3.2, 8, 7.5], sunCol: '#ffc27a', sunI: 3.4, skyCol: '#ff9a5c', skyI: 1.0, fill: ['#ffb888', '#8a4a50', 1.15], fog: ['#3a1a24', 30, 160], env: 0.3, rays: 0, skyLook: { top: '#160a20', mid: '#28122c', low: '#3a1a34', cloud: '#3a1a34', shade: '#160a20' }, people: { tint: [1, 0.93, 0.82], sun: [0.5, 0.3, 0.1], shade: [0.62, 0.46, 0.62] } }),
  /** Daylight in a room or an office, from a window on the right. */
  room: mood({ sun: [6, 7, 6], sunCol: '#fff0d0', sunI: 3.6, skyCol: '#9ec0ff', skyI: 1.3, fill: ['#a8c4ff', '#a88a70', 1.1], fog: ['#a8c0dc', 40, 200], env: 0.45, rays: 0, skyLook: { top: '#5a8ad8', mid: '#8fb8ee', low: '#cfe2f6', cloud: '#ffffff', shade: '#b8c8e4', cover: 0.4 }, people: { tint: [0.99, 0.99, 0.97], sun: [0.42, 0.34, 0.2], shade: [0.66, 0.64, 0.9] } }),
  /** Alarm, war, somebody's rage. */
  red: mood({ sun: [4, 5.5, 8], sunCol: '#ff4a1e', sunI: 5.6, skyCol: '#a03468', skyI: 1.5, fill: ['#b8345c', '#5a2030', 1.15], fog: ['#8a2028', 14, 120], env: 0.42, skyLook: { top: '#2c0a34', mid: '#741a3e', low: '#e2492a', cloud: '#c8434a', shade: '#4a1230', cover: 0.5 }, people: { tint: [1, 0.74, 0.68], sun: [1.1, 0.34, 0.1], shade: [0.56, 0.3, 0.46] } }),
  /** A storm at sea or on a hill: one deep blue. Add lanterns. */
  storm: mood({ sun: [-6, 8, 4], sunCol: '#a8c4f0', sunI: 2.9, skyCol: '#5478c8', skyI: 1.5, fill: ['#5878d0', '#2c3a5c', 1.0], fog: ['#34507e', 14, 110], env: 0.5, rays: 0, skyLook: { top: '#14224a', mid: '#2a4474', low: '#6a8cb4', cloud: '#4a628c', shade: '#16223e', cover: 0.85 }, people: { tint: [0.76, 0.84, 1], sun: [0.3, 0.38, 0.52], shade: [0.48, 0.54, 0.82] } }),
}
const mixList = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u)
export const mixMood = (a, b, u) => { const o = {}; for (const k in a) o[k] = k === 'id' ? (u < 0.5 ? a : b).id : k === 'people' ? Object.fromEntries(Object.keys(a.people).map((q) => [q, mixList(a.people[q], b.people[q], u)])) : a[k].isVector3 ? a[k].clone().lerp(b[k], u).normalize() : a[k].isColor ? a[k].clone().lerp(b[k], u) : a[k] + (b[k] - a[k]) * u; return o }
const ENV = {}
/** Puts a mood on the whole picture. dim: 0 switches everything off but fires. */
export function setMood(S, m, dim = 1) {
  S.sunDir.copy(m.sun); S.disc.copy(m.disc); S.sun.color.copy(m.sunCol); S.sun.intensity = m.sunI * dim; S.dome.color.copy(m.skyCol); S.dome.intensity = m.skyI * dim; S.hemi.color.copy(m.f0); S.hemi.groundColor.copy(m.f1); S.hemi.intensity = m.fI * dim
  S.scene.fog.color.copy(m.fog).multiplyScalar(dim); S.scene.fog.near = m.near; S.scene.fog.far = m.far; const u = S.sky.material.uniforms; u.a.value.copy(m.top).multiplyScalar(dim); u.b.value.copy(m.mid).multiplyScalar(dim); u.d.value.copy(m.low).multiplyScalar(dim); u.w.value.copy(m.warm).multiplyScalar(dim); u.cl.value.copy(m.cloud).multiplyScalar(dim); u.sh.value.copy(m.shade).multiplyScalar(dim); u.gl.value = m.glow; u.cov.value = m.cover; u.sun.value.copy(m.disc)
  if (!ENV[m.id]) { const ps = new V.Scene(), h = (c) => '#' + c.getHexString(); ps.add(sky({ sun: m.disc.toArray(), top: h(m.top), mid: h(m.mid), low: h(m.low), warm: h(m.warm), cloud: h(m.cloud), shade: h(m.shade), glow: m.glow, cover: m.cover })); ENV[m.id] = new V.PMREMGenerator(S.r).fromScene(ps, 0.02, 0.1, 100).texture } // what shiny things mirror
  S.scene.environment = ENV[m.id]; S.scene.environmentIntensity = m.env * dim; S.grade.u.ex.value = m.ex; S.grade.u.glow.value.w = 0.12 * m.rays
}
/** A soft round spot, for halos and mist. */
export const spot = (stops, n = 256) => { const t = new V.CanvasTexture(canvas(n, n, (c) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const [a, v] of stops) g.addColorStop(a, `rgba(255,255,255,${v})`); c.fillStyle = g; c.fillRect(0, 0, n, n) })); return t }
/** A big storybook moon with a halo, and stars. dir: where it stands. */
export function moon({ dir = [0.45, 0.5, -1], size = 16, far = 190, stars = 260 } = {}) {
  const g = new V.Group(), p = new V.Vector3(...dir).normalize().multiplyScalar(far), r = seeded(31)
  const face = texture(canvas(512, 512, (c) => { c.fillStyle = INK3; c.beginPath(); c.arc(256, 256, 250, 0, 7); c.fill(); c.save(); c.beginPath(); c.arc(256, 256, 238, 0, 7); c.clip(); c.fillStyle = '#cfdcff'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#fffdf2'; c.beginPath(); c.arc(226, 226, 232, 0, 7); c.fill(); for (const [x, y, R] of [[170, 170, 42], [300, 130, 26], [330, 270, 54], [200, 330, 34], [120, 270, 20], [280, 390, 24]]) { c.fillStyle = '#c3cdee'; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); c.fillStyle = '#dbe3fa'; c.beginPath(); c.arc(x + 5, y + 6, R * 0.82, 0, 7); c.fill() } c.restore() }))
  const halo = new V.Sprite(new V.SpriteMaterial({ map: spot([[0, 0.9], [0.18, 0.5], [0.42, 0.16], [1, 0]]), color: C('#6f9cff').multiplyScalar(0.7), blending: V.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); halo.position.copy(p); halo.scale.setScalar(size * 5.2); halo.renderOrder = -9
  const disc = new V.Sprite(new V.SpriteMaterial({ map: face, color: C('#ffffff').multiplyScalar(1.25), transparent: true, depthWrite: false, fog: false })); disc.position.copy(p); disc.scale.setScalar(size); disc.renderOrder = -8; g.add(halo, disc)
  const pos = [], q = []; for (let i = 0; i < stars; i++) { const a = r() * 6.283, e = 0.05 + r() * 1.3; pos.push(Math.cos(e) * Math.cos(a) * far, Math.sin(e) * far, Math.cos(e) * Math.sin(a) * far); q.push(0.5 + r() * r() * 1.6) }
  const geo = new V.BufferGeometry(); geo.setAttribute('position', new V.Float32BufferAttribute(pos, 3)); geo.setAttribute('s', new V.Float32BufferAttribute(q, 1)); const m = new V.ShaderMaterial({ transparent: true, depthWrite: false, blending: V.AdditiveBlending, uniforms: { uT: TIME }, vertexShader: 'attribute float s; varying float k; uniform float uT; void main(){ k = 0.6 + 0.4 * sin(uT * 2.5 + position.x); gl_PointSize = 2.6 + s * 3.2; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float k; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.85, 0.92, 1.1) * k * smoothstep(0.5, 0.1, d), 1.0); }' })
  const pts = new V.Points(geo, m); pts.frustumCulled = false; pts.renderOrder = -9; g.add(pts); return g
}
