import * as T from "three";
import type { bike } from "./bikes.ts";

function softTexture() {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 128;
  const ctx = surface.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.28, "#ffffff9a");
  gradient.addColorStop(0.62, "#ffffff35");
  gradient.addColorStop(1, "#ffffff00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(surface);
}

export function lights() {
  const map = softTexture();
  const shadow = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, map, opacity: 0.87, depthWrite: false });
  const tail = new T.SpriteMaterial({
    map,
    color: 0xff2309,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const flame = new T.SpriteMaterial({
    map,
    color: 0x24c7ff,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const floor = new T.PlaneGeometry(1.55, 3.15);
  return (b: ReturnType<typeof bike>) => {
    const contact = new T.Mesh(floor, shadow);
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.027;
    b.root.add(contact);
    const glow = new T.Sprite(tail);
    glow.position.set(0, 0, 0.63);
    glow.scale.set(0.68, 0.29, 1);
    b.cowl.add(glow);
    const jets = new T.Group();
    for (const side of b.outlets) {
      const halo = new T.Sprite(flame);
      halo.position.set(0.246 * side, b.exhaustHeight + 0.027, 1.08);
      halo.scale.set(0.43, 0.52, 1);
      const core = new T.Mesh(
        new T.ConeGeometry(0.051, 0.43, 10),
        new T.MeshBasicMaterial({
          color: 0x91edff,
          transparent: true,
          opacity: 0.84,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      core.rotation.x = 1.32;
      core.position.set(0.246 * side, b.exhaustHeight + 0.05, 1.156);
      jets.add(halo, core);
    }
    b.lean.add(jets);
    return jets;
  };
}
