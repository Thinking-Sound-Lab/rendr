import { randomUUID } from "node:crypto";

import { MICROS_PER_USD, machineSpec, type AccountStore, type Clock, type MachineRecord, type MachineStore } from "@rendr/core";

import type { CloudInstance, ServerCloud } from "./cloud.ts";
import { MAX_HOURS_GRACE_MS } from "./credentials.ts";
import type { InstanceSnapshot } from "./instances.ts";
import { ROLES } from "./machines.ts";

/** How often each server task meters. Charging is by the second whatever this is. */
export const METER_MS = 60_000;
/** A machine with no row is adopted once it's this old: younger, its launch may still be writing the row. */
const ADOPT_AFTER_MS = 5 * 60_000;
/** A machine EC2 hasn't listed for this long has gone (EC2 lists a terminated one for about an hour). */
const MISSING_MS = 3 * 60_000;
/** A reservation with no machine this long after is a start that failed without saying. */
const RESERVATION_MS = 10 * 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface MeterReport {
  charged: number;
  ended: number;
  adopted: number;
  switchedOff: number;
}

/**
 * Charges every customer machine for its whole life, booting and idle included, by the second, at the price it started
 * at, and switches machines off when their customer's balance runs out or they pass rendr's max hours. Each run lists
 * the machines first (EC2 still lists a terminated machine for a while), then charges each open row up to now, or, for
 * a machine that's gone, up to when it went: when EC2 says, else a minute after the server last saw it, so time while
 * the server wasn't watching is never billed. charge_machine only moves forward, so two tasks metering at once, or a
 * run repeated, charge nothing twice.
 */
export class Meter {
  #cloud: ServerCloud;
  #store: AccountStore & MachineStore;
  #instances: InstanceSnapshot;
  #clock: Clock;
  #maxRunHours: number;
  #log: (message: string) => void;

  constructor(deps: {
    cloud: ServerCloud;
    store: AccountStore & MachineStore;
    instances: InstanceSnapshot;
    clock: Clock;
    maxRunHours: number;
    log?: (message: string) => void;
  }) {
    this.#cloud = deps.cloud;
    this.#store = deps.store;
    this.#instances = deps.instances;
    this.#clock = deps.clock;
    this.#maxRunHours = deps.maxRunHours;
    this.#log = deps.log ?? (() => {});
  }

  async once(): Promise<MeterReport> {
    const report: MeterReport = { charged: 0, ended: 0, adopted: 0, switchedOff: 0 };
    const now = this.#clock.now();
    const listed = await this.#cloud.instances();
    this.#instances.fill(listed);
    const open = await this.#store.openMachines();
    const byInstance = new Map(listed.map((instance) => [instance.id, instance]));
    const rows = new Map<string, MachineRecord>(open.filter((row) => row.instanceId).map((row) => [row.instanceId!, row]));
    const reserved = new Map(open.filter((row) => !row.instanceId).map((row) => [row.launchId, row]));

    for (const instance of listed) {
      if (!instance.userId || rows.has(instance.id)) continue;
      // A start whose machine EC2 has, though the server didn't hear back (it stopped, or the answer was lost).
      const row = instance.launchId ? reserved.get(instance.launchId) : undefined;
      if (row) {
        const launchedAt = instance.launchedAt ?? now;
        await this.#store.machineLaunched(row.launchId, instance.id, launchedAt);
        rows.set(instance.id, { ...row, instanceId: instance.id, launchedAt, meteredUntil: launchedAt });
        reserved.delete(row.launchId);
        continue;
      }
      if (instance.state === "terminated" || instance.state === "shutting-down") continue;
      if (now - (instance.launchedAt ?? now) < ADOPT_AFTER_MS) continue;
      const adopted = this.#adoption(instance, now);
      if ((await this.#store.adoptMachine(adopted)) === "added") {
        rows.set(instance.id, adopted);
        report.adopted++;
        this.#log(`rendr: charging ${instance.id}, which had no record, from its launch`);
      } else {
        // Its row has ended (a start recorded as failed, or a machine already switched off): it mustn't run.
        await this.#switchOff(instance.id);
        report.switchedOff++;
      }
    }

    await this.#store.seenMachines([...rows.values()].filter((row) => byInstance.has(row.instanceId!)).map((row) => row.launchId), now);

    const broke = new Set<string>();
    for (const row of rows.values()) {
      const instance = byInstance.get(row.instanceId!);
      // Missing from one listing isn't gone: wait a few minutes. If it shows again, charging carries on from where it
      // stopped, covering the gap.
      if (!instance && now - (row.lastSeenAt ?? row.launchedAt ?? now) < MISSING_MS) continue;
      if (!instance || instance.state === "terminated") {
        const until = instance?.endedAt ?? Math.min(now, (row.lastSeenAt ?? row.launchedAt ?? now) + METER_MS);
        await this.#store.chargeMachine(row.launchId, until);
        await this.#store.endMachine(row.launchId, "gone", until);
        report.charged++;
        report.ended++;
        continue;
      }
      const balance = await this.#store.chargeMachine(row.launchId, now);
      report.charged++;
      if (balance !== undefined && balance <= 0) broke.add(row.userId);
      else if ((row.launchedAt ?? row.reservedAt) + this.#maxRunHours * 3_600_000 + MAX_HOURS_GRACE_MS < now) {
        await this.#end(row, "max-hours", now);
        report.switchedOff++;
        report.ended++;
      }
    }

    for (const row of rows.values()) {
      const instance = byInstance.get(row.instanceId!);
      if (!broke.has(row.userId) || !instance || instance.state === "terminated") continue;
      await this.#end(row, "balance", now);
      report.switchedOff++;
      report.ended++;
    }

    for (const row of reserved.values()) {
      if (now - row.reservedAt < RESERVATION_MS) continue;
      await this.#store.endMachine(row.launchId, "launch-failed", now);
      report.ended++;
    }
    return report;
  }

  async #end(row: MachineRecord, reason: "balance" | "max-hours", now: number): Promise<void> {
    await this.#switchOff(row.instanceId!);
    await this.#store.endMachine(row.launchId, reason, now);
    this.#log(`rendr: switched off ${row.instanceId} (${reason === "balance" ? "its customer's balance ran out" : "it passed rendr's max hours"})`);
  }

  async #switchOff(id: string): Promise<void> {
    await this.#cloud.terminate(id);
    await this.#cloud.alarm.remove(id).catch(() => {});
    this.#instances.invalidate();
  }

  #adoption(instance: CloudInstance, now: number): MachineRecord {
    const spec = machineSpec(instance.type);
    const launchedAt = instance.launchedAt ?? now;
    return {
      launchId: instance.launchId && UUID.test(instance.launchId) ? instance.launchId : randomUUID(),
      instanceId: instance.id,
      userId: instance.userId!,
      kind: instance.role === ROLES.gpu ? "gpu" : "job",
      ...(instance.jobId ? { jobId: instance.jobId } : {}),
      machineType: instance.type,
      vcpus: spec?.vcpus ?? 1,
      microsPerHour: Math.round((spec?.usdPerHour ?? 0) * MICROS_PER_USD),
      reservedAt: launchedAt,
      launchedAt,
      meteredUntil: launchedAt,
      lastSeenAt: now,
    };
  }
}
