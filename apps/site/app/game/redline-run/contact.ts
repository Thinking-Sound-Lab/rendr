import { Matrix4, Vector3 } from "three";
import { contact, riderPose, strikeLength } from "./pose.ts";
import type { Rider } from "./race.ts";
import { clamp, slope } from "./track.ts";

type Ball = { start: Vector3; end: Vector3; radius: number };
const separation = new Vector3(),
  motion = new Vector3();

// Time of first contact in one tick. Subtract the other rider's motion so
// that even a fast pass completely between two samples counts.
export function touchTime(a: Ball, b: Ball) {
  separation.subVectors(a.start, b.start);
  const gap = separation.lengthSq() - (a.radius + b.radius) ** 2;
  if (gap <= 0) return 0;
  motion.subVectors(a.end, b.end).sub(separation);
  const approach = -separation.dot(motion);
  if (approach <= 0) return Infinity;
  const discriminant = approach ** 2 - motion.lengthSq() * gap;
  if (discriminant < 0) return Infinity;
  const t = gap / (approach + Math.sqrt(discriminant));
  return t <= 1 ? t : Infinity;
}

// Overlapping spheres follow the actual joints, jacket, helmet and shoes.
// Reuse the same samples in the same order at both ends of a physics step.
export class ContactBody {
  private pose = riderPose();
  private world = new Matrix4();
  private roll = new Matrix4();
  private point = new Vector3();
  private balls: Ball[] = [];
  private strike: Ball[] = [];

  sample(r: Rider, time: number, first = true) {
    const pose = this.pose;
    pose.update(r, time);
    this.world.makeRotationFromEuler(pose.facing).setPosition(pose.root);
    this.world.multiply(this.roll.makeRotationFromEuler(pose.roll).setPosition(pose.offset));
    let index = 0;
    this.strike.length = 0;
    const add = (point: Vector3, radius: number, active = false) => {
      const ball = (this.balls[index++] ??= { start: new Vector3(), end: new Vector3(), radius });
      if (!first) ball.start.copy(ball.end);
      ball.end.copy(point).applyMatrix4(this.world);
      if (first) ball.start.copy(ball.end);
      if (active) this.strike.push(ball);
    };
    const p = this.point;
    add(p.set(0, 0.667, -0.058).applyMatrix4(pose.torso), 0.18);
    add(p.set(0, 0.384, 0).applyMatrix4(pose.torso), 0.21);
    add(p.set(0, 0.186, 0).applyMatrix4(pose.torso), 0.19);
    add(p.set(0, 0.934, 0.212), 0.206);
    for (const limb of pose.limbs) {
      const { side, shoulder, elbow, wrist, hip, knee, ankle, boot } = limb;
      const punch = side === r.side && !r.kick;
      const kick = side === r.side && r.kick;
      for (let i = 0; i < 4; i++) {
        add(p.lerpVectors(shoulder, elbow, i / 4), 0.114);
        add(p.lerpVectors(elbow, wrist, i / 4), 0.091);
        add(p.lerpVectors(hip, knee, i / 4), 0.128, kick && i >= 2);
        add(p.lerpVectors(knee, ankle, i / 4), i === 0 ? 0.124 : 0.101, kick);
      }
      add(wrist, 0.114, punch);
      for (const z of [-0.142, -0.046, 0.042]) {
        add(p.set(0, -0.005, z).applyEuler(boot).add(ankle), 0.116, kick);
      }
    }
  }

  firstTouch(other: ContactBody) {
    let first = Infinity;
    for (const a of this.strike) {
      for (const b of other.balls) {
        first = Math.min(first, touchTime(a, b));
        if (!first) return 0;
      }
    }
    return first;
  }
}

export function aimAt(r: Rider, other: Rider, kick: boolean) {
  const lead = strikeLength(kick) * contact;
  const ahead = other.s - r.s + (other.v - r.v) * lead;
  // An offset across a bend also moves the opponent along the bike's forward axis.
  const tangent = slope(r.s + r.v * lead);
  const length = Math.hypot(1, tangent);
  return clamp(ahead * length + ((other.x - r.x) * tangent) / length, -1, 1);
}

// Preview which strikes can reach the rider at the current spacing.
export function rangeHint() {
  const attacker = new ContactBody(),
    opponent = new ContactBody();
  return (r: Rider, other: Rider, time: number) => {
    if (other.immune > 0 || r.fall > 0 || Math.abs(other.s - r.s) > 2.5) return "";
    opponent.sample(other, time);
    const canReach = (kick: boolean) => {
      const side = other.x < r.x ? -1 : 1;
      const committed = r.attack > 0 && kick === r.kick && side === r.side && !r.interruptedAt;
      const move = { ...r, kick, side, aim: committed ? r.aim : aimAt(r, other, kick), interruptedAt: 0 };
      // At very close range the fist can already be past an opponent at
      // full extension. Sweep through the wind-up as well as the final pose.
      for (let i = 0; i <= 4; i++) {
        move.attack = strikeLength(kick) * (1 - (contact * i) / 4);
        attacker.sample(move, time, i === 0);
        if (i > 0 && attacker.firstTouch(opponent) !== Infinity) return true;
      }
      return false;
    };
    const punch = canReach(false),
      kick = canReach(true);
    return punch && kick ? "J / K" : punch ? "J" : kick ? "K" : "";
  };
}
