// The stage: turns a list of scenes into a film. You say who is where, what they do and what the camera sees; it draws every frame.
// All times are seconds of the finished film, never seconds of a scene. Places are head widths: x to the right, y up, z towards the viewer.
import { THREE } from './world/base.js'
import { Studio, circle, glide, picture, setSize } from './world/camera.js'
import { Card } from './world/card.js'
import { Fire } from './world/light.js'
import { MOODS, mixMood, setMood } from './world/mood.js'
import { shots } from './world/shots.js'
import { Journey } from './world/travel.js'
import { act, play } from './moves.js'
import { captions, say } from './caption.js'

const { abs, ceil, cos, floor, hypot, max, min, round, sin, tan } = Math
const rad = Math.PI / 180
const clamp = (x, a = 0, b = 1) => min(b, max(a, x))

/** Reads a JSON file from the film's own folder. */
export const load = async (name) => {
  const r = await fetch(new URL(name, globalThis.FILM_URL || location.href))
  if (!r.ok) throw new Error(`${name} is not in the film's folder`)
  return r.json()
}

/** `const at = cue(words)`, then at('ship') is the second that word starts, at('burst out', { end: true }) the second it ends.
 *  after: look only behind that second, for a word that is said twice. Hang every action on a word. */
export const cue = (words) => {
  const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const W = words.map((x) => ({ k: plain(x.w), start: x.start, end: x.end }))
  return (phrase, { after = -1, end = false } = {}) => {
    const p = phrase.split(/\s+/).map(plain).filter(Boolean)
    const i = W.findIndex((x, j) => x.start >= after && p.every((q, k) => W[j + k]?.k === q))
    if (i < 0) throw new Error(`nobody says "${phrase}"${after > 0 ? ` after ${after} s` : ''}`)
    return end ? W[i + p.length - 1].end : W[i].start
  }
}

/** A camera key from what it looks at. `cut: 5` in it begins a new shot there (see `shots`). dist: how far away; az: degrees to the right of straight on; el: degrees above.
 *  With fov 40, somebody fills the picture's height from about 6 away, two people from 8, a crowd from 14. o: t, fov, lens, roll, slow, cut. */
export const view = ([x, y, z], dist, az = 0, el = 6, o = {}) => ({
  look: [x, y, z], pos: [x + dist * cos(el * rad) * sin(az * rad), y + dist * sin(el * rad), z + dist * cos(el * rad) * cos(az * rad)], fov: 40, round: [x, y, z, dist, az, el], ...o,
})

// One after the other when a scene doesn't say how the camera leaves it.
const LEAVE = [{ pan: 8 }, { pan: -8, y: 0.3 }, { pan: 6, z: 1.2 }, { pan: -7, tilt: 2 }]
const DRIFT = [{ from: [-3, 1.03], to: [3, 0.97] }, { from: [3, 0.98], to: [-3, 1.02] }]

const objectOf = (o) => (o.isObject3D ? o : o.group || o.mesh)
const listOf = (x) => (x == null ? [] : Array.isArray(x) ? x.flatMap(listOf) : [x])
const freeAll = (o) => o.traverse((q) => { q.geometry?.dispose(); for (const m of listOf(q.material)) { m.map?.dispose(); m.dispose() } if (q.isInstancedMesh) q.dispose() })

/** What a mood entry is at second t: a name, a mood, a function of time, or [[second, mood, seconds it takes], ...]. */
const moodAt = (m, t) => {
  if (typeof m === 'function') return moodAt(m(t), t)
  if (typeof m === 'string') { if (!MOODS[m]) throw new Error(`there is no mood "${m}"; there are ${Object.keys(MOODS).join(', ')}`); return MOODS[m] }
  if (!Array.isArray(m)) return m
  let a = moodAt(m[0][1], t)
  for (const [from, to, d = 0.5] of m.slice(1)) { const u = clamp((t - from) / d); if (u > 0) a = u < 1 ? mixMood(a, moodAt(to, t), u * u * (3 - 2 * u)) : moodAt(to, t) }
  return a
}

/** How far the hands, feet and head travel while the shutter is open, in head widths. */
const travel = (move, ch, t, d) => {
  const p = move.f(max(0, t - d), ch), q = move.f(t + d, ch), o = (a) => a || [0, 0]
  const apart = (a, b) => (a && b ? hypot(a[0] - b[0], a[1] - b[1]) : 0)
  let far = hypot(((p.lean || 0) - (q.lean || 0)) * 2.4 + (p.hipX || 0) - (q.hipX || 0), (p.y || 0) - (q.y || 0) - (p.crouch || 0) + (q.crouch || 0)) + abs((p.head?.rot || 0) - (q.head?.rot || 0)) * 0.6
  for (const s of ['L', 'R']) far = max(far, apart(p.arms?.[s]?.to, q.arms?.[s]?.to), apart(o(p.legs?.[s]?.to), o(q.legs?.[s]?.to)))
  return far
}

/** One person, animal or thing drawn in ink, standing in the scene. */
class Actor {
  constructor(def, i, part, camera, ground) {
    const from = def.from ?? part.start - 0.3
    Object.assign(this, { def, ground, from: def.from ?? -1e9, to: def.to ?? 1e9, off: def.off ?? i * 0.37, size: def.size || 1 })
    this.move = def.act == null ? null : typeof def.act === 'string' ? play([[from, def.act]]) : Array.isArray(def.act) ? play(def.act) : def.act
    if (!def.draw && !(def.who && this.move)) throw new Error(`scene "${part.id}": somebody needs \`who\` and \`act\`, or \`draw\``)
    // As sharp as the picture needs it: the closest the camera comes, in pixels a head width.
    let ppu = 0
    const a = clamp(this.from, part.start, part.end), b = clamp(this.to, a, part.end), n = max(8, ceil((b - a) * 4))
    for (let k = 0; k <= n; k++) {
      const t = a + ((b - a) * k) / n, q = camera(t), [x, y, z] = this.place(t)
      ppu = max(ppu, picture.H / 2 / tan((q.fov * rad) / 2) / max(0.8, q.p.distanceTo(new THREE.Vector3(x, y + 1.5, z))))
    }
    const s = picture.H / 1920
    this.card = new Card({ w: 5.2, h: 5.4, feet: 0.6, ...def.card, ppu: clamp(def.card?.ppu ? def.card.ppu * s : ppu * this.size * 1.15, 60 * s, 430) })
    this.cards = [this.card]
    for (const [x, z, o = {}] of def.copies || []) {
      const c = this.card.copy()
      c.at(x, o.y ?? this.ground(x, z), z, (o.size || 1) * this.size)
      c.mesh.scale.x = o.flip ? -1 : 1
      if (c.shade) c.shade.scale.x = c.mesh.scale.x
      this.cards.push(c)
    }
  }
  place(t) {
    const p = typeof this.def.at === 'function' ? this.def.at(t) : this.def.at || [0, 0]
    return p.length > 2 ? p : [p[0], this.ground(p[0], p[1]), p[1]]
  }
  seen(t) { return t >= this.from && t < this.to }
  light(people, fires) {
    const { at: p } = this, lit = { ...people, fire: [0, 0, 0], ...this.def.lit }
    if (!this.def.lit?.fire) {
      for (const f of fires) { // the nearest flame warms the side it is on
        const d = hypot(f.x - p[0], f.z - p[2]), k = f.k * Math.exp(-((d / f.reach) ** 2) * 2.2)
        if (k > lit.fire[0]) { lit.fire = [k, k * 0.55, k * 0.18]; lit.at = [clamp(f.x - p[0], -2, 2), f.y - p[1], max(1.2, f.reach * 0.35)] }
      }
    }
    this.card.lit(lit)
  }
  /** t runs through the open shutter; now is the frame's own time. */
  update(t, now, span) {
    const p = (this.at = this.place(t)), { def, card } = this
    card.at(p[0], p[1], p[2], this.size)
    if (typeof def.roll === 'function') card.roll = def.roll(t); else card.roll = def.roll || 0
    const n = this.steps, q = n > 1 ? now + (round(((t - now) / span + 0.5) * n - 0.5) + 0.5 - n / 2) * (span / n) : now
    if (q === this.drawn) return
    this.drawn = q
    const flip = typeof def.flip === 'function' ? def.flip(now) : def.flip
    card.draw((c) => {
      if (flip) c.scale(-1, 1)
      if (def.draw) def.draw(c, q, { now, act: (move, o) => act(c, def.who, move, q, { off: this.off, clock: now, ...o }) })
      else act(c, def.who, this.move, q, { off: this.off, clock: now })
    })
  }
  ready(t, span) {
    this.drawn = NaN; this.at = this.place(t)
    this.steps = this.def.steps ?? (this.move && this.def.who ? clamp(ceil((travel(this.move, this.def.who, t, span / 2) * this.card.ppu) / 7), 1, 8) : this.def.draw ? 4 : 1)
  }
  close() { this.card.map.dispose(); this.card.mat.dispose(); this.card.mesh.geometry.dispose(); this.card.shade?.material.dispose() }
}

/** One scene: a part of the film in one place, seen in one flight, or in several with cuts between them. It is built when it is first seen and cleared away when it is over. */
class Part {
  constructor(def, i, id, start, end) {
    Object.assign(this, { def, i, id, start, end })
    let keys = def.camera
    if (!keys) throw new Error(`scene "${id}" has no camera`)
    this.cuts = []; this.seen = () => [0]; this.mood = () => def.mood
    if (typeof keys === 'function') { this.cam = keys; return }
    if (!Array.isArray(keys)) keys = [keys]
    if (keys.length === 1) keys = [{ ...keys[0], t: start }, { ...keys[0], t: end, cut: undefined }] // one key: it stays there
    const a = start - 0.2, b = end + 0.2 // it is on its way before it is seen and after
    keys = keys.map((k, j) => ({ ...k, t: k.t ?? a + ((b - a) * j) / (keys.length - 1) }))
    const { at, seen, cuts, mood } = shots(keys, def.round ? circle : glide, { hand: def.hand ?? 1 })
    this.cam = at; this.seen = seen; this.cuts = cuts; this.mood = (shot) => mood(shot) || def.mood
  }
  build(sets) {
    const { def } = this
    const parcel = (made) => { const all = listOf(made); return { all, ground: all.map((o) => o.ground || o.userData?.ground).find(Boolean) } }
    const once = (f) => { if (!sets.has(f)) sets.set(f, parcel(f())); return sets.get(f) }
    this.set = def.set ? once(def.set) : { all: [] }
    this.extras = parcel(typeof def.extras === 'function' ? def.extras() : def.extras)
    const ground = def.ground || this.extras.ground || this.set.ground || (() => 0)
    this.cast = (def.cast || []).map((c, i) => new Actor(c, i, this, this.cam, ground))
    this.things = [...this.set.all, ...this.extras.all]
    this.group = new THREE.Group()
    for (const o of this.extras.all) { const g = objectOf(o); if (g) this.group.add(g) }
    for (const a of this.cast) for (const c of a.cards) this.group.add(c.group)
  }
  /** Everything that stands in this scene is in the picture, and nothing else. */
  show(scene) {
    for (const o of this.set.all) { const g = objectOf(o); if (g) scene.add(g) }
    scene.add(this.group)
  }
  hide(scene) {
    for (const o of this.set.all) { const g = objectOf(o); if (g) scene.remove(g) }
    scene.remove(this.group)
  }
  fires() {
    const out = [], v = new THREE.Vector3()
    for (const o of this.things) for (const f of [o, ...(o.fires || [])]) if (f instanceof Fire && f.group.visible && f.l) { f.group.getWorldPosition(v); out.push({ x: v.x, y: v.y, z: v.z, reach: f.l.distance || 9, k: 0.75 * min(1.3, f.power / 14) * f.bright }) }
    return out
  }
  close() { for (const a of this.cast) a.close(); for (const o of this.extras.all) { const g = objectOf(o); if (g) freeAll(g) } this.group = null }
}

/** Several places, one flight: the camera goes from one to the next, or changes there with a `cut` in a key. Everything stands in one world (`set`), and each piece brings its own people and
 *  things for the seconds it lasts. base: what the whole shot has (set, mood, ...). pieces: [{ from, to, at: [x, z] where the piece's own middle is, camera, cast, extras, update, alone }].
 *  alone: while one shot melts into the next, this piece is only seen in the shots whose keys it has, so nobody stands in the old picture who belongs to the new one.
 *  Give it to the first scene of the shot and let the others go on in it: { hook: take(...), guards: 'hook', towers: 'hook' }. */
export function take(base, pieces) {
  const camera = [], cast = [], spans = [], groups = [], mine = pieces.map(() => new Set()); let shots = 0
  for (const p of pieces) {
    const [ox, oz] = p.at || [0, 0], by = (q) => (q.length > 2 && typeof q[2] === 'number' ? [q[0] + ox, q[1], q[2] + oz] : [q[0] + ox, q[1] + oz]), from = p.from ?? -1e9, to = p.to ?? 1e9, first = cast.length
    for (const k of listOf(p.camera)) { if (k.cut != null && camera.length) shots++; mine[spans.length].add(shots); camera.push({ ...k, look: by(k.look), pos: by(k.pos), round: k.round && [k.round[0] + ox, k.round[1], k.round[2] + oz, ...k.round.slice(3)] }) }
    for (const c of p.cast || []) cast.push({ ...c, from: max(c.from ?? from, from), to: min(c.to ?? to, to), at: typeof c.at === 'function' ? (t) => by(c.at(t)) : by(c.at || [0, 0]), copies: c.copies?.map(([x, z, o]) => [x + ox, z + oz, o]) })
    spans.push([first, cast.length, from, to])
  }
  return {
    round: true, drift: false, ...base, camera, cast,
    extras: () => pieces.flatMap((p, i) => {
      const made = listOf(typeof p.extras === 'function' ? p.extras() : p.extras), [, , from, to] = spans[i], group = (groups[i] = new THREE.Group()); group.position.set(p.at?.[0] || 0, 0, p.at?.[1] || 0)
      for (const o of made) { const g = objectOf(o); if (g) group.add(g) }
      return { group, fires: made.flatMap((o) => (o instanceof Fire ? [o] : o.fires || [])), update(t, q) { const on = (group.visible = t >= from && t < to); for (const o of made) { const g = objectOf(o); if (o instanceof Fire) g.visible = on; if (on) o.update?.(t, q) } } }
    }).concat(listOf(typeof base.extras === 'function' ? base.extras() : base.extras)),
    update(t, o) { base.update?.(t, o); pieces.forEach((p, i) => { const [a, b, from, to] = spans[i]; if (t < from || t >= to) return; p.update?.(t, { ...o, cast: o.cast.slice(a, b) }); if (p.alone && o.shot != null && !mine[i].has(o.shot)) { groups[i].visible = false; for (const q of o.cast.slice(a, b)) for (const k of q.cards) k.group.visible = false } }) },
  }
}

/** The whole film.
 *  timing: scenes.json, from scripts/scenes.py. words: words.fixed.json. scenes: { id: what is in it }. A scene that is another scene's id goes on in the same flight.
 *  samples: pictures averaged in a frame. captions: false, or your own [[text, second], ...]. */
export function film({ timing, words = [], scenes, samples = 28, shutter = 0.42, captions: caps, caption = {}, size = [1080, 1920], look = {} }) {
  const fps = timing.fps || 30, parts = [], T = timing.scenes, names = [] // names: every scene of the timing, also the ones that go on in another one's flight
  for (const s of T) {
    const def = scenes[s.id], last = parts.at(-1); names.push({ id: s.id, start: s.start, end: s.end, missing: def == null, on: typeof def === 'string' })
    if (def == null) { parts.push({ id: s.id, start: s.start, end: s.end, missing: true }); continue }
    if (typeof def === 'string') { if (!last || last.id !== def) throw new Error(`scene "${s.id}" goes on from "${def}", but "${last?.id}" is before it`); last.end = s.end; continue }
    parts.push({ id: s.id, start: s.start, end: s.end, def })
  }
  const known = parts.map((p, i) => (p.missing ? null : new Part(p.def, i, p.id, p.start, p.end)))
  const list = caps === false ? [] : caps || captions(words)
  const journey = new Journey({
    start: parts[0].start, end: parts.at(-1).end,
    trips: parts.slice(1).map((q, i) => { const { out, in: back, melt, ...way } = parts[i].def?.leave || {}, times = { out, in: back, melt }; for (const k in times) if (times[k] == null) delete times[k]; return { by: Object.keys(way).length ? way : LEAVE[i % LEAVE.length], ...times, at: q.start, into: q.def?.arrive } }),
    drifts: parts.map((p, i) => (p.def?.drift === false ? null : p.def?.drift || DRIFT[i % 2])),
  })
  const span = shutter / fps, live = new Set(), sets = new Map(); let S, cv, c, shown

  /** shot: which of the scene's shots; without it, the one that is on at t. */
  const camera = (part, t, shot) => journey.move(part.cam(t, shot), t, part.i)
  /** How much of the picture's width goes by in a frame: of what stands far behind, of what the camera looks at, or at the edges when it comes closer. Flying round something counts once. */
  const speed = (part, t) => {
    const [n] = part.seen(t), a = camera(part, t - 0.5 / fps, n), b = camera(part, t + 0.5 / fps, n), wide = 2 * tan((a.fov * rad) / 2) * (picture.W / picture.H)
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(a.q).multiplyScalar(a.focus).add(a.p).sub(b.p), d = f.length()
    return max(a.q.angleTo(b.q), new THREE.Vector3(0, 0, -1).applyQuaternion(b.q).angleTo(f), (abs(Math.log(d / a.focus)) * wide) / 2) / wide
  }
  /** The same with everything added up: what stands close smears more. */
  const rush = (part, t, n) => {
    const a = camera(part, t - 0.5 / fps, n), b = camera(part, t + 0.5 / fps, n), wide = 2 * tan((a.fov * rad) / 2) * (picture.W / picture.H)
    return (a.q.angleTo(b.q) + a.p.distanceTo(b.p) / max(1, a.focus)) / wide
  }
  function shoot(part, t, n, shot) {
    if (!part) return blank()
    if (!live.has(part)) { part.build(sets); live.add(part) }
    if (shown !== part) { shown?.hide(S.scene); part.show(S.scene); shown = part }
    const mood = moodAt(part.mood(shot) || 'day', t), dim = typeof part.def.dim === 'function' ? part.def.dim(t) : part.def.dim ?? 1
    setMood(S, mood, dim)
    for (const [k, v] of Object.entries(look)) S.grade.u[k].value = v
    const cast = part.cast.filter((a) => { const on = a.seen(t); for (const k of a.cards) k.group.visible = on; return on })
    const fires = part.fires()
    for (const a of cast) { a.ready(t, span); a.light(mood.people, fires) }
    const place = (st) => {
      const k = camera(part, st, shot)
      for (const o of part.things) o.update?.(st, k.q)
      for (const a of cast) a.update(st, t, span)
      part.def.update?.(st, { camera: k, scene: S.scene, studio: S, cast: part.cast, now: t, shot })
      return k
    }
    const more = clamp(1 + rush(part, t, shot) * 40, 1, 3)
    return S.frame(t, place, { samples: round(n * more), shutter, cards: cast.flatMap((a) => a.cards) })
  }
  /** Lays a scene over the picture: one shot of it, or two while one melts into the next. */
  const lay = (part, t, n, k) => { const [a, b, u] = part ? part.seen(t) : [0]; const put = (shot, q) => { const cv2 = shoot(part, t, n, shot); c.globalAlpha = q; c.drawImage(cv2, 0, 0); c.globalAlpha = 1 }; if (b == null || k < 1) put(b != null && u > 0.5 ? b : a, k); else { put(a, 1); put(b, u) } }
  let empty
  const blank = () => { empty ??= document.createElement('canvas'); empty.width = picture.W; empty.height = picture.H; const e = empty.getContext('2d'); e.fillStyle = '#5b5f78'; e.fillRect(0, 0, picture.W, picture.H); return empty }
  /** Lets go of scenes that are long over, and of places no later scene plays in, so that a film of twenty scenes fits in the graphics card. A place that is needed again after all is built again. */
  const tidy = (seen) => {
    for (const p of live) if (p !== shown && !seen.some((i) => abs(i - p.i) < 2)) { p.close(); live.delete(p) }
    for (const [f, made] of sets) if (!known.some((p) => p?.def.set === f && (live.has(p) || p.i > seen.at(-1)))) { for (const o of made.all) { const g = objectOf(o); if (g) freeAll(g) } sets.delete(f) }
  }

  return {
    fps, frames: timing.frames ?? round(parts.at(-1).end * fps), size, list, journey,
    scenes: names,
    /** Where the picture changes inside a scene, and for how many frames both are seen. */
    cuts: known.flatMap((p) => p?.cuts || []),
    /** Gets the picture ready. scale 0.5: a draft at half the size. */
    open(scale = 1) {
      setSize(round(size[0] * scale), round(size[1] * scale)); S = new Studio()
      cv = document.createElement('canvas'); cv.width = picture.W; cv.height = picture.H; c = cv.getContext('2d')
    },
    /** One frame, as a canvas. */
    draw(i, { samples: n = samples, text = true } = {}) {
      const t = i / fps, [a, b, u] = journey.seen(t)
      lay(known[a], t, n, 1)
      if (b != null) lay(known[b], t, n, u)
      if (text) say(c, list, t, { fps, ...caption })
      tidy(b == null ? [a] : [a, b])
      return cv
    },
    /** The camera's speed at every frame, in % of the picture's width, to find a trip that is too fast. */
    speeds() { const out = []; for (let i = 0; i < this.frames; i++) { const p = known[journey.seen(i / fps)[0]]; out.push(p ? speed(p, i / fps) * 100 : 0) } return out },
  }
}
