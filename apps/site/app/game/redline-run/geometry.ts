import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type Point = [number, number, number];
export type Paint = T.ColorRepresentation;

// Combine the rigid parts of each object into one draw. Moving joints get their own batch.
export class Parts {
  pieces: T.BufferGeometry[] = [];

  add(shape: T.BufferGeometry, color: Paint, pos: Point, rotation: Point = [0, 0, 0]) {
    const part = shape.index ? shape.toNonIndexed() : shape;
    part
      .rotateX(rotation[0])
      .rotateY(rotation[1])
      .rotateZ(rotation[2])
      .translate(...pos);
    const tint = new T.Color(color);
    const colors = new Float32Array(part.attributes.position!.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute("color", new T.BufferAttribute(colors, 3));
    this.pieces.push(part);
  }

  box(color: Paint, pos: Point, size: Point, rotation?: Point, radius = 0) {
    this.add(radius ? new RoundedBoxGeometry(...size, 1, radius) : new T.BoxGeometry(...size), color, pos, rotation);
  }

  oval(color: Paint, pos: Point, radii: Point, rotation?: Point) {
    this.add(new T.SphereGeometry(1, 16, 12).scale(...radii), color, pos, rotation);
  }

  rod(color: Paint, a: Point, b: Point, r: number, end = r, sides = 10) {
    const start = new T.Vector3(...a);
    const delta = new T.Vector3(...b).sub(start);
    const shape = new T.CylinderGeometry(end, r, delta.length(), sides);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.clone().normalize()));
    this.add(shape, color, start.addScaledVector(delta, 0.5).toArray());
  }

  mesh(material: T.Material, shadow = true) {
    const mesh = new T.Mesh(mergeGeometries(this.pieces), material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}

export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Each ring specifies height, half-width, half-depth and fore/aft offset.
// The UV seam faces forward so prints wrap continuously across the rider's back.
export function loft(rings: [number, number, number, number][], sides = 24) {
  const positions = [],
    uv = [],
    indices = [];
  const bottom = rings[0]![0],
    height = rings.at(-1)![0] - bottom;
  for (const [j, [y, width, depth, z]] of rings.entries()) {
    for (let i = 0; i <= sides; i++) {
      const u = i / sides,
        angle = (u - 0.5) * Math.PI * 2;
      positions.push(width * Math.sin(angle), y, z + depth * Math.cos(angle));
      uv.push(u, (y - bottom) / height);
      if (j && i) {
        const n = positions.length / 3 - 1,
          m = n - sides - 1;
        indices.push(m - 1, m, n, m - 1, n, n - 1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
