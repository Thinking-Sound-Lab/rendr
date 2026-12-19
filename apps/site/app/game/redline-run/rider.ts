import * as T from "three";
import { loft, Parts, randomSequence } from "./geometry.ts";
import { riderPose } from "./pose.ts";
import type { Rider } from "./race.ts";

const leather = 0x25232a,
  trim = 0x101116,
  alloy = 0x898788,
  ivory = 0xece5d5;
export const numbers = ["07", "24", "51", "13", "92", "36", "18", "45"];

function jacket(id: number, color: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const accent = "#" + color.toString(16).padStart(6, "0");
  const light = id === 2 || id === 5;
  ctx.fillStyle = light ? "#d0ccc0" : ["#211f25", "#332720", "#18212d", "#182b28"][id % 4]!;
  ctx.fillRect(0, 0, 1024, 512);
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(512, 0);
    ctx.scale(sign, 1);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(360, 0);
    ctx.lineTo(300, 470);
    ctx.lineTo(123, 470);
    ctx.lineTo(157, 202);
    ctx.lineTo(105, 130);
    ctx.lineTo(0, 93);
    ctx.fill();
    ctx.strokeStyle = "#ebdfca";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(126, 445);
    ctx.lineTo(170, 202);
    ctx.lineTo(117, 120);
    ctx.lineTo(0, 80);
    ctx.stroke();
    ctx.strokeStyle = "#111217";
    ctx.lineWidth = 19;
    ctx.beginPath();
    ctx.moveTo(133, 473);
    ctx.lineTo(199, 289);
    ctx.lineTo(248, 176);
    ctx.stroke();
    ctx.restore();
  }
  // Curved leather panels, stitched seams and the accordion stretch panel.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(512, 0);
    ctx.scale(side, 1);
    if (id % 3 !== 0) {
      ctx.fillStyle = id % 3 === 1 ? "#191920" : "#eee8de";
      ctx.beginPath();
      ctx.moveTo(143, 162);
      ctx.lineTo(300, 67);
      ctx.lineTo(300, id % 3 === 1 ? 122 : 205);
      ctx.lineTo(164, 247);
      ctx.fill();
    }
    ctx.strokeStyle = "#f9e4c68c";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(104, 454);
    ctx.quadraticCurveTo(154, 270, 136, 203);
    ctx.lineTo(94, 142);
    ctx.lineTo(0, 100);
    ctx.stroke();
    ctx.restore();
  }
  const folds = ctx.createLinearGradient(0, 0, 0, 512);
  for (const [at, shade] of [
    [0, 0.55],
    [0.14, 0],
    [0.67, 0.06],
    [0.71, 0.38],
    [0.75, 0.08],
    [0.79, 0.4],
    [0.84, 0.04],
    [1, 0.65],
  ] as const) {
    folds.addColorStop(at, "rgba(5,4,7," + shade + ")");
  }
  ctx.fillStyle = folds;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.textAlign = "center";
  ctx.fillStyle = light ? "#151621" : "#f3e9d7";
  ctx.font = "italic 900 162px sans-serif";
  ctx.fillText(numbers[id]!, 512, 314, 215);
  ctx.font = "italic 900 36px sans-serif";
  ctx.fillText("REDLINE", 512, 177, 200);
  ctx.fillStyle = accent;
  ctx.fillRect(435, 335, 154, 8);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = "#06060b90";
    ctx.fillRect(382, 394 + i * 14, 260, 7);
    ctx.fillStyle = "#d0bbaa38";
    ctx.fillRect(382, 391 + i * 14, 260, 3);
  }
  const grain = ctx.getImageData(0, 0, 1024, 512),
    random = randomSequence(id + 343);
  for (let i = 0; i < grain.data.length; i += 4) {
    const noise = (random() - 0.5) * 32;
    for (let k = 0; k < 3; k++) grain.data[i + k]! += noise;
  }
  ctx.putImageData(grain, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new T.Mesh(
    loft([
      [-0.07, 0.15, 0.1, 0],
      [0.04, 0.188, 0.134, 0],
      [0.105, 0.19, 0.132, 0.008],
      [0.16, 0.177, 0.124, 0.005],
      [0.27, 0.203, 0.149, 0.005],
      [0.372, 0.233, 0.155, 0],
      [0.44, 0.248, 0.141, 0],
      [0.493, 0.227, 0.118, -0.005],
      [0.529, 0.128, 0.104, -0.016],
      [0.54, 0.077, 0.066, 0],
    ]),
    new T.MeshPhongMaterial({ map, shininess: 19, specular: 0x27262a }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function helmet(id: number, color: number, finish: T.Material) {
  const shell = new Parts();
  const base = id % 3 === 1 ? trim : id % 3 === 2 ? ivory : color;
  const stripe = id % 3 === 0 ? trim : color;
  shell.add(
    loft([
      [-0.13, 0.08, 0.126, -0.026],
      [-0.093, 0.136, 0.159, -0.029],
      [-0.031, 0.152, 0.175, -0.008],
      [0.051, 0.155, 0.176, 0.001],
      [0.104, 0.132, 0.151, 0.002],
      [0.147, 0.083, 0.102, 0.004],
      [0.166, 0, 0, 0.004],
    ]),
    base,
    [0, 0, 0],
  );
  shell.oval(0x16212d, [0, 0.009, -0.093], [0.157, 0.09, 0.119]);
  shell.oval(trim, [0, -0.105, -0.015], [0.14, 0.041, 0.161]);
  // Follow the shell curvature with a pair of racing stripes.
  for (const side of [-1, 1]) {
    const stripeX = side * (id % 2 ? 0.06 : 0.033);
    const profile = [
      [-0.081, 0.135],
      [-0.025, 0.168],
      [0.05, 0.176],
      [0.1, 0.156],
      [0.146, 0.105],
      [0.164, 0.012],
      [0.148, -0.09],
      [0.1, -0.151],
    ] as const;
    for (let i = 1; i < profile.length; i++) {
      const [y0, z0] = profile[i - 1]!,
        [y1, z1] = profile[i]!;
      shell.rod(stripe, [stripeX, y0, z0], [stripeX, y1, z1], id % 2 ? 0.011 : 0.016, id % 2 ? 0.011 : 0.016, 8);
    }
  }
  shell.oval(trim, [0, -0.084, 0.123], [0.102, 0.021, 0.024]);
  shell.box(trim, [0, 0.05, 0.173], [0.229, 0.027, 0.046], [0.26, 0, 0], 0.012);
  shell.box(0xccc4ac, [0, -0.037, 0.171], [0.072, 0.023, 0.009]);
  for (const side of [-1, 1]) {
    shell.rod(trim, [side * 0.143, 0.008, -0.04], [side * 0.16, 0.008, -0.04], 0.031);
    shell.rod(alloy, [side * 0.16, 0.008, -0.04], [side * 0.162, 0.008, -0.04], 0.015);
    shell.box(trim, [side * 0.083, -0.04, 0.145], [0.05, 0.024, 0.026], [0, side * 0.48, 0], 0.008);
    shell.rod(stripe, [side * 0.065, 0.08, 0.141], [side * 0.114, 0.021, 0.115], 0.012, 0.006);
  }
  return shell.mesh(finish);
}

// All limb meshes run down their local Y axis. The joint solver places them
// independently so a moving shoulder doesn't pull a planted hand off the grip.
function segment(length: number, wide: number, narrow: number, color: number, mat: T.Material) {
  const part = new Parts();
  part.add(
    loft(
      [
        [-length, narrow * 0.78, narrow * 0.78, 0],
        [-length * 0.88, narrow, narrow, 0],
        [-length * 0.53, wide * 0.94, wide, 0],
        [-length * 0.25, wide, wide * 1.06, 0],
        [0, wide * 0.82, wide * 0.85, 0],
      ],
      12,
    ),
    leather,
    [0, 0, 0],
  );
  part.oval(trim, [0, 0, 0], [wide * 0.92, wide * 0.98, wide * 0.99]);
  // Taper the protective panels down the length of each sleeve and boot.
  for (const side of [-1, 1]) {
    part.oval(
      color,
      [side * wide * 0.72, -length * 0.39, 0],
      [wide * 0.32, length * 0.34, wide * 0.74],
      [0, 0, -side * 0.09],
    );
    part.rod(
      0xc4bcb0,
      [side * wide * 0.8, -length * 0.21, wide * 0.61],
      [side * wide * 0.71, -length * 0.57, wide * 0.55],
      0.005,
      0.003,
      6,
    );
  }
  part.rod(trim, [0, -length * 0.75, 0], [0, -length * 0.84, 0], narrow * 1.18, narrow * 1.1, 14);
  return part.mesh(mat);
}

const down = new T.Vector3(0, -1, 0);
const direction = new T.Vector3();
function place(mesh: T.Mesh, start: T.Vector3, end: T.Vector3) {
  mesh.position.copy(start);
  mesh.quaternion.setFromUnitVectors(down, direction.subVectors(end, start).normalize());
}

export function buildRider(id: number, color: number, fabric: T.Material, finish: T.Material) {
  const rig = new T.Group(),
    torso = jacket(id, color),
    head = helmet(id, color, finish);
  const skeleton = riderPose();
  torso.matrixAutoUpdate = false;
  const hips = new Parts();
  hips.oval(leather, [0, 0.934, 0.212], [0.216, 0.134, 0.18]);
  hips.rod(trim, [0, 0.966, 0.216], [0, 1.017, 0.216], 0.188, 0.19, 24);
  const collar = new Parts();
  collar.rod(trim, [0, 0.46, -0.015], [0, 0.646, -0.055], 0.099, 0.079);
  collar.rod(color, [0, 0.501, -0.017], [0, 0.532, -0.022], 0.118, 0.111);
  torso.add(head, collar.mesh(fabric));
  head.position.set(0, 0.667, -0.058);
  rig.add(torso, hips.mesh(fabric));
  const limbs = skeleton.limbs.map(
    ({ side, shoulder, elbow, wrist, hip, knee, ankle, hand: gloveRotation, boot: bootRotation }) => {
      const upper = segment(0.324, 0.085, 0.067, color, fabric);
      const fore = segment(0.325, 0.074, 0.048, trim, fabric);
      const thigh = segment(0.423, 0.109, 0.084, trim, fabric);
      const shin = segment(0.432, 0.086, 0.057, color, fabric);
      const glove = new Parts(),
        shoe = new Parts(),
        armor = new Parts();
      armor.oval(color, [0, 0, 0], [0.095, 0.094, 0.115]);
      armor.oval(trim, [side * 0.041, 0.01, 0.008], [0.064, 0.08, 0.089]);
      armor.box(ivory, [side * 0.084, 0.019, 0.035], [0.016, 0.018, 0.079], [0, side * 0.22, 0.09], 0.007);
      upper.add(armor.mesh(finish));
      const slider = new Parts();
      slider.oval(trim, [side * 0.056, -0.023, -0.035], [0.063, 0.087, 0.075]);
      slider.oval(ivory, [side * 0.093, -0.018, -0.042], [0.031, 0.057, 0.052]);
      shin.add(slider.mesh(fabric));
      glove.box(trim, [0, 0, 0], [0.128, 0.124, 0.149], [0, 0, 0], 0.045);
      glove.oval(color, [0, 0.044, 0.001], [0.061, 0.029, 0.056]);
      for (let i = 0; i < 4; i++) glove.oval(leather, [side * 0.04, 0.008, 0.052 - i * 0.03], [0.032, 0.049, 0.02]);
      shoe.box(trim, [0, -0.006, -0.054], [0.148, 0.124, 0.286], [0, 0, 0], 0.043);
      shoe.box(0x373339, [0, -0.064, -0.054], [0.155, 0.034, 0.299], [0, 0, 0], 0.014);
      shoe.box(leather, [0, 0.044, 0.014], [0.148, 0.142, 0.157], [0, 0, 0], 0.037);
      shoe.box(color, [0, 0.04, 0.094], [0.129, 0.024, 0.021], [0, 0, 0], 0.009);
      shoe.box(0x535156, [0, -0.006, 0.097], [0.118, 0.048, 0.016], [0, 0, 0], 0.008);
      shoe.oval(trim, [0, -0.012, -0.153], [0.077, 0.046, 0.063]);
      glove.oval(trim, [-side * 0.052, 0, -0.028], [0.032, 0.037, 0.054]);
      const hand = glove.mesh(fabric),
        boot = shoe.mesh(fabric);
      rig.add(upper, fore, thigh, shin, hand, boot);
      return () => {
        place(upper, shoulder, elbow);
        place(fore, elbow, wrist);
        hand.position.copy(wrist);
        hand.rotation.copy(gloveRotation);
        place(thigh, hip, knee);
        place(shin, knee, ankle);
        boot.position.copy(ankle);
        boot.rotation.copy(bootRotation);
      };
    },
  );
  function pose(r: Rider, time: number) {
    skeleton.update(r, time);
    torso.matrix.copy(skeleton.torso);
    torso.matrixWorldNeedsUpdate = true;
    head.rotation.copy(skeleton.head);
    for (const update of limbs) update();
    return skeleton;
  }
  return { rig, pose };
}
