import assert from "node:assert/strict";
import test from "node:test";

import { Vector3 } from "three";
import { rangeHint, touchTime } from "../app/game/redline-run/contact.ts";
import { controls, Held } from "../app/game/redline-run/controls.ts";
import { contact, limbChain, strikeLength, strikePose } from "../app/game/redline-run/pose.ts";
import { Race, type Action } from "../app/game/redline-run/race.ts";
import { finish } from "../app/game/redline-run/track.ts";

const step = 1 / 90;
function advance(game: Race, frames: number, ...actions: Action[]) {
  const held = new Set(actions);
  for (let i = 0; i < frames; i++) game.tick(step, held);
}

test("the grid waits for input, pausing freezes traffic and braking slows the bike", () => {
  const game = new Race();
  advance(game, 90, "gas");
  assert.equal(game.position, 6);
  assert.equal(game.time, 0);
  game.start();
  advance(game, 90, "gas");
  const speed = game.player.v;
  assert.ok(speed > 0);
  game.pause();
  const paused = JSON.stringify(game);
  advance(game, 90, "gas", "left");
  assert.equal(JSON.stringify(game), paused);
  game.start();
  advance(game, 30, "brake");
  assert.ok(game.player.v < speed);
});

function alongside() {
  const game = new Race();
  game.riders.length = 2;
  const rival = game.riders[1]!;
  Object.assign(game.player, { x: 1.25, v: 54, nitro: 0 });
  Object.assign(rival, { x: 0, s: 0, v: 54 });
  game.start();
  return { game, rival };
}

for (const action of ["punch", "kick"] as const) {
  const kick = action === "kick";
  const frames = Math.ceil((strikeLength(kick) * contact) / step);
  test(`${action} connects on first touch before peak extension on either side, just once`, () => {
    for (const side of [-1, 1]) {
      const game = new Race();
      const rival = game.riders[side === 1 ? 4 : 1]!;
      game.riders = [game.player, rival];
      Object.assign(game.player, { x: -side * 1.25, v: 30 });
      Object.assign(rival, { s: 0, x: 0, v: 30 });
      game.start();
      advance(game, 1, "gas", action);
      assert.equal(game.player.side, side);
      assert.equal(rival.hp, 100);
      advance(game, frames - 2, "gas", action);
      assert.equal(rival.hp, kick ? 63 : 47);
      assert.ok(rival.impulse * side > 0);
      advance(game, Math.ceil(strikeLength(kick) / step) - frames + 1, "gas", action);
      assert.equal(game.player.strikes, 1);
      assert.deepEqual(game.events, [action]);
      assert.deepEqual(strikePose(game.player), { lift: 0, reach: 0, wind: 0 });
    }
  });

  test(`${action} can catch a passing rider after peak extension`, () => {
    const { game, rival } = alongside();
    Object.assign(game.player, { x: 1, v: 30 });
    Object.assign(rival, kick ? { s: 2.75, v: 26 } : { s: -3, v: 38 });
    advance(game, frames, "gas", action);
    assert.equal(rival.hp, 100);
    advance(game, Math.ceil(strikeLength(kick) / step) - frames, "gas");
    assert.equal(rival.hp, kick ? 63 : 47);
    assert.deepEqual(game.events, [action]);
  });

  test(`${action} misses a rider who moves out of reach during wind-up`, () => {
    const { game, rival } = alongside();
    Object.assign(rival, { v: 40 });
    advance(game, 1, "gas", action);
    advance(game, Math.ceil(strikeLength(kick) / step), "gas", "right");
    assert.equal(rival.hp, 100);
    assert.deepEqual(game.events, []);
  });

  test(`${action} keeps limb lengths stable through wind-up, contact and recovery on both sides`, () => {
    const r = new Race().player;
    r.kick = kick;
    for (const side of [-1, 1]) {
      const chain = limbChain(side);
      const { shoulder, elbow, wrist, hip, knee, ankle } = chain;
      shoulder.set(side * 0.23, 1.34, -0.02);
      const joints = [elbow, wrist, knee, ankle];
      const previous = joints.map((point) => point.clone());
      for (let frame = 0; frame <= Math.ceil(strikeLength(kick) / step); frame++) {
        r.attack = Math.max(0, strikeLength(kick) - frame * step);
        const { lift, reach } = strikePose(r);
        chain.solve(kick ? 0 : lift, kick ? 0 : reach, kick ? lift : 0, kick ? reach : 0, side);
        for (const [index, point] of joints.entries()) {
          if (frame) assert.ok(point.distanceTo(previous[index]!) < 0.09);
          previous[index]!.copy(point);
        }
        assert.ok(Math.abs(shoulder.distanceTo(elbow) - 0.324) < 1e-6);
        assert.ok(Math.abs(wrist.distanceTo(elbow) - 0.325) < 1e-6);
        assert.ok(Math.abs(hip.distanceTo(knee) - 0.423) < 1e-6);
        assert.ok(Math.abs(ankle.distanceTo(knee) - 0.432) < 1e-6);
        if (frame === frames) assert.ok(side * (kick ? ankle.x : wrist.x) > 0.76);
      }
      assert.ok(Math.abs(wrist.x - side * 0.382) < 1e-6);
      assert.ok(Math.abs(ankle.x - side * 0.287) < 1e-6);
    }
  });
}

test("a glancing contact between ticks lands while a narrow miss does not", () => {
  const a = { start: new Vector3(-0.3, 0, 0), end: new Vector3(0.3, 0, 0), radius: 0.1 };
  const b = { start: new Vector3(0.1, 0.199, 0), end: new Vector3(-0.1, 0.199, 0), radius: 0.1 };
  const time = touchTime(a, b);
  assert.ok(time > 0.45 && time < 0.5);
  b.start.y = b.end.y = 0.201;
  assert.equal(touchTime(a, b), Infinity);
});

test("the marker distinguishes punch and kick reach and hides during crash immunity", () => {
  const { game, rival } = alongside();
  const hint = rangeHint();
  game.player.v = rival.v = 0;
  game.player.x = 1.1;
  assert.equal(hint(game.player, rival, 0), "J / K");
  game.player.x = 1.55;
  assert.equal(hint(game.player, rival, 0), "K");
  game.player.x = 2;
  assert.equal(hint(game.player, rival, 0), "");
  game.player.x = 1;
  rival.immune = 1;
  assert.equal(hint(game.player, rival, 0), "");
});

test("the supporting hand stays on the grip even when leaning away at full reach", () => {
  for (const side of [-1, 1]) {
    const { solve, shoulder, wrist, elbow } = limbChain(side);
    shoulder.set(side * 0.14, 1.39, 0.033);
    solve(0, 0, 1, 1, 0);
    assert.ok(Math.abs(wrist.x - side * 0.382) < 1e-6);
    assert.ok(Math.abs(wrist.y - 1.026) < 1e-6);
    assert.ok(Math.abs(wrist.z + 0.48) < 1e-6);
    assert.ok(Math.abs(shoulder.distanceTo(elbow) - 0.324) < 1e-6);
  }
});

test("a knockout awards the player a single takedown and refills nitro", () => {
  const { game, rival } = alongside();
  rival.hp = 47;
  advance(game, 48, "gas", "punch");
  assert.equal(game.takedowns, 1);
  assert.ok(game.player.nitro >= 41);
  assert.ok(rival.fall > 0);
});

test("a rival commits to a side, so a kick can land, be dodged or be interrupted", () => {
  for (const response of ["gas", "right", "punch"] as const) {
    const { game, rival } = alongside();
    game.player.x = 1;
    rival.s = 0.125;
    rival.cooldown = 0;
    advance(game, 3, "gas");
    assert.equal(rival.targetId, game.player.id);
    assert.equal(rival.side, 1);
    assert.ok(rival.kick);
    assert.equal(game.player.hp, 100);
    advance(game, 30, "gas", response);
    assert.equal(game.player.hp, response === "gas" ? 78 : 100);
    assert.equal(game.events.includes("hit"), response === "gas");
    if (response === "punch") {
      assert.ok(rival.stagger > 0 && rival.attack > 0);
      assert.equal(strikePose(rival).reach, 0);
    }
  }
});

test("when two strikes touch in the same step, the earlier one lands and stops the other", () => {
  const { game, rival } = alongside();
  game.player.x = 1;
  rival.s = 0.125;
  rival.cooldown = 0;
  // Both touch in the twelfth step: the rival's kick 0.46 of the way through it, the player's punch at 0.52.
  advance(game, 4, "gas");
  advance(game, 7, "gas", "punch");
  assert.equal(game.player.hp, 100);
  advance(game, 1, "gas", "punch");
  assert.equal(game.player.hp, 78);
  assert.equal(rival.hp, 100);
  assert.ok(game.player.interruptedAt > 0);
  advance(game, 30, "gas");
  assert.equal(rival.hp, 100);
  assert.deepEqual(game.events, ["hit"]);
});

test("an action lasts until every key, finger and touch cruise asking for it lets go", () => {
  const held = new Held();
  const down = (code: string) => held.press(code, controls[code]!);
  down("KeyW");
  down("ArrowUp");
  held.release("ArrowUp");
  assert.deepEqual([...held.actions], ["gas"]);
  held.press("cruise", "gas");
  held.release("KeyW");
  assert.deepEqual([...held.actions], ["gas"]);
  held.press("pointer 1", "boost");
  held.press("pointer 2", "boost");
  held.release("pointer 1");
  assert.deepEqual([...held.actions], ["gas", "boost"]);
  held.release("cruise");
  assert.deepEqual([...held.actions], ["boost"]);
  held.clear();
  assert.equal(held.actions.size, 0);
});

test("rivals spend their own nitro, stop for traffic and respect the burst cooldown", () => {
  const { game, rival } = alongside();
  Object.assign(rival, { s: -10, boostDelay: 0 });
  advance(game, 9, "gas");
  assert.ok(rival.boosting && rival.v > 54 && rival.nitro < 99);
  assert.ok(game.player.nitro < 1);
  Object.assign(game.traffic[0]!, { x: rival.x, s: rival.s + 35 });
  advance(game, 1, "gas");
  assert.ok(!rival.boosting);
  game.traffic.length = 0;
  advance(game, 10, "gas");
  assert.ok(!rival.boosting);
  Object.assign(rival, { s: game.player.s - 10, boostDelay: 0, nitro: 0, burst: 1 });
  advance(game, 2, "gas");
  assert.ok(!rival.boosting);
});

test("a traffic collision costs speed, then the rider remounts and can leave the shoulder", () => {
  const game = new Race();
  game.start();
  game.player.v = 45;
  Object.assign(game.traffic[0]!, { x: game.player.x, s: 1 });
  advance(game, 1);
  assert.equal(game.player.hp, 0);
  assert.ok(game.player.v < 30);
  advance(game, 125);
  assert.equal(game.player.hp, 100);
  game.player.x = 6.3;
  game.player.v = 0;
  advance(game, 45, "gas", "left");
  assert.ok(game.player.x < 5.8);
});

test("nitro drains while boosting and a close pass rewards the player only once", () => {
  const game = new Race();
  game.start();
  game.player.v = 40;
  game.player.nitro = 50;
  advance(game, 9, "boost");
  assert.ok(game.player.nitro < 50 && game.player.v > 40);
  Object.assign(game.traffic[0]!, { x: game.player.x + 1.7, s: game.player.s + 0.3 });
  advance(game, 10);
  assert.equal(game.events.filter((e) => e === "near miss").length, 1);
  assert.ok(game.player.nitro > 60);
});

test("a photo finish is decided by crossing time, independent of rider update order", () => {
  const game = new Race();
  game.start();
  Object.assign(game.player, { v: 50, s: finish - 0.4 });
  Object.assign(game.riders[1]!, { v: 50, s: finish - 0.1 });
  advance(game, 1);
  assert.equal(game.mode, "finished");
  assert.equal(game.position, 2);
  const time = game.time;
  advance(game, 90, "gas");
  assert.equal(game.time, time);
});

test("a complete race can be won by steering between traffic and using nitro", () => {
  const game = new Race();
  game.start();
  const boosted = new Set<number>(),
    kicked = new Set<number>();
  for (let i = 0; i < 90 * 100 && !game.player.place; i++) {
    const offset = game.player.x + 0.115 * game.player.vx;
    const input = new Set<Action>(["gas", "kick"]);
    if (game.player.s < 150 || game.player.s > finish - 350) input.add("boost");
    if (Math.abs(offset) > 0.14) input.add(offset > 0 ? "left" : "right");
    game.tick(step, input);
    for (const r of game.riders) {
      if (r.id && r.boosting) boosted.add(r.id);
      if (r.id && r.attack > 0 && r.kick) kicked.add(r.id);
    }
  }
  assert.equal(game.mode, "finished");
  assert.equal(game.position, 1);
  assert.ok(game.player.s >= finish);
  assert.equal(boosted.size, 7);
  assert.equal(kicked.size, 7);
});
