import * as T from "three";
import { Parts, randomSequence } from "./geometry.ts";
import { center, finish, height, shoulder, slope } from "./track.ts";

function texture(name: string, invalidate: () => void, repeat = true) {
  const map = new T.TextureLoader().load(`/game/${name}.webp`, invalidate);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  if (repeat) map.wrapT = T.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

function skyDome(invalidate: () => void) {
  const map = texture("sky", invalidate, false);
  map.repeat.y = 2048 / 832;
  map.offset.set(-0.11, -976 / 832);
  const dome = new T.Mesh(
    new T.SphereGeometry(620, 64, 32),
    new T.MeshBasicMaterial({ side: T.BackSide, map, fog: false, depthWrite: false }),
  );
  dome.renderOrder = -10;
  return dome;
}

// One continuous cross section. Wider, rougher shoulders give way to foothills.
function strip(start: number, left: number, right: number, tile: number, material: T.Material) {
  const vertices = [],
    uv = [],
    indices = [];
  const columns = tile === 8 ? 1 : 24;
  for (let j = 0; j <= 50; j++) {
    const s = start + j * 2;
    for (let i = 0; i <= columns; i++) {
      const x = left + (right - left) * (i / columns) ** 2;
      const outer = Math.max(0, Math.abs(x) - 8);
      const y = outer * (0.16 + 0.09 * Math.sin(s * 0.105 + x) + 0.08 * Math.sin(s * 0.03 + x * 0.25));
      vertices.push(center(s) + x, height(s) + y - (columns === 1 ? 0 : 0.035), -s);
      uv.push(x / tile, s / tile);
      if (j && i) {
        const n = vertices.length / 3 - 1,
          m = n - columns - 1;
        indices.push(m - 1, m, n, m - 1, n, n - 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// Irregular rings at different heights describe scree, vertical faces and ledges.
function mesa(seed: number) {
  const random = randomSequence(seed);
  const sides = 32,
    vertices = [],
    uv = [],
    colors = [],
    indices = [];
  const profile = [
    [-0.1, 1],
    [0.12, 0.84],
    [0.24, 0.69],
    [0.29, 0.68],
    [0.32, 0.61],
    [0.37, 0.59],
    [0.39, 0.54],
    [0.55, 0.5],
    [0.57, 0.46],
    [0.77, 0.45],
    [0.79, 0.43],
    [0.94, 0.42],
    [1, 0.39],
    [1, 0],
  ];
  const flutes = Array.from({ length: sides }, () => 0.85 + random() * 0.29);
  const top = flutes.map(() => random() * 0.05);
  for (const [j, ring] of profile.entries()) {
    const shade = 0.7 + random() * 0.52;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const radius = ring[1]! * (flutes[i % sides]! + 0.12 * Math.sin(3 * a + seed) + 0.04 * random());
      const y = ring[0]! + top[i % sides]! + 0.01 * Math.cos(a * 4);
      vertices.push(radius * Math.cos(a), y, radius * Math.sin(a));
      uv.push((5 * i) / sides, y * 3);
      colors.push(shade, shade, shade);
      if (j && i) {
        const n = vertices.length / 3 - 1,
          m = n - sides - 1;
        indices.push(m - 1, n, m, m - 1, n - 1, n);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function props(start: number, mat: T.Material) {
  const random = randomSequence(start + 4482);
  const parts = new Parts();
  const line = (x: number, s: number, length: number, w: number, color: string) => {
    const dx = center(s + length) - center(s);
    const dy = height(s + length) - height(s);
    parts.box(
      color,
      [center(s) + dx / 2 + x, height(s) + dy / 2 + 0.006, -s - length / 2],
      [w, 0.009, Math.hypot(dx, dy, length) + 0.018],
      [Math.atan(dy / length), -Math.atan(dx / length), 0],
    );
  };
  for (const side of [-1, 1]) {
    for (let s = start; s < start + 100; s += 2) {
      line(side * 0.115, s, 2, 0.109, "#ffb317");
      line(side * 5.51, s, 2, 0.148, "#fff6dd");
      if (s % 10 === 0) line(side * 2.8, s, 2, 0.11, "#fff6dd");
      if (s % 20 === 0) {
        const x = center(s) + side * 6.38,
          y = height(s);
        parts.box(0xf4deba, [x, y + 0.38, -s], [0.11, 0.78, 0.1]);
        parts.box(0x241b23, [x, y + 0.63, -s], [0.12, 0.16, 0.11]);
        parts.box(0xff8113, [x, y + 0.64, -s], [0.085, 0.07, 0.12]);
      }
    }
    for (let i = 0; i < 50; i++) {
      const s = start + random() * 100,
        d = 6.9 + random() * 15;
      const x = center(s) + side * d,
        y = height(s) + Math.max(0, d - 8) * 0.11;
      const scale = 0.12 + random() ** 3 * (d - 6) * 0.27;
      parts.add(
        new T.DodecahedronGeometry(scale).scale(1, 0.68, 0.86),
        random() > 0.5 ? 0xb96641 : 0x954732,
        [x, y, -s],
        [0, random() * 6, random()],
      );
      if (i % 3 === 0) {
        for (let n = 0; n < 8; n++) {
          const a = n * 0.785;
          parts.rod(
            n % 2 ? 0x877037 : 0x55522a,
            [x + 1, y - 0.18, -s],
            [x + 1 + Math.cos(a) * 0.45, y + 0.15 + random() * 0.55, -s + Math.sin(a) * 0.45],
            0.13,
            0.012,
            4,
          );
        }
      }
    }
    for (let j = 0; j < 4; j++) {
      const s = start + j * 25 + random() * 13,
        x = center(s) + side * (8.6 + 3 * random());
      const y = height(s),
        h = 2.3 + random() * 2.3;
      parts.rod(0x456042, [x, y - 0.35, -s], [x, y + h, -s], 0.21, 0.138);
      parts.oval(0x456042, [x, y + h, -s], [0.138, 0.17, 0.138]);
      for (let n = 0; n < 9; n++) {
        const a = n * 0.698;
        parts.rod(
          0x67814d,
          [x + 0.204 * Math.cos(a), y - 0.35, -s + 0.204 * Math.sin(a)],
          [x + 0.135 * Math.cos(a), y + h, -s + 0.135 * Math.sin(a)],
          0.02,
          0.014,
          4,
        );
      }
      for (const sign of [-1, 1]) {
        const at = y + h * (0.35 + random() * 0.28);
        parts.rod(0x405939, [x, at, -s], [x + sign * 0.53, at + 0.28, -s], 0.12);
        parts.oval(0x486943, [x + sign * 0.53, at + 1.18, -s], [0.09, 0.13, 0.09]);
        parts.rod(0x486943, [x + sign * 0.53, at + 0.21, -s], [x + sign * 0.53, at + 1.18, -s], 0.124, 0.09);
      }
    }
  }
  for (let s = start + 11; s < start + 100; s += 50) {
    const x = center(s) - 7.75,
      y = height(s);
    parts.rod(0x4e3025, [x, y - 0.25, -s], [x, y + 8.2, -s], 0.16, 0.104);
    for (const h of [7, 7.83]) {
      parts.box(0x463228, [x, y + h, -s], [2.95, 0.13, 0.16]);
      for (const offset of [-1.28, 1.28]) {
        parts.rod(0x272735, [x + offset, y + h, -s], [x + offset, y + h + 0.28, -s], 0.065);
        function wire(t: number): [number, number, number] {
          return [
            x + offset + (center(s + 50) - center(s)) * t,
            y + h + 0.27 + (height(s + 50) - y) * t - 1.16 * Math.sin(t * Math.PI),
            -s - 50 * t,
          ];
        }
        for (let i = 0; i < 8; i++) parts.rod(0x332533, wire(i / 8), wire((i + 1) / 8), 0.021, 0.021, 4);
      }
    }
  }
  for (let s = start + 24; s < start + 100; s += 16) {
    const curve = slope(s + 20) - slope(s - 20);
    if (Math.abs(curve) < 0.13) continue;
    const side = -Math.sign(curve),
      x = center(s) + 6.65 * side,
      y = height(s);
    parts.box(0x54483c, [x, y + 1, -s], [0.08, 2, 0.08]);
    parts.box(0x211e20, [x, y + 1.65, -s], [1.05, 1.32, 0.06]);
    parts.box(0xffb412, [x, y + 1.65, -s], [0.99, 1.26, 0.07]);
    for (const k of [-1, 1])
      parts.box(0x1d1821, [x, y + 1.65 + k * 0.23, -s], [0.32, 0.7, 0.085], [0, 0, -side * k * 0.77]);
  }
  return parts.mesh(mat);
}

export function desert(scene: T.Scene, invalidate: () => void) {
  const road = new T.MeshPhongMaterial({ map: texture("road", invalidate), specular: 0x171318, shininess: 11 });
  const sand = new T.MeshLambertMaterial({ map: texture("sand", invalidate), side: T.DoubleSide });
  const painted = new T.MeshLambertMaterial({ vertexColors: true });
  const rock = new T.MeshLambertMaterial({ map: texture("rock", invalidate), vertexColors: true, flatShading: true });
  const formations = Array.from({ length: 9 }, (_, i) => mesa(i * 38212));
  const dome = skyDome(invalidate);
  const sections = new Map<number, T.Group>();
  scene.add(dome);
  scene.fog = new T.FogExp2(0xffc9a3, 0.0058);
  scene.add(new T.HemisphereLight(0xf5f5ff, 0xebbcad, 1.92));
  const sun = new T.DirectionalLight(0xffe1bd, 3.12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 23, bottom: -23, near: 1, far: 125 });
  sun.shadow.normalBias = 0.021;
  sun.shadow.bias = -0.00024;
  scene.add(sun, sun.target);

  function section(start: number) {
    const group = new T.Group();
    const random = randomSequence(19985 + start * 61);
    group.add(strip(start, -shoulder, shoulder, 8, road), props(start, painted));
    for (const side of [-1, 1]) {
      group.add(strip(start, side * 5.74, side * 110, 6, sand));
      for (let j = 0; j < 14; j++) {
        const s = start + random() * 100;
        const width = j < 7 ? random() * 14 + 4 : 13 + random() * 44;
        const distance = width * 1.2 + (j < 7 ? 11 + random() * 21 : 28 + random() * 75);
        const mesh = new T.Mesh(formations[j % formations.length], rock);
        mesh.scale.set(width, width * (0.39 + random() * 1.02), width * (0.6 + random() * 0.7));
        mesh.position.set(center(s) + side * distance, height(s) - 1, -s);
        mesh.rotation.y = random() * Math.PI;
        group.add(mesh);
      }
    }
    if (start === finish) {
      const flag = new Parts();
      for (const x of [-6, 6]) flag.box(0x262631, [center(start) + x, height(start) + 3, -start], [0.2, 6, 0.2]);
      for (let i = 0; i < 24; i++)
        for (let j = 0; j < 3; j++) {
          flag.box(
            (i + j) % 2 ? 0xffffff : 0x15151a,
            [center(start) + i * 0.5 - 5.75, height(start) + 5 + j * 0.5, -start],
            [0.5, 0.5, 0.1],
          );
        }
      group.add(flag.mesh(painted));
    }
    scene.add(group);
    return group;
  }
  return (s: number) => {
    const current = 100 * Math.floor(s / 100);
    for (let i = -3; i <= 4; i++) {
      const start = current + i * 100;
      if (!sections.has(start)) sections.set(start, section(start));
    }
    for (const [start, group] of sections) {
      if (start < current - 300 || start > current + 400) {
        scene.remove(group);
        for (const mesh of group.children)
          if (mesh instanceof T.Mesh && mesh.material !== rock) mesh.geometry.dispose();
        sections.delete(start);
      }
    }
    dome.position.set(center(s), height(s), -s);
    sun.target.position.set(center(s), height(s), -s - 9);
    sun.position.copy(sun.target.position).add(new T.Vector3(-39, 29, -22));
  };
}
