// A film as a list of shots whose every camera, person, pose and light can be changed from outside: by direction.json, which the director's desk
// (scripts/desk.py) writes while the user drags things about. film.py reads the same file, so the finished pictures are what the desk showed.
//
// A shot: { id, at: second, hard: true for a hard cut, mood, dim, set: a place of its own, cam: [key, ...], move, cast: { name: {...} }, extras, update }
//   cam key: [[x, y, z] it looks at, distance, degrees to the right, degrees up, { fov, roll, u: 0-1 where in the shot, ease: how the way up to here goes, a name in MOTIONS }]
//   move: { wait: seconds the camera stands still first, speed: 1 arrives as the shot ends, 2 in half that time, motion: a name in MOTIONS }, or nothing: evenly, all through the shot
//   cast: { who, act, at, dir, size, from, to, lit, copies } a person; dir: which way they face in the world, or a function of time: 0 towards +z, 90 to the right, 180 away, 270 to the left.
//         Or { name, draw(c, t), at, card, flip } a thing.
// direction.json: { shots: { id: { cam, move, shift, cut, mood, ok, cast: { name: { who, act, face, dir, size, hide, flip, pos: [[dx, dy, dz] at the start, the same at the end] } }, added: [{ key, who, act, at, dir }] } }, comments: [...] }
import { THREE } from './world/base.js'
import { circle } from './world/camera.js'
import { MOODS } from './world/mood.js'
import { at as put, blob, line, path } from './ink.js'
import { FACES, leg } from './stick.js'
import { MOVES, act, play } from './moves.js'
import { film, view } from './stage.js'
/** Whether the film is open at the desk: then every picture is drawn for changing, not for keeping. Asked when the film is made; the desk loads the kit before it. */
const atDesk = () => !!globalThis.STUDIO
const FPS = 30, GUESTS = 4, EMPTY = Object.freeze({}), cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), snap = (t) => Math.round(t * FPS) / FPS, deg = 180 / Math.PI, list_ = (x) => (x == null ? [] : Array.isArray(x) ? x.flatMap(list_) : [x])
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
/** A shoe seen from the toe or, back, from the heel. */
const toe = (c, col, back) => { blob(c, path((p) => { p.moveTo(-0.105, -0.03); p.bezierCurveTo(-0.125, -0.19, -0.06, -0.2, 0, -0.2); p.bezierCurveTo(0.06, -0.2, 0.125, -0.19, 0.105, -0.03); p.closePath() }), col, { lw: 0.034 }); if (back) line(c, [[0, -0.19], [0, -0.06]], 0.016); else line(c, [[-0.085, -0.1], [0, -0.125], [0.085, -0.1]], 0.016); blob(c, path((p) => p.roundRect(-0.115, -0.055, 0.23, 0.055, 0.02)), '#fffaf0', { lw: 0.022, dx: 0 }) }
/** For a move that asks for it (toUs: true): somebody who walks towards us or away from us (a: how far they are turned from the camera): the legs of the kit go left and right, as from the side; here they go to us and back, one foot low and big, the other high and small. */
const facing = (p, a, ch) => {
  const s = Math.abs(Math.sin(a / deg)), c = Math.cos(a / deg), E = p.legs; if (!p.toUs || s > 0.62 || p.noLegs || E?.L?.flip == null || E?.R?.flip == null || (p.crouch || 0) > 0.6) return p
  const hip = -ch.legs + (p.crouch || 0), h = ch.hips ?? 0.16, hx = p.hipX || 0, L = [[-1, E.L], [1, E.R]].map(([k, q]) => { const near = q.to[0] * c, x = k * (h + 0.03) + q.to[0] * s, y = Math.min(0, q.to[1] * 0.9 + near * 0.36 - 0.11); return { k, near, x, y, up: Math.max(0, -q.to[1]), S: [k * h + hx, hip - 0.1], T: [x, y - 0.12] } }).sort((m, n) => m.near - n.near)
  const old = p.before; return { ...p, noLegs: true, before: (g) => { old?.(g); g.save(); if (p.y) g.translate(0, -p.y); for (const { k, near, x, y, up, S, T } of L) { leg(g, S, [(S[0] + T[0]) / 2 + k * (0.05 + 0.35 * up), (S[1] + T[1]) / 2 - 0.3 * up], T); put(g, x, y, k * 0.06, 1 + 0.45 * near, () => toe(g, ch.toes || '#f2f0ea', c < 0)) } g.restore() } }
}
/** From behind, hands that are in front of somebody are out of sight. */
const hidden = (p) => { if (p.near) return p; const A = {}; for (const k of ['L', 'R']) A[k] = { ...(p.arms?.[k] || {}), z: -1 }; if (!p.arms?.L) delete A.L; if (!p.arms?.R) delete A.R; return { ...p, arms: A, held: p.held && ((c, z) => z === -1 && p.held(c, 1)) } }
/** A camera key as the desk keeps it. */
const keyOf = ([look, dist, az = 0, el = 6, { fov = 44, roll = 0, u, ease } = {}], i, all) => ({ look, dist, az, el, fov, roll, u: u ?? i / Math.max(1, all.length - 1), ...(ease ? { ease } : {}) })

/** How a camera's speed goes, from standing still to standing still again: f(0-1 of its time) = 0-1 of its way. Out: off at once, then slower and slower. */
const course = (speed) => { const N = 200, sum = [0]; for (let i = 0; i < N; i++) sum.push(sum[i] + speed((i + 0.5) / N)); return (u) => { const x = cl(u) * N, i = Math.min(N - 1, Math.floor(x)); return (sum[i] + (sum[i + 1] - sum[i]) * (x - i)) / sum[N] } }
const soon = (u, w = 0.16) => { const x = cl(u / w); return x * x * (3 - 2 * x) }
export const MOTIONS = { even: (u) => cl(u), out: course((u) => soon(u) * (1 - u) ** 2), in: course((u) => soon(1 - u, 0.34) * u ** 2), both: course((u) => u * (1 - u)) }
/** A camera that waits or has arrived is still held by a hand. */
const held = (k, t, hand) => { const s = (f, p) => Math.sin(6.2832 * f * t + p), H = hand * 0.012; k.p.x += H * (s(0.43, 1) + 0.5 * s(0.97, 4)); k.p.y += H * (s(0.37, 2) + 0.5 * s(1.1, 0)); k.p.z += H * s(0.31, 3); k.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(hand * 0.0022 * s(0.52, 1), hand * 0.0026 * s(0.41, 5), hand * 0.003 * s(0.33, 2), 'YXZ'))); return k }

/** What the user changed at the desk, for `directed({ direction: await direction() })`. Nothing, as long as nobody has opened it. */
export const direction = async () => { if (atDesk()) return globalThis.STUDIO.direction; const r = await fetch(new URL('direction.json', globalThis.FILM_URL || location.href)); return r.ok ? r.json() : null }

/** What is wrong with the shots, in words: a name that is not there would otherwise be somebody else, standing still. */
const check = (shots, end, people, moves, moods) => {
  const no = (S, what) => { throw new Error(`shot "${S.id}": ${what}`) }, have = (o) => Object.keys(o).join(', '), ids = new Set()
  if (!shots?.length || !(end > 0)) throw new Error('directed({ ... }) needs `shots` and `end`, the second the film is over')
  shots.forEach((S, i) => {
    if (!S.id || ids.has(S.id)) throw new Error(`every shot needs an id of its own; number ${i + 1} has ${S.id ? `"${S.id}" again` : 'none'}`); ids.add(S.id)
    if (!(S.at >= 0) || S.at >= end || (i && S.at <= shots[i - 1].at)) no(S, `it begins at ${S.at}: each shot begins after the one before it and before the end (${end}). A phrase that is said twice? at('...', { after: second })`)
    if (!S.cam?.length) no(S, 'it has no camera: cam: [[[x, y, z], distance, right, up], ...]')
    if (typeof S.mood === 'string' && !moods[S.mood]) no(S, `there is no mood "${S.mood}"; there are ${have(moods)}`)
    for (const m of [S.move?.motion, ...S.cam.map((k) => k[4]?.ease)]) if (m && !MOTIONS[m]) no(S, `a camera goes ${have(MOTIONS)}, not "${m}"`)
    for (const [key, q] of Object.entries(S.cast || {})) { if (q.draw) continue; if (!people[q.who]) no(S, `"${key}" is nobody: who is one of ${have(people)}`); for (const a of Array.isArray(q.act) ? q.act.map((x) => x[1]) : [q.act]) if (typeof a === 'string' && !moves[a]) no(S, `"${key}" can't "${a}"; there are ${have(moves)}`) }
  })
}

/** The film. set: a function that builds the place all shots share. people, moves, moods: by name, yours on top of the kit's. words: for the captions. end: the second it is over.
 *  direction: what the desk wrote. room: { x: [left, right], z: [back, front] } for the desk's map. always(t, { shot, mood, ... }): what goes on in every shot. */
export function directed({ shots, end, words, set, people, moves = {}, moods = {}, names = {}, room, direction: saved, size = [1080, 1920], always, ...rest }) {
  const LIVE = atDesk(); check(shots, end, people, { ...MOVES, ...moves }, { ...MOODS, ...moods })
  const state = { data: saved?.shots ? saved : { shots: {}, comments: [] } }, all = { ...MOVES, ...moves }, light = { ...MOODS, ...moods }
  const over = (S) => state.data.shots?.[S.id] || EMPTY
  const list = shots.map((s, i) => ({ ...s, i, base: snap(s.at), cam: s.cam.map(keyOf), cast: s.cast || {} })), last = snap(end)
  /** The seconds of every shot, with the cuts the user has moved. A shot keeps .4 s at least. */
  const time = () => {
    let was = 0
    list.forEach((S, i) => { S.start = i ? snap(Math.max(was + 0.4, S.base + (over(S).shift || 0))) : 0; was = S.start }); let next = last
    for (const S of [...list].reverse()) { S.end = next; S.start = S.i ? Math.min(S.start, next - 0.4) : 0; next = S.start }
  }
  time()
  const melt = (S) => ((over(S).cut ?? (S.hard ? 'hard' : 'soft')) === 'hard' ? 0 : 0.1)

  /** A place is built once, however many shots play in it. Its ground is kept: whoever has no height of their own stands on it. */
  const grounds = new Map(), built = new Map(), flat = () => 0
  const placed = (f) => { if (!f) return; if (!built.has(f)) built.set(f, () => { const made = f(), g = list_(made).map((o) => o.ground || o.userData?.ground).find(Boolean); if (g) grounds.set(f, g); return made }); return built.get(f) }
  const three = (S, p) => (p.length > 2 ? p : [p[0], (grounds.get(S.set || set) || flat)(p[0], p[1]), p[1]])

  const keys = (S) => over(S).cam || S.cam
  const pace = (S) => ({ wait: 0, speed: 1, motion: 'even', ...S.move, ...over(S).move })
  /** Where on its way (0-1) the camera of a shot is at second t, and when it is there (the end of the shot, if it never gets there). */
  const own = (k) => (k?.ease && k.ease !== 'even' ? MOTIONS[k.ease] : null), row = (S) => [...keys(S)].sort((a, b) => a.u - b.u)
  const along = (S, t) => {
    const { wait, speed, motion } = pace(S), w = Math.min(wait, S.end - S.start - 0.2), u = (MOTIONS[motion] || MOTIONS.even)(((t - S.start - w) * speed) / (S.end - S.start - w))
    const K = row(S), i = K.findIndex((k) => k.u >= u), a = K[i - 1], b = K[i], f = a && b.u > a.u && own(b); return f ? a.u + (b.u - a.u) * f((u - a.u) / (b.u - a.u)) : u
  }
  const when = (S, u) => { let a = S.start, b = S.end; if (along(S, b) <= u) { if (along(S, b) < u - 1e-6) return b } for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (along(S, m) < u - 1e-6) a = m; else b = m } return b }
  const flight = (S) => {
    const K = keys(S), M = JSON.stringify(pace(S)); if (S.fly && S.K === K && S.M === M && S.a === S.start && S.b === S.end) return S.fly
    Object.assign(S, { K, M, a: S.start, b: S.end }); const q = row(S), on = q.length > 1 ? q : [q[0], { ...q[0], u: 1 }], { wait, speed, motion } = pace(S), even = !wait && speed === 1 && motion === 'even' && !on.some(own)
    const way = (ks, o) => circle(ks.map((k) => view(k.look, Math.max(0.3, k.dist), k.az, k.el, { t: S.start + k.u * (S.end - S.start), fov: k.fov, roll: k.roll, lens: k.lens ?? 0.014, slow: k.slow })), o)
    if (even) return (S.fly = way(on, { hand: 0.55, on: 0.3 }))
    // a way with a motion of its own is flown by itself; the ways before and after it come to rest where they meet it
    const parts = []; let from = 0; on.forEach((k, i) => { if (i && own(k)) { if (i - 1 > from) parts.push([from, i - 1]); parts.push([i - 1, i]); from = i } }); if (from < on.length - 1) parts.push([from, on.length - 1])
    const fly = parts.map(([a, b], n) => ({ end: on[b].u, f: way(on.slice(a, b + 1).map((k, i, all) => ({ ...k, slow: !own(on[b]) && ((i === 0 && n) || (i === all.length - 1 && n < parts.length - 1)) ? 0 : 1 })), { hand: 0 }) }))
    return (S.fly = (t) => { const u = along(S, t); return held((fly.find((p) => u <= p.end) || fly.at(-1)).f(S.start + u * (S.end - S.start)), t, 0.55) })
  }

  /** Somebody of the cast as he is now: what the film says, with the user's changes on top. */
  const now = (S, key) => {
    const guest = /^g\d$/.test(key) && !S.cast[key], base = guest ? over(S).added?.find((g) => g.key === key) : S.cast[key], o = over(S).cast?.[key]
    if (!base) return null
    const C = (S.cache ??= new Map()), c = C.get(key); if (c && c.base === base && c.o === o) return c.v
    const v = { dir: 0, size: 1, ...base, ...o }; C.set(key, { base, o, v }); return v
  }
  const place = (S, key, t) => {
    const q = now(S, key); if (!q) return [0, -50, 0]
    const p = three(S, typeof q.at === 'function' ? q.at(t) : q.at || [0, 0]); if (!q.pos) return p
    const u = cl((t - S.start) / (S.end - S.start)), [a, b] = q.pos; return p.map((x, i) => x + a[i] + (b[i] - a[i]) * u)
  }
  const doing = (S, q) => {
    const C = (S.acts ??= new Map()), from = S.start - 0.15, id = q.act ?? 'stand', c = C.get(id); if (c && c.from === from) return c.m
    const one = (m) => (typeof m === 'string' ? all[m] || all.stand : m), m = Array.isArray(id) ? play(id.map(([t, x, o]) => [t, one(x), o])) : play([[from, one(id)]]); C.set(id, { from, m }); return m
  }
  const dir = (S, key, t) => { const d = now(S, key)?.dir; return (typeof d === 'function' ? d(t) : d) || 0 }
  /** Which side of somebody the camera sees: turned right (as drawn), turned left (flip), or from behind. */
  const side = (S, key, t) => { const q = now(S, key), p = place(S, key, t), k = flight(S)(t).p, a = wrap(dir(S, key, t) - Math.atan2(k.x - p[0], k.z - p[2]) * deg); return { a, back: Math.abs(a) > 118, flip: a < -12 && a > -168 } }

  const entry = (S, key, base) => {
    const q0 = now(S, key) || { size: 1 }
    return {
      at: (t) => place(S, key, t), size: q0.size, copies: base?.copies, lit: base?.lit, roll: base?.roll, steps: LIVE ? 1 : base?.steps, card: { ...base?.card, ...(LIVE ? { ppu: base?.card?.live || 330 } : {}) },
      draw(c, t, { now: clock }) {
        const q = now(S, key); if (!q || q.hide) return
        if (q.draw) { if (q.flip) c.scale(-1, 1); return q.draw(c, t, { now: clock, shot: S }) }
        const ch = people[q.who] || Object.values(people)[0], m = doing(S, q), see = side(S, key, clock); if (see.flip) c.scale(-1, 1)
        const f = (x, who) => { const p0 = m.f(x, who), h = p0.head || {}, p = facing(see.back && !h.front ? hidden(p0) : p0, see.a, who || ch); return { ...p, turned: see.a, face: q.face ? FACES[q.face] : p.face, head: { ...h, turn: (h.turn ?? 0.35) * cl(Math.abs(Math.sin(see.a / deg)) * 1.5, 0.3, 1) * (1 - Math.min(1, Math.abs(h.look || 0))) + (h.look || 0) * (see.flip ? -1 : 1), back: !h.front && (see.back || h.back) } } }
        act(c, ch, { f }, t, { off: q.off ?? S.i * 0.3 + key.length * 0.37, clock })
      },
    }
  }

  const seen = { shot: null, cast: new Map(), camera: null, studio: null }
  const scenes = {}
  for (const S of list) {
    const guests = LIVE ? Array.from({ length: GUESTS }, (_, i) => `g${i}`) : (over(S).added || []).map((g) => g.key), who = [...Object.keys(S.cast), ...guests]; S.who = who
    scenes[S.id] = {
      set: placed(S.set || set), dim: S.dim, drift: false, leave: { pan: 0, melt: list[S.i + 1] ? melt(list[S.i + 1]) : 0 }, camera: (t) => flight(S)(t), extras: S.extras,
      mood: () => light[over(S).mood] || (typeof S.mood === 'string' ? light[S.mood] : S.mood) || light.day,
      cast: who.map((key) => entry(S, key, S.cast[key])),
      update(t, o) {
        o.cast.forEach((a, i) => { const q = now(S, who[i]), on = !!q && !q.hide && t >= (q.from ?? -1e9) && t < (q.to ?? 1e9); if (LIVE && on !== a.from < 0) { a.from = on ? -1e9 : 1e9; if (on) { a.ready(t, 0.01); a.update(t, t, 0.01) } } a.cards.forEach((k, j) => { k.group.visible = on; if (on && !j) k.group.scale.setScalar(q.size ?? 1) }) })
        always?.(t, { ...o, shot: S, mood: over(S).mood || S.mood }); S.update?.(t, { ...o, shot: S })
        if (LIVE) Object.assign(seen, { shot: S, camera: o.camera, studio: o.studio, cast: new Map(who.map((k, i) => [k, o.cast[i]])) })
      },
    }
  }
  const F = film({ timing: { fps: FPS, frames: Math.round(last * FPS), scenes: list.map(({ id, start, end: e }) => ({ id, start, end: e })) }, words, scenes, size, ...rest })
  /** Everything the director's desk needs. */
  F.direct = {
    state, list, people, names, moves: all, own: Object.keys(moves), moods: light, lights: [...new Set([...Object.keys(moods), ...Object.keys(MOODS)])], room, faces: FACES, guests: GUESTS, words, end: last, seen, keys, now, place, dir, side, flight, pace, along, when, motions: Object.keys(MOTIONS), mood: (S) => over(S).mood || (typeof S.mood === 'string' ? S.mood : ''),
    /** After a change: the cuts move at once, everything else is read while it is drawn. */
    refresh() { time(); list.slice(1).forEach((S, i) => { F.journey.trips[i].at = S.start; F.journey.trips[i].melt = melt(S); F.journey.at[i + 1] = S.start }) },
  }
  return F
}
