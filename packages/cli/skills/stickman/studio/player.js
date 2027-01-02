// Draws the film into the page: quickly while something moves, finely as soon as nothing does. While it plays, the voice is the clock.
import { THREE } from 'kit'
export class Player {
  constructor(F, view) {
    Object.assign(this, { F, D: F.direct, view, c: view.getContext('2d'), t: 0, playing: false, loop: false, text: true, dirty: true, fine: false, moved: 0, thumbs: [], serial: 0, see: { shot: null, cast: new Map(), cam: null }, cost: 0, on: {} })
    this.tick = this.tick.bind(this)
  }
  /** The voice: the first of these files that is there. Without one the film plays in silence. */
  async sound(...urls) { try { let r; for (const u of urls) { r = await fetch(u); if (r.ok) break } if (!r.ok) return; this.ctx = new AudioContext(); this.voice = await this.ctx.decodeAudioData(await r.arrayBuffer()) } catch (e) { console.warn('no voice:', e) } }
  get shot() { return this.D.list.findLast((S) => this.t >= S.start - 1e-4) || this.D.list[0] }
  /** One picture when it stands still: melting from one shot into the next is only seen while it plays. */
  still() { for (const q of this.F.journey.trips) q.melt = 0 }
  /** After the direction changed. */
  apply() { this.D.refresh(); if (!this.playing) this.still(); this.redraw() }
  redraw() { this.dirty = true; this.fine = false; this.moved = performance.now() }
  seek(t) { const was = this.playing; if (was) this.hush(); this.t = Math.min(this.D.end - 0.002, Math.max(0, t)); if (was) this.speak(); this.redraw(); this.on.time?.() }
  speak() {
    this.began = { t: this.t, at: performance.now() }; if (!this.voice) return
    this.ctx.resume(); this.src = this.ctx.createBufferSource(); this.src.buffer = this.voice; this.src.connect(this.ctx.destination); this.src.start(0, Math.min(this.t, this.voice.duration)); this.began.ctx = this.ctx.currentTime
  }
  hush() { try { this.src?.stop() } catch { /* it was over */ } this.src = null }
  clock() { const b = this.began, real = (performance.now() - b.at) / 1000; return b.t + (this.src && this.ctx.state === 'running' ? Math.max(0, this.ctx.currentTime - b.ctx - Math.min(0.2, this.ctx.outputLatency || 0)) : real) }
  play() { if (this.playing) return; if (this.t > this.D.end - 0.05) this.t = 0; this.only = this.shot; this.playing = true; this.D.refresh(); this.speak(); this.on.play?.() }
  stop() { if (!this.playing) return; this.playing = false; this.hush(); this.still(); this.redraw(); this.on.play?.() }
  draw(n) {
    const a = performance.now(), cv = this.F.draw(this.t * this.F.fps, { samples: n, text: this.text }); if (this.view.width !== cv.width) { this.view.width = cv.width; this.view.height = cv.height } this.c.drawImage(cv, 0, 0); this.serial++
    const s = this.D.seen; this.see = { shot: s.shot, cast: s.cast, cam: s.studio.cam.clone() }; this.cost = this.cost * 0.8 + (performance.now() - a) * 0.2
  }
  tick() {
    requestAnimationFrame(this.tick); const now = performance.now()
    if (this.playing) {
      let t = this.clock(); const S = this.only, end = this.loop ? S.end - 0.01 : this.D.end
      if (t >= end) { if (this.loop) { this.hush(); this.t = S.start; this.speak(); t = this.t } else { this.t = this.D.end - 0.002; this.stop(); this.on.time?.(); return } }
      this.t = t; this.draw(1); this.on.time?.(); return
    }
    if (this.dirty) { this.dirty = false; this.draw(2); this.on.drawn?.() }
    else if (!this.fine && now - this.moved > 180) { this.fine = true; this.draw(10); this.on.drawn?.() }
    else if (this.fine && !this.held && this.thumbs.length && now - this.moved > 700) this.thumb(this.thumbs.shift())
  }
  /** A small picture of a shot for the strip. */
  thumb(S) {
    const cv = document.createElement('canvas'); cv.width = 108; cv.height = 192
    cv.getContext('2d').drawImage(this.F.draw((S.start + (S.end - S.start) * 0.6) * this.F.fps, { samples: 2, text: false }), 0, 0, 108, 192); this.on.thumb?.(S, cv.toDataURL('image/jpeg', 0.8))
    if (S === this.shot) this.draw(10) // its people were moved to where they are in the small picture
  }

  // ---- what is where in the picture
  card(key) { const a = this.see.cast.get(key); return a && a.cards[0].group.visible ? a.cards[0] : null }
  /** Where the ink of somebody is, on a small copy of their card. */
  ink(card) {
    if (card.inked?.serial === this.serial) return card.inked
    const w = 104, h = Math.round((104 * card.h) / card.w), cv = (this.small ??= document.createElement('canvas')); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
    const c = cv.getContext('2d', { willReadFrequently: true }); c.clearRect(0, 0, w, h); c.drawImage(card.cv, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); let x0 = w, x1 = -1, y0 = h, y1 = -1
    for (let i = 0; i < a.length; i++) if (d[i * 4 + 3] > 40) { const x = i % w, y = (i / w) | 0; a[i] = 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    return (card.inked = { serial: this.serial, w, h, a, box: x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] })
  }
  /** Somebody's place in the picture: [left, top, right, bottom], each 0-1. */
  box(key) {
    const card = this.card(key), b = card && this.ink(card).box; if (!b) return null
    const P = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([u, v]) => card.mesh.localToWorld(new THREE.Vector3((u - 0.5) * card.w, (1 - v) * card.h - card.feet, 0)).project(this.see.cam)); if (P.some((p) => p.z > 1)) return null
    const X = P.map((p) => (p.x + 1) / 2), Y = P.map((p) => (1 - p.y) / 2); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]
  }
  /** Who is at this point of the picture (0-1, from the top left). */
  pick(x, y) {
    if (!this.see.cam) return null
    const ray = (this.ray ??= new THREE.Raycaster()); ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.see.cam); let best = null
    for (const key of this.see.cast.keys()) {
      const card = this.card(key); if (!card) continue
      for (const h of ray.intersectObject(card.mesh, false)) {
        const { a, w, h: H } = this.ink(card), u = Math.floor(h.uv.x * w), v = Math.floor((1 - h.uv.y) * H); let hit = false
        for (let i = -2; i <= 2 && !hit; i++) for (let j = -2; j <= 2; j++) if (a[(v + i) * w + u + j]) { hit = true; break }
        if (hit && (!best || h.distance < best.distance)) best = { key, distance: h.distance }
      }
    }
    return best
  }
}
