import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { Rider } from "./race.ts";
import { center, clamp, height, pitch as roadPitch, slope } from "./track.ts";

export const strikeLength = (kick: boolean) => (kick ? 0.72 : 0.52);
export const contact = 0.43;
export const strikePhase = (r: Rider) => 1 - r.attack / strikeLength(r.kick);

export function ease(start: number, end: number, t: number) {
  const u = clamp((t - start) / (end - start), 0, 1);
  return u * u * (3 - 2 * u);
}

// Chamber the limb, drive through contact, then fold it before lowering it.
export function strikePose(r: Rider) {
  // If countered, draw back from the exact pose at interruption so the
  // animation never shows a cancelled strike continuing through a rival.
  const t = r.interruptedAt ? 1 - r.interruptedAt / strikeLength(r.kick) : strikePhase(r);
  const lift = ease(0, 0.31, t) * (1 - ease(0.55, 1, t));
  const reach = ease(0.13, contact, t) * (1 - ease(0.47, 0.86, t));
  const wind = ease(0, 0.19, t) * (1 - ease(0.19, contact, t));
  const weight = r.interruptedAt ? 1 - ease(0, Math.min(0.18, r.interruptedAt), r.interruptedAt - r.attack) : 1;
  return { lift: lift * weight, reach: reach * weight, wind: wind * weight };
}

const axis = new Vector3();
// Solve a two-bone chain. Ease into the reach limit so the elbow or knee
// doesn't snap straight when the end effector crosses the reach sphere.
function bend(start: Vector3, joint: Vector3, end: Vector3, pole: Vector3, upper: number, lower: number, planted = 0) {
  axis.subVectors(end, start);
  const limit = upper + lower - 0.004;
  const soft = 0.03;
  const requested = axis.length();
  let distance = requested;
  if (distance > limit - soft) distance = limit - soft * Math.exp((limit - soft - distance) / soft);
  axis.normalize();
  // With the hand anchored, the shoulder rolls forward to absorb the last
  // few centimetres of reach. Release that constraint as the hand lifts.
  start.addScaledVector(axis, (requested - distance) * planted);
  end.copy(start).addScaledVector(axis, distance);
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const radius = Math.sqrt(Math.max(0, upper * upper - along * along));
  joint.copy(pole).addScaledVector(axis, -pole.dot(axis)).normalize().multiplyScalar(radius);
  joint.add(start).addScaledVector(axis, along);
}

// Work in bike space so that a moving shoulder doesn't pull a planted hand
// off the grip. Each side keeps its joint positions between draws.
export function limbChain(side: number) {
  const shoulder = new Vector3(),
    elbow = new Vector3(),
    wrist = new Vector3();
  const hip = new Vector3(side * 0.152, 0.958, 0.201),
    knee = new Vector3(),
    ankle = new Vector3();
  const pole = new Vector3();
  const hand = new Euler(),
    boot = new Euler();
  function solve(pull: number, jab: number, raise: number, extend: number, aim: number) {
    // Blend from the grip via a raised fist towards the predicted passing point.
    wrist.set(side * (0.382 + 0.067 * pull), 1.026 + 0.262 * pull, -0.48 + 0.234 * pull);
    wrist.x += (shoulder.x + side * 0.675 - wrist.x) * jab;
    wrist.y += (1.357 - wrist.y) * jab;
    wrist.z += (shoulder.z - 0.055 - 0.39 * Math.tanh(aim * 2.5) - wrist.z) * jab;
    pole.set(side * (0.63 - jab * 0.53), -0.9, 0.72);
    bend(shoulder, elbow, wrist, pole, 0.324, 0.325, 1 - pull);

    ankle.set(side * (0.287 + 0.207 * raise), 0.419 + 0.28 * raise, 0.237 - 0.192 * raise);
    ankle.x += side * 0.54 * extend;
    ankle.y += 0.254 * extend;
    ankle.z += (0.079 - 0.46 * Math.tanh(aim * 1.9)) * extend;
    pole.set(side * 0.39, 0.22 * raise, -1);
    bend(hip, knee, ankle, pole, 0.423, 0.432);
    hand.set(-0.22 * pull, side * aim * jab * 0.32, side * (0.44 * pull + 0.87 * jab), "YZX");
    boot.set(
      0.12 - 0.23 * raise,
      side * (aim * 0.33 * extend - 0.17 * raise),
      side * (0.34 * raise + 1.15 * extend),
      "YZX",
    );
  }
  return { side, shoulder, elbow, wrist, hip, knee, ankle, hand, boot, solve };
}

// The renderer and the fixed-step hit tests use this same skeleton. All joints
// are in bike space, including the effects of tuck, recoil and torso twist.
export function riderPose() {
  const root = new Vector3(),
    facing = new Euler(),
    roll = new Euler();
  const offset = new Vector3(),
    position = new Vector3(),
    rotation = new Euler(),
    scale = new Vector3();
  const torso = new Matrix4(),
    quaternion = new Quaternion(),
    head = new Euler();
  const limbs = [limbChain(-1), limbChain(1)];
  function update(r: Rider, time: number) {
    const id = r.id;
    root.set(center(r.s) + r.x, height(r.s), -r.s);
    facing.set(roadPitch(r.s), -Math.atan(slope(r.s)) - r.vx * 0.019, 0, "YXZ");
    const lean = clamp(-r.vx * 0.057 - (slope(r.s + 8) - slope(r.s)) * r.v * 0.043, -0.6, 0.6);
    const down = ease(0, 0.29, 1.3 - r.fall) * ease(0, 0.38, r.fall);
    const reaction = r.impulse * 0.037 * ease(0, 0.085, 0.54 - r.stagger);
    roll.z = (lean + reaction) * (1 - down) + 1.45 * down;
    offset.y = 0.185 * down;
    scale.set(1 + ((id % 4) - 1.5) * 0.036, 1 + ((id % 3) - 1) * 0.039, 1);
    const { lift, reach, wind } = strikePose(r);
    const hit = ease(0, 0.09, 0.54 - r.stagger) * ease(0, 0.45, r.stagger);
    const weight = r.side * (r.kick ? -0.14 * lift : 0.16 * reach - 0.08 * wind);
    const bounce = Math.sin(time * 5 + id) * 0.006 + Math.sin(r.s * 1.5) * 0.004;
    position.set(-lean * 0.04 + r.side * 0.028 * reach, 0.952 + bounce + 0.008 * lift, 0.215);
    const pitch = -0.525 - 0.2 * r.tuck - 0.045 * lift + 0.06 * hit + 0.018 * Math.sin(time * 3 + id);
    rotation.set(
      pitch,
      r.side * (r.kick ? -0.04 * lift : -0.31 * reach + 0.06 * wind),
      lean * 0.24 - weight - r.impulse * 0.024 * hit,
      "ZXY",
    );
    torso.compose(position, quaternion.setFromEuler(rotation), scale);
    head.set(-pitch - 0.065, -lean * 0.45 - r.side * (0.51 * lift - (r.kick ? 0 : 0.23 * reach)), -lean * 0.48);
    for (const limb of limbs) {
      limb.shoulder.set(limb.side * 0.23, 0.445, 0).applyMatrix4(torso);
      const active = r.side === limb.side;
      const punch = active && !r.kick,
        kick = active && r.kick;
      limb.solve(punch ? lift : 0, punch ? reach : 0, kick ? lift : 0, kick ? reach : 0, r.aim);
    }
  }
  return { root, facing, roll, offset, torso, head, limbs, update };
}
