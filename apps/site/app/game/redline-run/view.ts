import * as T from "three";
import { lights } from "./effects.ts";
import { bike } from "./bikes.ts";
import { desert } from "./desert.ts";
import { rangeHint } from "./contact.ts";
import { contact, strikePhase } from "./pose.ts";
import { Parts } from "./geometry.ts";
import { center, clamp, height, pitch, slope } from "./track.ts";
import type { Race } from "./race.ts";

function sedan(color: number, material: T.Material) {
  const parts = new Parts();
  parts.box(color, [0, 0.61, 0], [1.91, 0.74, 4.26], [0, 0, 0], 0.147);
  parts.box(0x283443, [0, 1.04, 0.11], [1.72, 0.9, 2.6], [0, 0, 0], 0.33);
  parts.box(color, [0, 1.477, 0.17], [1.55, 0.086, 1.86], [0, 0, 0], 0.04);
  for (const side of [-1, 1]) {
    parts.box(color, [side * 0.832, 1.167, 0.15], [0.08, 0.561, 0.12]);
    for (const end of [-1, 1]) {
      parts.box(0x25232a, [0, 0.45, end * 2.115], [1.92, 0.17, 0.117]);
      parts.box(0xe3ded2, [0, 0.631, end * 2.14], [0.45, 0.16, 0.05]);
      parts.box(end > 0 ? 0xd02113 : 0xfff6d7, [side * 0.63, 0.773, end * 2.113], [0.47, 0.166, 0.059]);
      parts.rod(0x13151e, [side * 0.8, 0.336, end * 1.335], [side * 0.98, 0.336, end * 1.335], 0.336, 0.336, 16);
      parts.rod(0x919398, [side * 0.98, 0.336, end * 1.335], [side * 0.99, 0.336, end * 1.335], 0.21, 0.21, 16);
    }
  }
  return parts.mesh(material);
}

export function createView(canvas: HTMLCanvasElement, frame: HTMLElement, targets: HTMLElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(53, 1, 0.08, 800);
  const mirror = new T.PerspectiveCamera(23, 4, 0.15, 800);
  const environment = desert(scene, () => {
    dirty = true;
  });
  const paint = new T.MeshPhongMaterial({ vertexColors: true, shininess: 34, specular: 0x53505a });
  const fabric = new T.MeshPhongMaterial({ vertexColors: true, shininess: 14, specular: 0x25232a });
  const metal = new T.MeshPhongMaterial({ vertexColors: true, shininess: 65, specular: 0xc8cbdb });
  const bikes = Array.from({ length: 8 }, (_, i) => bike(i, paint, metal, fabric));
  const jets = bikes.map(lights());
  const vehicles = [0xc5311b, 0x254971, 0xb6a999, 0xefad32, 0xe2dfcb].map((c) => sedan(c, paint));
  const traffic = Array.from({ length: 34 }, (_, i) => vehicles[i % vehicles.length]!.clone());
  scene.add(...bikes.map((b) => b.root), ...traffic);

  const rear = new T.WebGLRenderTarget(512, 128);
  const overlay = new T.Scene();
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const mask = document.createElement("canvas");
  mask.width = 512;
  mask.height = 128;
  const ctx = mask.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.roundRect(0, 0, 512, 128, [23, 23, 39, 39]);
  ctx.fill();
  const glass = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: rear.texture,
      side: T.DoubleSide,
      alphaMap: new T.CanvasTexture(mask),
      alphaTest: 0.5,
    }),
  );
  glass.scale.x = -1;
  overlay.add(glass);
  let width = 0,
    h = 0,
    dirty = true;
  const rect = new T.Vector4();
  function resize() {
    dirty = true;
    width = canvas.clientWidth;
    h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(1.6, window.devicePixelRatio, 1920 / width));
    renderer.setSize(width, h, false);
    camera.aspect = width / h;
    const area = frame.getBoundingClientRect();
    rect.set(area.left, h - area.bottom, area.width, area.height).round();
    mirror.aspect = area.width / area.height;
    mirror.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let lastMirror = -1;
  let previousRace: Race | undefined,
    previousTime = -1;
  const marker = new T.Vector3();
  const hint = rangeHint();
  function draw(race: Race, remainder: number) {
    const time = race.time + remainder;
    if (!dirty && previousRace === race && previousTime === time) return;
    previousRace = race;
    previousTime = time;
    // The display and the 90 Hz simulation rarely line up. Continue each
    // trajectory for the fractional tick without advancing collisions or AI.
    const riders = race.riders.map((r) => ({
      ...r,
      s: r.s + r.v * remainder,
      x: r.x + (r.vx + r.impulse) * remainder,
      attack: Math.max(0, r.attack - remainder),
    }));
    const p = riders[0]!;
    environment(p.s);
    for (const r of riders) {
      const b = bikes[r.id]!;
      jets[r.id]!.visible = r.boosting;
      b.root.visible = Math.abs(p.s - r.s) < 235 && (!r.place || !r.id);
      if (!b.root.visible) continue;
      const pose = b.pose(r, time);
      b.root.position.copy(pose.root);
      b.root.rotation.copy(pose.facing);
      b.lean.rotation.copy(pose.roll);
      b.lean.position.copy(pose.offset);
      for (const wheel of b.wheels) wheel.rotation.x = -r.s / 0.326;
    }
    race.traffic.forEach((car, i) => {
      const mesh = traffic[i]!;
      const s = car.s + car.v * remainder;
      mesh.visible = Math.abs(s - p.s) < 305;
      if (!mesh.visible) return;
      mesh.position.set(center(s) + car.x, height(s), -s);
      mesh.rotation.set(pitch(s), -Math.atan(slope(s)), 0, "YXZ");
      if (car.v < 0) mesh.rotateY(Math.PI);
    });
    const yaw = -Math.atan(slope(p.s));
    const back = 5.87 + Math.max(0, 1.32 - camera.aspect) * 3.5;
    const shake = p.stagger > 0 ? 0.04 * Math.sin(time * 84) : 0;
    const motion = clamp(p.v / 60, 0, 1);
    camera.position.set(center(p.s - back) + p.x - 0.09 * p.vx, height(p.s - back) + 2.43 + shake, -p.s + back);
    camera.rotation.set(pitch(p.s) - 0.085, yaw - p.vx * 0.009, -p.vx * 0.006, "YXZ");
    camera.fov = 51 + motion * 4 + Math.max(0, p.v - 56) * 0.33;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (const r of riders.slice(1)) {
      const pin = targets.children[r.id - 1] as HTMLElement;
      const range = r.s - p.s;
      const visible = range > -1.6 && range < 42 && r.fall <= 0 && !r.place;
      pin.hidden = !visible;
      if (!visible) continue;
      const pos = bikes[r.id]!.root.position;
      marker.set(pos.x, pos.y + 1.96, pos.z).project(camera);
      const close = hint(p, r, time);
      pin.dataset.moves = close;
      const incoming =
        r.targetId === p.id && !r.landed && !r.interruptedAt && strikePhase(r) < contact && r.stagger <= 0;
      pin.className = incoming ? "incoming" : close ? "in-range" : "";
      pin.style.transform = `translate(${((marker.x + 1) * width) / 2}px, ${((1 - marker.y) * h) / 2}px) scale(${clamp(1 - range / 36, 0.6, 1)})`;
      pin.style.setProperty("--hp", r.hp + "%");
    }
    if (dirty || lastMirror > race.time || race.time - lastMirror > 0.065 || !race.time) {
      mirror.position.set(center(p.s) + p.x, height(p.s) + 1.67, -p.s + 1.17);
      mirror.rotation.set(-pitch(p.s) - 0.064, Math.PI + yaw, 0, "YXZ");
      renderer.setRenderTarget(rear);
      renderer.shadowMap.autoUpdate = false;
      renderer.render(scene, mirror);
      renderer.shadowMap.autoUpdate = true;
      renderer.setRenderTarget(null);
      lastMirror = race.time;
    }
    // A trailing rider or a car passing between the camera and the player's
    // bike should be visible in the mirror without blocking the road ahead.
    for (const r of riders) {
      if (r.s < p.s - 1.8 && Math.abs(r.x - p.x) < 1.16) bikes[r.id]!.root.visible = false;
    }
    race.traffic.forEach((car, i) => {
      if (car.s < p.s - 2.85 && Math.abs(car.x - p.x) < 1.55) traffic[i]!.visible = false;
    });
    dirty = false;
    renderer.setViewport(0, 0, width, h);
    renderer.render(scene, camera);
    renderer.setViewport(rect);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(overlay, flat);
    renderer.autoClear = true;
  }
  return {
    draw,
    dispose() {
      observer.disconnect();
      for (const group of [scene, overlay])
        group.traverse((obj) => {
          if (obj instanceof T.Mesh || obj instanceof T.Sprite) {
            obj.geometry.dispose();
            obj.material.map?.dispose();
            obj.material.alphaMap?.dispose();
            obj.material.dispose();
          }
          if (obj instanceof T.DirectionalLight) obj.shadow.dispose();
        });
      rear.dispose();
      renderer.dispose();
    },
  };
}
