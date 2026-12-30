// The film camera: every frame is the average of many pictures taken while the shutter is open, each from a slightly different
// point of the lens, with the sun and the sky a little moved. That gives motion blur, lens blur, soft shadows and clean edges.
import { THREE, TIME, sky } from './base.js'
import { DAWN } from './light.js'
let W = 1080, H = 1920; const rad = Math.PI / 180
/** The size of the picture. */
export const picture = { get W() { return W }, get H() { return H } }
/** Another size than a Short's, for a draft, a banner or a profile picture. Call it before new Studio(). */
export const setSize = (w, h) => { W = w; H = h }
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }
const QUAD = new THREE.PlaneGeometry(2, 2), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** Speeds read frame by frame off the reference's fast camera move: 11 frames up, landing in 4. */
const WHIP = [2.4, 3.2, 4.4, 5.2, 6.0, 6.9, 7.8, 8.6, 9.0, 9.5, 9.1, 7.2, 2.0, 1.2, 0.6], SUM = WHIP.reduce((a, b) => a + b)
export const whip = (u) => { let x = Math.max(0, Math.min(1, u)) * WHIP.length, s = 0; for (const v of WHIP) { if (x <= 0) break; s += v * Math.min(1, x); x -= 1 } return s / SUM }
export const ease = (u) => u * u * (3 - 2 * u), linear = (u) => u
/** keys: {t, pos, look, fov, roll, ease (how this key is reached), via (a point to fly over), focus, lens (blur)} */
export function fly(keys) {
  const V = (a) => new THREE.Vector3(...a), up = new THREE.Vector3(0, 1, 0), K = keys.map((k) => { const p = V(k.pos), l = V(k.look), m = new THREE.Matrix4().lookAt(p, l, up), q = new THREE.Quaternion().setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (k.roll || 0) * rad)); return { fov: 62, lens: 0.02, ...k, p, l, q, via: k.via && V(k.via), focus: k.focus ?? p.distanceTo(l) } })
  return (t) => {
    let i = K.findIndex((k) => k.t > t); if (i < 0) i = K.length; if (i === 0) i = 1; const a = K[i - 1], b = K[i] || a, u = b === a ? 0 : (b.ease || ease)(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))), p = new THREE.Vector3()
    if (b.via) p.copy(a.p).multiplyScalar((1 - u) ** 2).addScaledVector(b.via, 2 * u * (1 - u)).addScaledVector(b.p, u * u); else p.lerpVectors(a.p, b.p, u)
    const mix = (k) => a[k] + (b[k] - a[k]) * u; return { p, q: a.q.clone().slerp(b.q, u), fov: mix('fov'), focus: mix('focus'), lens: mix('lens') }
  }
}

/** How long before the first key or after the last one it is, `on` seconds at most: that long the camera goes on at the speed it has there. */
const past = (K, t, on) => Math.max(-on, Math.min(0, t - K[0].t)) + Math.min(on, Math.max(0, t - K.at(-1).t))
/** One unbroken flight through all the keys: the speed never jumps, (at most 1% of the picture's width more or less from one frame to the next).
 *  keys: {t, pos, look, fov, roll, lens, focus, slow}. slow 0 comes to rest there, 1 flies through. A hand holds the camera, so it's never quite still. */
export function glide(keys, { hand = 1, on = 0 } = {}) {
  let last; const K = keys.map((k) => { const p = new THREE.Vector3(...k.pos), d = new THREE.Vector3(...k.look).sub(p); let yaw = Math.atan2(d.x, -d.z); if (last != null) while (yaw - last > Math.PI) yaw -= 2 * Math.PI; if (last != null) while (yaw - last < -Math.PI) yaw += 2 * Math.PI; last = yaw; return { t: k.t, v: [p.x, p.y, p.z, yaw, Math.atan2(d.y, Math.hypot(d.x, d.z)), (k.roll || 0) * rad, k.fov ?? 62, k.lens ?? 0.02, k.focus ?? d.length()], slow: k.slow ?? 1 } })
  const n = K.length, D = K[0].v.map((_, c) => K.slice(1).map((k, i) => (k.v[c] - K[i].v[c]) / (k.t - K[i].t)))
  const T = K.map((k, i) => k.v.map((_, c) => { if (i === 0) return D[c][0] * k.slow; if (i === n - 1) return D[c][n - 2] * k.slow; const l = D[c][i - 1], r = D[c][i], h = k.t - K[i - 1].t, g = K[i + 1].t - k.t; if (l * r <= 0) return 0; const m = (l * g + r * h) / (g + h), top = 3 * Math.min(Math.abs(l), Math.abs(r)); return Math.sign(m) * Math.min(Math.abs(m), top) * k.slow }))
  return (t) => {
    let i = K.findIndex((k) => k.t > t); if (i < 0) i = n - 1; i = Math.max(1, i); const a = K[i - 1], b = K[i], h = b.t - a.t, u = Math.min(1, Math.max(0, (t - a.t) / h)), u2 = u * u, u3 = u2 * u, w = past(K, t, on), v = a.v.map((x, c) => x * (2 * u3 - 3 * u2 + 1) + T[i - 1][c] * h * (u3 - 2 * u2 + u) + b.v[c] * (3 * u2 - 2 * u3) + T[i][c] * h * (u3 - u2) + w * T[w < 0 ? 0 : n - 1][c])
    const s = (f, p) => Math.sin(6.2832 * f * t + p), H = hand * 0.012, p = new THREE.Vector3(v[0] + H * (s(0.43, 1) + 0.5 * s(0.97, 4)), v[1] + H * (s(0.37, 2) + 0.5 * s(1.1, 0)), v[2] + H * s(0.31, 3))
    return { p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(v[4] + hand * 0.0022 * s(0.52, 1), -v[3] + hand * 0.0026 * s(0.41, 5), v[5] + hand * 0.003 * s(0.33, 2), 'YXZ')), fov: v[6], lens: v[7], focus: v[8] }
  }
}

/** The same flight, but round things: between two keys made with view() the camera swings in an arc about what it looks at instead of taking the straight line.
 *  az may go on past 180: from 0 down to -360 is once round, clockwise seen from above. */
export function circle(keys, { hand = 1, on = 0 } = {}) {
  const K = keys.map((k) => { if (!k.round) throw new Error('a camera that goes round needs keys made with view()'); const [x, y, z, d, az, el] = k.round; return { t: k.t, v: [x, y, z, Math.log(d), az * rad, el * rad, (k.roll || 0) * rad, k.fov ?? 62, k.lens ?? 0.02], slow: k.slow ?? 1 } }), n = K.length, C = K[0].v.map((_, c) => c)
  const D = C.map((c) => K.slice(1).map((k, i) => (k.v[c] - K[i].v[c]) / (k.t - K[i].t)))
  const T = K.map((k, i) => C.map((c) => { if (i === 0) return D[c][0] * k.slow; if (i === n - 1) return D[c][n - 2] * k.slow; const l = D[c][i - 1], r = D[c][i], h = k.t - K[i - 1].t, g = K[i + 1].t - k.t; if (l * r <= 0) return 0; const m = (l * g + r * h) / (g + h), top = 3 * Math.min(Math.abs(l), Math.abs(r)); return Math.sign(m) * Math.min(Math.abs(m), top) * k.slow }))
  return (t) => {
    let i = K.findIndex((k) => k.t > t); if (i < 0) i = n - 1; i = Math.max(1, i); const a = K[i - 1], b = K[i], h = b.t - a.t, u = Math.min(1, Math.max(0, (t - a.t) / h)), u2 = u * u, u3 = u2 * u
    const w = past(K, t, on), v = C.map((c) => a.v[c] * (2 * u3 - 3 * u2 + 1) + T[i - 1][c] * h * (u3 - 2 * u2 + u) + b.v[c] * (3 * u2 - 2 * u3) + T[i][c] * h * (u3 - u2) + w * T[w < 0 ? 0 : n - 1][c]), d = Math.exp(v[3]), s = (f, p) => Math.sin(6.2832 * f * t + p), H = hand * 0.012
    const p = new THREE.Vector3(v[0] + d * Math.cos(v[5]) * Math.sin(v[4]) + H * (s(0.43, 1) + 0.5 * s(0.97, 4)), v[1] + d * Math.sin(v[5]) + H * (s(0.37, 2) + 0.5 * s(1.1, 0)), v[2] + d * Math.cos(v[5]) * Math.cos(v[4]) + H * s(0.31, 3))
    return { p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-v[5] + hand * 0.0022 * s(0.52, 1), v[4] + hand * 0.0026 * s(0.41, 5), v[6] + hand * 0.003 * s(0.33, 2), 'YXZ')), fov: v[7], lens: v[8], focus: d }
  }
}

export class Studio {
  constructor({ sun, disc = sun, sunCol, sunI, skyCol, skyI, fill, fog, skyLook = {}, span = 13 } = DAWN) {
    this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H
    const r = (this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })); r.setPixelRatio(1); r.setSize(W, H, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.autoClear = true
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(fog[0], fog[1], fog[2]); this.cam = new THREE.PerspectiveCamera(62, W / H, 0.12, 420)
    this.sunDir = new THREE.Vector3(...sun).normalize(); this.disc = new THREE.Vector3(...disc).normalize(); this.sky = sky({ sun: disc, ...skyLook }); this.scene.add(this.sky)
    const lamp = (col, I, size, s) => { const l = new THREE.DirectionalLight(col, I); l.castShadow = true; l.shadow.mapSize.set(size, size); const c = l.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 1; c.far = 90; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.035; l.shadow.radius = 2; this.scene.add(l, l.target); return l }
    this.sun = lamp(sunCol, sunI, 2048, span); this.dome = lamp(skyCol, skyI, 1024, span + 3); this.dome.shadow.radius = 4; this.scene.add((this.hemi = new THREE.HemisphereLight(fill[0], fill[1], fill[2])))
    const ps = new THREE.Scene(); ps.add(this.sky.clone()); this.scene.environment = new THREE.PMREMGenerator(r).fromScene(ps, 0.02, 0.1, 100).texture
    const T = (type, w = W, h = H, depth = false) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    this.one = T(THREE.HalfFloatType, W, H, true); this.sum = T(THREE.FloatType); const Q = () => T(THREE.HalfFloatType, W / 4, H / 4); this.g0 = Q(); this.g = [Q(), Q(), Q()]; this.tmp = Q(); this.ray = Q()
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const quad = (fs, u, o = {}) => { const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...o }); s.add(new THREE.Mesh(QUAD, m)); s.u = m.uniforms; return s }
    this.add = quad('varying vec2 u; uniform sampler2D a; uniform float k; void main(){ gl_FragColor = vec4(min(texture2D(a, u).rgb, vec3(6.0)) * k, 1.0); }', { a: { value: this.one.texture }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true })
    this.bright = quad('varying vec2 u; uniform sampler2D a; void main(){ vec3 c = texture2D(a, u).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.25, 2.6, l), 1.0); }', { a: { value: this.sum.texture } })
    this.blur = quad('varying vec2 u; uniform sampler2D a; uniform vec2 d; void main(){ vec3 s = vec3(0.0); float w = 0.0; for (int i = -12; i <= 12; i++) { float g = exp(-float(i * i) / 50.0); s += texture2D(a, u + d * float(i)).rgb * g; w += g; } gl_FragColor = vec4(s / w, 1.0); }', { a: { value: null }, d: { value: new THREE.Vector2() } })
    this.rays = quad('varying vec2 u; uniform sampler2D a; uniform vec2 sun; uniform float k; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main(){ vec2 d = (sun - u) * 0.92 / 56.0; vec2 p = u + d * h(gl_FragCoord.xy); vec3 s = vec3(0.0); float w = 1.0, n = 0.0; for (int i = 0; i < 56; i++) { vec2 e = smoothstep(vec2(-0.02), vec2(0.03), p) * smoothstep(vec2(1.02), vec2(0.97), p); s += texture2D(a, p).rgb * w * e.x * e.y; n += w; w *= 0.972; p += d; } gl_FragColor = vec4(s / n * k, 1.0); }', { a: { value: this.g[0].texture }, sun: { value: new THREE.Vector2() }, k: { value: 0 } })
    this.grade = quad(`varying vec2 u; uniform sampler2D a, g0, g1, g2, r; uniform float ex, sat, con, vig, toe; uniform vec3 calm; uniform vec4 glow; uniform vec3 dark, light;
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
      void main(){ vec3 c = texture2D(a, u).rgb * ex + texture2D(g0, u).rgb * glow.x + texture2D(g1, u).rgb * glow.y + texture2D(g2, u).rgb * glow.z + texture2D(r, u).rgb * glow.w; float m = max(c.r, max(c.g, c.b)), h = m > 0.8 ? 1.0 - exp(-(m - 0.8) / 0.2) * 0.2 : m; c *= h / max(m, 1e-4); c = mix(c, vec3(h), 0.6 * (1.0 - exp(-max(0.0, m - 1.2) * 0.5))); c = srgb(clamp(c, 0.0, 1.0)); // bright colours stay their colour; only the very brightest turns white

        float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, sat); c = mix(vec3(0.46), c, con); c = max(c - toe * (1.0 - smoothstep(0.0, 0.55, dot(c, vec3(0.3, 0.59, 0.11)))), 0.0); c = clamp(c, 0.0, 1.0); l = dot(c, vec3(0.3, 0.59, 0.11)); c = c * mix(vec3(1.0), light, smoothstep(0.35, 0.9, l)) + dark * (1.0 - smoothstep(0.0, 0.5, l)); vec2 q = u - 0.5; c *= 1.0 - vig * smoothstep(0.16, 0.62, dot(q, q) * 1.25); c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, calm.x); c = calm.z + (c - calm.z) * calm.y; gl_FragColor = vec4(c, 1.0); }`,
      { a: { value: this.sum.texture }, g0: { value: this.g[0].texture }, g1: { value: this.g[1].texture }, g2: { value: this.g[2].texture }, r: { value: this.ray.texture }, ex: { value: 0.98 }, sat: { value: 1.3 }, con: { value: 1.27 }, vig: { value: 0.26 }, toe: { value: 0.022 }, glow: { value: new THREE.Vector4(0.2, 0.15, 0.09, 0.12) }, calm: { value: new THREE.Vector3(0.84, 0.93, 0.42) }, dark: { value: new THREE.Color(0.0, 0.0, 0.01) }, light: { value: new THREE.Color(1.0, 0.99, 0.95) } })
  }
  /** at(t): moves everything to time t and returns the camera there. */
  frame(t, at, { samples = 24, shutter = 0.55, cards = [] } = {}) {
    const { r, scene, cam, sun, dome, sunDir } = this, right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3(), d = new THREE.Vector3(), tan = new THREE.Vector3().crossVectors(sunDir, new THREE.Vector3(0, 1, 0)).normalize(), bit = new THREE.Vector3().crossVectors(sunDir, tan)
    r.setRenderTarget(this.sum); r.setClearColor(0, 0); r.clear()
    for (let i = 0; i < samples; i++) {
      const n = i + 1, st = t + (((i + 0.5) / samples) - 0.5) * shutter / 30, k = at(st); TIME.value = st; cam.fov = k.fov; cam.quaternion.copy(k.q); right.set(1, 0, 0).applyQuaternion(k.q); up.set(0, 1, 0).applyQuaternion(k.q); fwd.set(0, 0, -1).applyQuaternion(k.q)
      const lr = Math.sqrt(halton(n, 2)) * k.lens, la = halton(n, 3) * 6.2832, dx = Math.cos(la) * lr, dy = Math.sin(la) * lr, f = H / 2 / Math.tan((k.fov * rad) / 2) / k.focus
      cam.position.copy(k.p).addScaledVector(right, dx).addScaledVector(up, dy); cam.setViewOffset(W, H, halton(n, 5) - 0.5 - f * dx, halton(n, 7) - 0.5 + f * dy, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      const mid = d.copy(k.p).addScaledVector(fwd, Math.min(9, k.focus + 3)); mid.y = Math.max(0, Math.min(mid.y, 4)) // where shadows are needed
      const s1 = Math.sqrt(halton(n, 2)) * 0.028, a1 = halton(n, 3) * 6.2832; sun.target.position.copy(mid); sun.position.copy(mid).addScaledVector(sunDir, 45).addScaledVector(tan, Math.cos(a1) * s1 * 45).addScaledVector(bit, Math.sin(a1) * s1 * 45); sun.target.updateMatrixWorld(); sun.updateMatrixWorld()
      const z = 0.25 + 0.75 * halton(n, 7), q = Math.sqrt(1 - z * z), b1 = halton(n, 11) * 6.2832; dome.target.position.copy(mid); dome.position.set(Math.cos(b1) * q, z, Math.sin(b1) * q).multiplyScalar(45).add(mid); dome.target.updateMatrixWorld(); dome.updateMatrixWorld()
      for (const c of cards) c.face(cam.position, sunDir)
      r.setRenderTarget(this.one); r.setClearColor(0, 1); r.clear(); r.render(scene, cam)
      this.add.u.k.value = 1 / samples; r.autoClear = false; r.setRenderTarget(this.sum); r.render(this.add, this.flat); r.autoClear = true
    }
    // glow in three sizes, and rays that run out from the sun past everything that stands in its way
    const pass = (q, to) => { r.setRenderTarget(to); r.render(q, this.flat) }, blur = (from, to, s) => { this.blur.u.a.value = from.texture; this.blur.u.d.value.set((s * 4) / W, 0); pass(this.blur, this.tmp); this.blur.u.a.value = this.tmp.texture; this.blur.u.d.value.set(0, (s * 4) / H); pass(this.blur, to) }
    pass(this.bright, this.g0); blur(this.g0, this.g[0], 0.7); blur(this.g[0], this.g[1], 2.6); blur(this.g[1], this.g[2], 8)
    const k = at(t); cam.clearViewOffset(); cam.fov = k.fov; cam.position.copy(k.p); cam.quaternion.copy(k.q); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const ahead = this.disc.dot(fwd.set(0, 0, -1).applyQuaternion(k.q)), s = d.copy(k.p).addScaledVector(this.disc, 100).project(cam); this.rays.u.sun.value.set(s.x / 2 + 0.5, s.y / 2 + 0.5); this.rays.u.k.value = Math.max(0, Math.min(1, (ahead - 0.5) / 0.35)); pass(this.rays, this.ray)
    r.setRenderTarget(null); r.render(this.grade, this.flat); return this.cv
  }
}
