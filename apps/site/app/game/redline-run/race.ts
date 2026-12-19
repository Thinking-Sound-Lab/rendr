import { aimAt, ContactBody } from "./contact.ts";
import { contact, strikeLength } from "./pose.ts";
import { clamp, finish, shoulder, slope } from "./track.ts";

export type Action = "gas" | "brake" | "left" | "right" | "punch" | "kick" | "boost";
export type Mode = "ready" | "racing" | "paused" | "finished";
export type Event = "punch" | "kick" | "hit" | "crash" | "takedown" | "near miss" | "boost";

function racer(id: number, x: number, s: number) {
  return {
    id,
    x,
    s,
    v: 0,
    vx: 0,
    impulse: 0,
    hp: 100,
    fall: 0,
    immune: 0,
    cooldown: id ? 3 + (id % 3) : 0,
    attack: 0,
    landed: false,
    interruptedAt: 0,
    aim: 0,
    targetId: -1,
    hitGuard: 0,
    hitBy: -1,
    strikes: 0,
    nitro: 100,
    boosting: false,
    burst: 0,
    boostDelay: 1.3 + ((id * 1.31) % 4),
    tuck: 0,
    side: 0,
    kick: false,
    place: 0,
    stagger: 0,
  };
}
export type Rider = ReturnType<typeof racer>;

// s is distance along the highway in metres. x is the offset from its centre.
// All physics, including traffic and attacks, advances in fixed steps.
export class Race {
  riders = [
    racer(0, 1.34, 0),
    racer(1, -1.14, 1.12),
    racer(2, 4.43, 2.58),
    racer(3, -0.36, 7.8),
    racer(4, -4.55, 7.1),
    racer(5, 4.12, 12.8),
    racer(6, -1.8, -10),
    racer(7, 4.3, -16),
  ];
  player = this.riders[0]!;
  #bodies = this.riders.map(() => new ContactBody());
  traffic = Array.from({ length: 34 }, (_, i) => ({
    x: [-4.1, 4.15, -1.45, -4.25, 1.4][i % 5]!,
    s: 160 + 131 * i,
    v: [21, 24, 19, 23, 26][i % 5]! * (i % 5 === 1 || i % 5 === 4 ? 1 : -1),
    passed: false,
  }));
  mode: Mode = "ready";
  time = 0;

  takedowns = 0;
  finished = 0;
  events: Event[] = [];

  get position() {
    return this.player.place || 1 + this.riders.filter((r) => r.s > this.player.s).length;
  }

  start() {
    if (this.mode === "ready" || this.mode === "paused") this.mode = "racing";
  }

  pause() {
    if (this.mode === "racing") this.mode = "paused";
  }

  private crash(r: Rider) {
    r.fall = 1.3;
    r.immune = 2.8;
    r.burst = 0;
    r.boosting = false;
    r.hp = 0;
    r.v *= 0.54;
    r.impulse = r.vx = 0;
    if (r === this.player) this.events.push("crash");
    else if (r.stagger > 0 && r.hitBy === this.player.id) {
      this.takedowns++;
      this.player.nitro = Math.min(100, this.player.nitro + 32);
      this.events.push("takedown");
    }
  }

  private windUp(r: Rider, kick: boolean) {
    if (r.stagger > 0 || r.v < 2 || r.fall > 0) return;
    let best = Infinity,
      target: Rider | undefined;
    const lead = strikeLength(kick) * contact;
    for (const other of this.riders) {
      if (other === r || other.immune > 0 || other.place || (r.id && other.hitGuard > 0)) continue;
      const dx = other.x - r.x;
      const ahead = other.s - r.s + (other.v - r.v) * lead;
      const distance = Math.hypot(dx, ahead * 1.45);
      if (Math.abs(dx) > 0.38 && distance < best) {
        best = distance;
        target = other;
      }
    }
    // Distance guides when a rival should try a move. Only body contact scores.
    if (r.id && best > (kick ? 1.78 : 1.54)) return;
    r.targetId = target?.id ?? -1;
    r.aim = target ? aimAt(r, target, kick) : 0;
    r.landed = false;
    r.interruptedAt = 0;
    r.side = target && target.x < r.x ? -1 : 1;
    r.kick = kick;
    r.strikes++;
    r.attack = strikeLength(kick);
    r.cooldown = r.id ? 2.15 + (r.id % 3) * 0.32 : kick ? 0.86 : 0.58;
  }

  // Every touch in this step, earliest first, so a strike that lands can stop only the ones that hadn't landed yet.
  // Two that touch at the same instant go in rider order, which favours the player.
  private contacts(swings: Rider[], nearby: Rider[]) {
    return swings
      .flatMap((r) =>
        nearby
          .filter((other) => other !== r)
          .map((other) => ({ r, target: other, time: this.#bodies[r.id]!.firstTouch(this.#bodies[other.id]!) })),
      )
      .filter(({ time }) => time !== Infinity)
      .sort((a, b) => a.time - b.time);
  }

  private impact(r: Rider, target: Rider) {
    if (r.landed || r.interruptedAt || r.fall > 0 || r.stagger > 0 || r.place) return;
    if (target.immune > 0 || target.place || (r.id && target.hitGuard > 0)) return;
    r.landed = true;
    if (target.attack > 0 && !target.interruptedAt) target.interruptedAt = target.attack;
    target.hitBy = r.id;
    target.hp = Math.max(0, target.hp - (r.id ? (r.kick ? 22 : 17) : r.kick ? 37 : 53));
    target.impulse = r.side * (r.kick ? 9 : 3.3);
    target.v *= r.kick ? 0.91 : 0.96;
    target.stagger = 0.54;
    // Brief protection against a second AI hit while the player regains control.
    target.hitGuard = target.id ? 0.65 : 1.45;
    target.burst = 0;
    target.boosting = false;
    r.nitro = Math.min(100, r.nitro + 9);
    if (!r.id) this.events.push(r.kick ? "kick" : "punch");
    else if (!target.id) this.events.push("hit");
    if (target.hp <= 0) this.crash(target);
  }

  // Rivals spend a finite tank in short bursts to pass, catch up or sprint to the line.
  // Leave room to brake before traffic and release the throttle to fight alongside.
  private chase(r: Rider, dt: number, curve: number) {
    const gap = r.s - this.player.s;
    const sprint = finish - r.s < 205 + 14 * r.id;
    const chasing = gap < -5 && this.player.v > r.v - 8;
    const overtaking = Math.abs(gap) < 8 && r.cooldown > 0.9;
    const blocked = this.traffic.some(
      (car) => car.s > r.s && car.s - r.s < (r.v - car.v + 10) * 0.85 && Math.abs(car.x - r.x) < 1.8,
    );
    r.boostDelay -= dt;
    if (blocked || r.nitro <= 0 || r.stagger > 0 || r.attack > 0 || Math.abs(curve) > 0.0056) r.burst = 0;
    else if (r.boostDelay <= 0 && r.v > 20 && r.nitro >= 20 && (chasing || overtaking || sprint)) {
      r.burst = sprint ? 2.6 : chasing ? 1.2 + 0.16 * (r.id % 4) : 0.83;
      r.boostDelay = 5.2 + (r.id % 4) * 0.9;
    }
    r.boosting = r.burst > 0 && r.nitro > 0;
    if (r.boosting) {
      r.burst -= dt;
      r.nitro = Math.max(0, r.nitro - dt * 22);
      r.v = Math.min(76, r.v + 18 * dt);
    } else {
      r.nitro = Math.min(100, r.nitro + 2.7 * dt);
      const pace = 54.1 + 2.7 * Math.cos(r.id * 9 + this.time * 0.43) - Math.abs(curve) * 230;
      // Keep the pack competitive without erasing a clean breakaway.
      const goal = pace + (sprint ? 0 : clamp(-gap * 0.092, -5.5, 4));
      r.v += clamp((goal - r.v) * 1.3, -16, 14.8 - r.v * 0.145 + 0.55 * Math.sin(r.id)) * dt;
    }
  }

  private drive(r: Rider, dt: number, keys: Set<Action>) {
    const p = this.player;
    const curve = (slope(r.s + 5) - slope(r.s - 5)) / 10;
    const dirt = Math.abs(r.x) > shoulder;
    if (r === p) {
      const boost = keys.has("boost") && r.stagger <= 0 && r.nitro > 0 && r.v > 5 && !keys.has("brake");
      if (boost && !r.boosting) this.events.push("boost");
      r.boosting = boost;
      if (boost) r.nitro = Math.max(0, r.nitro - dt * 22);
      else if (!keys.has("boost")) r.nitro = Math.min(100, r.nitro + dt * 2.7);
      const acceleration = keys.has("brake") ? -32 : boost ? 21 : keys.has("gas") ? 15 - r.v * 0.15 : -6;
      r.v = clamp(r.v + dt * (acceleration - (dirt ? 0.84 * r.v : 0)), 0, boost ? 76 : Math.max(56, r.v - 14 * dt));
      const steer = Number(keys.has("right")) - Number(keys.has("left"));
      r.vx += (steer * Math.min(9, r.v * 0.72) - r.vx) * dt * 8;
      r.vx -= curve * r.v * r.v * dt * 0.43;
    } else {
      const gap = r.s - p.s;
      this.chase(r, dt, curve);
      const lane = (((r.id * 3) % 4) - 1.5) * 2.64;
      let aim = lane + 0.86 * Math.sin(this.time * 0.8 + r.id * 3);
      if (Math.abs(gap) < 7 && p.immune <= 0 && p.hitGuard <= 0 && r.cooldown < 1.2) {
        aim = p.x + (r.x > p.x ? 1.25 : -1.25);
      }
      if (r.attack > 0) aim = r.x;
      for (const car of this.traffic) {
        if (car.s > r.s && car.s - r.s < (r.v - car.v) * 1.42 && Math.abs(car.x - aim) < 1.95) {
          aim = car.x + (car.x > 0 ? -2.43 : 2.43);
        }
      }
      r.vx += (clamp((clamp(aim, -4.92, 4.92) - r.x) * 2.1, -5, 5) - r.vx) * dt * 6;
    }
  }

  private move(r: Rider, dt: number) {
    const dirt = Math.abs(r.x) > shoulder;
    r.x += (r.vx + r.impulse) * dt;
    if (dirt && r.v > 1) r.x -= Math.sign(r.x) * 2.65 * dt;
    r.impulse *= Math.exp(-dt * 2.45);
    if (Math.abs(r.x) > 6.65) {
      if (r.immune <= 0 && (r.v > 18 || r.stagger > 0)) this.crash(r);
      r.x = clamp(r.x, -6.65, 6.65);
    }
  }

  tick(dt: number, keys: Set<Action>) {
    if (this.mode !== "racing") return;
    this.time += dt;
    const crossings: Rider[] = [];
    // Choose attacks from one snapshot, then advance every bike before checking
    // contact. At top speed even a single tick of update-order bias is 84 cm.
    for (const r of this.riders) {
      r.immune -= dt;
      r.cooldown -= dt;
      r.stagger -= dt;
      r.hitGuard -= dt;
    }
    for (const r of this.riders) {
      if (r.place || r.cooldown > 0) continue;
      if (!r.id) {
        if (keys.has("kick") || keys.has("punch")) this.windUp(r, keys.has("kick"));
      } else if (!r.boosting) {
        this.windUp(r, (r.strikes + r.id) % 3 !== 0 || Math.abs(this.player.x) > 3);
      }
    }
    const swings = this.riders.filter((r) => r.attack > 0 && !r.landed && !r.interruptedAt && !r.place && r.fall <= 0);
    // At 90 Hz a bike can travel at most 85 cm per step. Include generous
    // space around both riders, even when they are leaning towards each other.
    const nearby = swings.length ? this.riders.filter((r) => swings.some((a) => Math.abs(a.s - r.s) < 5)) : [];
    for (const r of nearby) this.#bodies[r.id]!.sample(r, this.time - dt);
    for (const r of this.riders) {
      if (r.place) continue;
      r.attack = Math.max(0, r.attack - dt);
      if (r.fall > 0) {
        r.fall -= dt;
        r.v = Math.max(0, r.v - dt * 9);
        if (r.fall <= 0) {
          r.hp = 100;
          r.x = clamp(r.x, -4.64, 4.64);
        }
      } else {
        this.drive(r, dt, keys);
        this.move(r, dt);
      }
      const tuck = r.fall > 0 ? 0 : clamp(r.v / 110 + (r.boosting ? 0.5 : 0), 0, 1);
      r.tuck += (tuck - r.tuck) * dt * 7;
      r.s += r.v * dt;
    }
    for (const r of nearby) this.#bodies[r.id]!.sample(r, this.time, false);
    for (const { r, target } of this.contacts(swings, nearby)) this.impact(r, target);
    for (const car of this.traffic) car.s += car.v * dt;
    for (const r of this.riders) {
      if (r.place) continue;
      if (r.s >= finish) {
        crossings.push(r);
        continue;
      }
      if (r.immune > 0) continue;
      for (const car of this.traffic) {
        const d = Math.abs(car.x - r.x);
        if (Math.abs(car.s - r.s) < 2.82 && d < 1.29) {
          this.crash(r);
          break;
        }
        if (!r.id && !car.passed && car.s < r.s && r.s - car.s <= (r.v - car.v) * dt && d < 2.1) {
          car.passed = true;
          this.player.nitro = Math.min(100, this.player.nitro + 15);
          this.events.push("near miss");
        }
      }
      if (r.fall > 0) continue;
      for (const other of this.riders) {
        if (other.id <= r.id || other.immune > 0 || other.place || Math.abs(other.s - r.s) > 1.65) continue;
        const dx = other.x - r.x;
        if (Math.abs(dx) < 0.98) {
          const push = (0.98 - Math.abs(dx)) * (dx < 0 ? -0.5 : 0.5);
          other.x += push;
          r.x -= push;
        }
      }
    }
    // Resolve a photo finish by the time each bike crossed within this tick.
    crossings.sort((a, b) => (b.s - finish) / b.v - (a.s - finish) / a.v);
    for (const r of crossings) {
      r.place = ++this.finished;
      if (!r.id) this.mode = "finished";
    }
  }
}
