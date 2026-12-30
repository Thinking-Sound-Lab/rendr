// An ink drawing standing in the 3D world. The card turns to face the camera; a second, invisible card faces the sun and throws the shadow.
// The drawing itself is flat; the card lights it: a warm edge on the side of the sun, cool shade on the other side, and the warmth of a fire or of gold nearby.
import { THREE, texture } from './base.js'
export class Card {
  /** w, h: size in head widths; feet: how far the ground is above the card's lower edge; ppu: canvas pixels per head width. */
  constructor({ w = 5, h = 5, feet = 0.5, ppu = 200, shadow = true } = {}) {
    Object.assign(this, { w, h, feet, ppu, tint: new THREE.Color(1, 1, 1) })
    this.cv = document.createElement('canvas'); this.cv.width = Math.round(w * ppu); this.cv.height = Math.round(h * ppu); this.c = this.cv.getContext('2d')
    this.map = texture(this.cv); this.map.generateMipmaps = true; this.map.minFilter = THREE.LinearMipmapLinearFilter
    const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - feet, 0); this.group = new THREE.Group()
    /** sun: the bright edge; shade: what the far side is multiplied by; fire: light from something near, at `fireAt` (x, y above the feet, reach). */
    this.light = { uL: { value: new THREE.Vector2(0, 1) }, uSize: { value: new THREE.Vector3(w, h, feet) }, uSun: { value: new THREE.Color(0, 0, 0) }, uShade: { value: new THREE.Color(1, 1, 1) }, uFire: { value: new THREE.Color(0, 0, 0) }, uFireAt: { value: new THREE.Vector3(0, 0, 1) } }
    this.mat = new THREE.MeshBasicMaterial({ map: this.map, alphaTest: 0.5, side: THREE.DoubleSide, color: this.tint }); this.mesh = new THREE.Mesh(g, this.mat); this.group.add(this.mesh); const L = this.light
    this.mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, L); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uL; uniform vec3 uSize, uSun, uShade, uFire, uFireAt;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 d = uL / uSize.xy; float lit = 0.0, dark = 0.0; for (int i = 1; i <= 6; i++) { float r = 0.045 * float(i); lit += 1.0 - texture2D(map, vMapUv + d * r).a; dark += 1.0 - texture2D(map, vMapUv - d * r * 1.9).a; } lit /= 6.0; dark /= 6.0;
        vec2 p = (vMapUv - vec2(0.5, 0.0)) * uSize.xy - vec2(0.0, uSize.z) - uFireAt.xy; vec3 base = diffuseColor.rgb;
        diffuseColor.rgb = base * mix(vec3(1.0), uShade, dark * (1.0 - lit)) + (base + 0.03) * uSun * lit * lit + (base + 0.015) * uFire * exp(-dot(p, p) / (uFireAt.z * uFireAt.z)); }`) }
    this.mat.customProgramCacheKey = () => 'card'
    if (shadow) { this.shade = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, map: this.map, alphaTest: 0.5, side: THREE.DoubleSide })); this.shade.castShadow = true; this.group.add(this.shade) }
  }
  /** How this card is lit; leave something out to keep it. */
  lit({ tint, sun, shade, fire, at }) { const set = (c, v) => v && c.setRGB(...v), L = this.light; set(this.tint, tint); set(this.mat.color, tint); set(L.uSun.value, sun); set(L.uShade.value, shade); set(L.uFire.value, fire); if (at) L.uFireAt.value.set(...at); return this }
  /** Draw with the feet at (0, 0), in head widths, y downwards. */
  draw(f) { const { c, cv, ppu } = this; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(ppu, 0, 0, ppu, cv.width / 2, (this.h - this.feet) * ppu); f(c); this.map.needsUpdate = true; return this }
  /** Another card with the same picture (crowds). */
  copy() { const o = Object.create(Card.prototype); Object.assign(o, this, { group: this.group.clone(), tint: this.tint }); o.mesh = o.group.children[0]; o.shade = o.group.children[1]; return o }
  at(x, y, z, s = 1) { this.group.position.set(x, y, z); this.group.scale.setScalar(s); return this }
  face(cam, sun) { const p = this.group.position, a = Math.atan2(cam.x - p.x, cam.z - p.z); this.mesh.rotation.set(0, a, this.roll || 0); this.light.uL.value.set(sun.x * Math.cos(a) - sun.z * Math.sin(a), 0.55 * sun.y + 0.1).normalize(); if (this.shade) this.shade.rotation.y = Math.atan2(sun.x, sun.z) }
}
