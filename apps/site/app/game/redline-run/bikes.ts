import * as T from "three";
import { buildRider, numbers } from "./rider.ts";
import { loft, Parts } from "./geometry.ts";

const black = 0x14151e,
  rubber = 0x101018,
  steel = 0x9698a3,
  chrome = 0xd9d5c5;
const paint = [0xd82414, 0xe7951a, 0x166de9, 0x22815e, 0x9143ae, 0xd9581b, 0x0298b4, 0xe0d9d4];
const half = Math.PI / 2;

function wheel(mat: T.Material, rear: boolean, color: number) {
  const parts = new Parts();
  const width = rear ? 0.116 : 0.078;
  parts.add(new T.TorusGeometry(0.326 - width, width, 12, 36), rubber, [0, 0, 0], [0, half, 0]);
  parts.rod(black, [-width * 0.68, 0, 0], [width * 0.68, 0, 0], 0.21, 0.21, 32);
  for (const side of [-1, 1]) {
    parts.add(new T.TorusGeometry(0.196, 0.012, 6, 28), color, [side * width * 0.72, 0, 0], [0, half, 0]);
    parts.rod(steel, [0, 0, 0], [side * width, 0, 0], 0.127, 0.127, 24);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      parts.rod(black, [side * width, 0, 0], [side * width * 0.74, 0.19 * Math.cos(a), 0.19 * Math.sin(a)], 0.022);
    }
  }
  if (rear) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      for (const side of [-1, 1]) {
        parts.rod(
          0x252531,
          [0.015 * side, 0.323 * Math.cos(a), 0.323 * Math.sin(a)],
          [0.082 * side, 0.292 * Math.cos(a + 0.1), 0.292 * Math.sin(a + 0.1)],
          0.005,
          0.006,
          4,
        );
      }
    }
  }
  const mesh = parts.mesh(mat);
  mesh.position.set(0, 0.328, rear ? 0.71 : -0.76);
  return mesh;
}

function plate(id: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e4dfc9";
  ctx.fillRect(0, 0, 256, 112);
  ctx.fillStyle = "#9a2315";
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillStyle = "#191728";
  ctx.textAlign = "center";
  ctx.font = "900 86px monospace";
  ctx.fillText("RL " + numbers[id], 128, 97, 231);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(new T.PlaneGeometry(0.197, 0.091), new T.MeshPhongMaterial({ map }));
  mesh.position.set(0, -0.183, 0.6);
  mesh.rotation.x = -0.36;
  return mesh;
}

export function bike(id: number, material: T.Material, metal: T.Material, fabric: T.Material) {
  const color = paint[id % paint.length]!;
  const body = new Parts(),
    hardware = new Parts();
  const style = id % 3;
  const outlets = style === 1 ? [1] : [-1, 1];
  const exhaustHeight = [0.54, 0.48, 0.605][style]!;
  const root = new T.Group(),
    lean = new T.Group();
  root.add(lean);
  const wheels = [wheel(material, true, color), wheel(material, false, color)];
  lean.add(...wheels);
  body.box(black, [0, 0.45, -0.1], [0.48, 0.53, 0.81], [0, 0, 0], 0.09);
  body.oval(color, [0, 0.84, -0.32], [0.29, 0.248, 0.44]);
  body.box(black, [0, 0.79, 0.21], [0.44, 0.15, 0.76], [-0.09, 0, 0], 0.06);
  body.oval(color, [0, 0.83, -0.77], [0.33, 0.32, 0.24], [-0.33, 0, 0]);
  body.oval(black, [0, 1.05, -0.67], [0.27, 0.226, 0.105], [0.64, 0, 0]);
  body.rod(steel, [-0.476, 1.024, -0.48], [0.476, 1.024, -0.48], 0.024);
  // The tail narrows from the seat to the lamp. Each chassis has its own
  // upsweep, number plate bracket, pillion cowl and silencer arrangement.
  const rake = [0.18, 0.055, 0.24][style]!;
  const tail = new Parts();
  tail.add(
    loft([
      [0, 0.195, 0.062, 0],
      [0.17, 0.224, 0.096, 0],
      [0.36, 0.191, 0.088, 0],
      [0.52, 0.166, 0.061, 0],
      [0.59, 0.131, 0.031, 0],
      [0.596, 0, 0, 0],
    ]),
    style === 1 ? black : color,
    [0, 0, 0],
    [half, 0, 0],
  );
  tail.box(black, [0, 0.064, 0.208], [0.343, 0.092, 0.422], [0, 0, 0], 0.046);
  tail.box(black, [0, -0.046, 0.461], [0.306, 0.094, 0.194], [0, 0, 0], 0.036);
  tail.box(black, [0, -0.109, 0.51], [0.062, 0.147, 0.067], [-0.39, 0, 0]);
  tail.box(black, [0, -0.183, 0.582], [0.216, 0.114, 0.027], [-0.36, 0, 0], 0.012);
  tail.box(0x691216, [0, -0.004, 0.579], [0.287, 0.069, 0.028], [0, 0, 0], 0.013);
  for (const side of [-1, 1]) {
    tail.rod(black, [side * 0.094, -0.083, 0.49], [side * 0.23, -0.083, 0.502], 0.014);
    tail.oval(0xff7f09, [side * 0.231, -0.083, 0.51], [0.04, 0.017, 0.02]);
    tail.rod(black, [side * 0.189, 0, 0.14], [side * 0.151, 0.021, 0.466], 0.014);
    tail.rod(steel, [side * 0.172, -0.002, 0.14], [side * 0.136, 0.024, 0.466], 0.009);
  }
  const cowl = tail.mesh(material);
  cowl.position.set(0, 0.77, 0.386);
  cowl.rotation.x = -rake;
  lean.add(cowl);
  const led = new Parts();
  for (const side of [-1, 1]) {
    for (let j = 0; j < (style === 1 ? 1 : 2); j++) {
      led.box(
        0xff3119,
        [side * 0.073, -0.019 + j * 0.025, 0.591],
        [0.124, 0.017, 0.014],
        [0, 0, side * (style === 1 ? 0 : 0.16)],
        0.006,
      );
    }
  }
  const lamp = led.mesh(new T.MeshBasicMaterial({ vertexColors: true }), false);
  cowl.add(lamp, plate(id));
  // Rear hugger, spring, chain drive and axle caps.
  body.add(new T.TorusGeometry(0.338, 0.04, 7, 24, 1.98).scale(1, 1, 2.95), black, [0, 0.328, 0.71], [0.11, half, 0]);
  for (let i = 0; i < 7; i++)
    hardware.add(
      new T.TorusGeometry(0.055, 0.008, 5, 12),
      0xdf9735,
      [0, 0.443 + i * 0.034, 0.49 - i * 0.014],
      [1.19, 0, 0],
    );
  for (const side of outlets) {
    const x = 0.246 * side,
      y = exhaustHeight;
    hardware.rod(steel, [x, 0.299, 0.31], [x, y - 0.014, 0.921], 0.067, 0.084, 16);
    body.rod(0x292932, [x, 0.328, 0.408], [x, y - 0.038, 0.841], 0.077, 0.084, 18);
    hardware.rod(chrome, [x, y - 0.04, 0.834], [x, y - 0.035, 0.854], 0.087, 0.087, 18);
    hardware.rod(steel, [x, y - 0.014, 0.921], [x, y - 0.002, 0.936], 0.086, 0.073, 24);
    hardware.rod(chrome, [x, y - 0.002, 0.936], [x, y, 0.953], 0.073, 0.067, 24);
    for (let bolt = 0; bolt < 6; bolt++) {
      const a = (bolt * Math.PI) / 3;
      const dx = x + 0.067 * Math.cos(a),
        dy = y + 0.067 * Math.sin(a);
      hardware.rod(black, [dx, dy, 0.95], [dx, dy, 0.955], 0.005, 0.005, 6);
    }
    body.rod(rubber, [x, y, 0.949], [x, y + 0.001, 0.96], 0.056, 0.056, 22);
    hardware.rod(steel, [side * 0.166, 0.684, 0.52], [x, y - 0.033, 0.727], 0.016);
  }
  for (const side of [-1, 1]) {
    const x = (v: number) => side * v;
    body.rod(0xe7b350, [x(0.112), 0.33, -0.76], [x(0.112), 1.035, -0.493], 0.041);
    body.rod(steel, [x(0.15), 0.336, 0.71], [x(0.172), 0.465, -0.06], 0.061);
    body.rod(steel, [x(0.133), 0.329, 0.71], [x(0.193), 0.329, 0.71], 0.047);
    body.rod(black, [x(0.159), 0.716, 0.737], [x(0.196), 0.429, 0.09], 0.031);
    body.rod(0xc28b44, [x(0.091), 0.72, 0.4], [x(0.119), 0.377, 0.572], 0.044);
    body.rod(steel, [x(0.165), 0.287, -0.23], [x(0.239), 0.393, 0.469], 0.047);
    body.rod(steel, [x(0.143), 0.34, 0.233], [x(0.352), 0.34, 0.233], 0.03);
    body.box(color, [x(0.234), 0.628, -0.394], [0.104, 0.38, 0.595], [-0.39, 0, 0], 0.047);
    body.rod(black, [x(0.332), 1.046, -0.566], [x(0.486), 1.16, -0.65], 0.014);
    body.box(black, [x(0.493), 1.164, -0.65], [0.166, 0.099, 0.067], [0, 0, x(0.16)], 0.028);
    hardware.box(steel, [x(0.493), 1.164, -0.61], [0.129, 0.069, 0.011], [0, 0, x(0.16)]);
    hardware.rod(chrome, [x(0.151), 0.328, 0.71], [x(0.175), 0.328, 0.71], 0.033, 0.033, 6);
    hardware.rod(steel, [x(0.148), 0.207, 0.71], [x(0.148), 0.307, 0.077], 0.012);
    hardware.rod(steel, [x(0.148), 0.449, 0.71], [x(0.148), 0.423, 0.077], 0.012);
    body.rod(black, [x(0.318), 1.024, -0.48], [x(0.461), 1.024, -0.48], 0.032);
  }
  lean.add(body.mesh(material), hardware.mesh(metal));
  const light = new T.Mesh(new T.BoxGeometry(0.329, 0.082, 0.05), new T.MeshBasicMaterial({ color: 0xfff2ce }));
  light.position.set(0, 0.837, -1);
  lean.add(light);
  const { rig, pose } = buildRider(id, color, fabric, material);
  lean.add(rig);
  return { root, lean, wheels, pose, cowl, outlets, exhaustHeight };
}
