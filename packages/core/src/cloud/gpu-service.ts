import { machineSpec } from "./catalog.ts";
import { systemClock, type Clock } from "./clock.ts";
import { CloudError } from "./errors.ts";
import {
  ALARM_GRACE_MINUTES,
  type DefaultNetwork,
  type IdleAlarm,
  type ImageStore,
  type MachineSnapshot,
  type Placement,
  type RenderMachines,
} from "./machine.ts";
import type { SetupMachines } from "./setup.ts";

/** "off" means the image is ready and no GPU machine exists, so nothing is billed by the hour. */
export type GpuState = "not-set-up" | "setting-up" | "off" | "starting" | "running" | "stopping";

export interface GpuStatus {
  state: GpuState;
  /** The GPU machine, while one exists. */
  machineId?: string;
  machineType: string;
  gpu?: string;
  /** Price while a machine is on, if rendr knows the machine type. */
  usdPerHour?: number;
  /** When the current run began. Set while starting or running. */
  startedAt?: Date;
  /** Compute cost of the current run so far. */
  costSoFarUsd?: number;
  /** A machine switches itself off after this many minutes without a render. */
  idleStopMinutes: number;
}

export interface GpuServiceDeps {
  machines: RenderMachines;
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall">;
  alarm: IdleAlarm;
  /** Only to tell whether setup is under way. */
  setupMachines: Pick<SetupMachines, "find">;
}

export interface GpuServiceOptions {
  machineType: string;
  idleStopMinutes: number;
  /** How often to check while waiting for a machine to change state. */
  pollMs?: number;
  clock?: Clock;
}

const DEFAULT_POLL_MS = 5000;

/**
 * Switches the GPU on and off and reports what it costs. Switching on starts a fresh machine from rendr's
 * image; switching off deletes it. Works with any cloud's implementations of the interfaces in machine.ts.
 */
export class GpuService {
  #deps: GpuServiceDeps;
  #options: GpuServiceOptions;
  #pollMs: number;
  #clock: Clock;

  constructor(deps: GpuServiceDeps, options: GpuServiceOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#clock = options.clock ?? systemClock;
  }

  async status(): Promise<GpuStatus> {
    const [machine] = await this.#deps.machines.list();
    return machine ? this.#describe(machine) : this.#describeOff();
  }

  /**
   * Start a GPU machine, then wait up to `waitMs` for it to be running. Already on is fine. Returns the
   * state reached, which is "starting" if the wait ran out.
   */
  async start({ waitMs = 120_000 }: { waitMs?: number } = {}): Promise<GpuStatus> {
    let [machine] = await this.#deps.machines.list();
    if (machine?.state === "stopping" || machine?.state === "stopped") {
      // A machine on its way out, or one left stopped (which still costs its disk): make a fresh one.
      const old = machine.id;
      if (machine.state === "stopped") await this.#remove(old);
      const left = await this.#watch((machines) => !machines.some((candidate) => candidate.id === old), waitMs);
      if (left.some((candidate) => candidate.id === old)) {
        throw new CloudError("busy", "The last GPU machine is still switching off. Try again in a minute.");
      }
      machine = undefined;
    }

    machine ??= await this.#launch();
    const id = machine.id;
    const reached = (await this.#watch((machines) => machines.find((candidate) => candidate.id === id)?.state === "running", waitMs)).find(
      (candidate) => candidate.id === id,
    );
    // The cloud can take a moment to list a machine it has just created.
    return this.#describe(reached ?? machine);
  }

  /** Switch off (delete) the GPU machine, then wait up to `waitMs` for it to be gone. Already off is fine. */
  async stop({ waitMs = 0 }: { waitMs?: number } = {}): Promise<GpuStatus> {
    const machines = await this.#deps.machines.list();
    if (!machines.length) return this.#describeOff();
    for (const machine of machines) {
      if (machine.state !== "stopping") await this.#remove(machine.id);
    }
    const [left] = await this.#watch((remaining) => remaining.length === 0, waitMs);
    return left ? this.#describe({ ...left, state: "stopping" }) : this.#describeOff();
  }

  async #launch(): Promise<MachineSnapshot> {
    const { images, network, machines, alarm, setupMachines } = this.#deps;
    const { machineType, idleStopMinutes } = this.#options;
    const [image] = await images.list();
    if (image?.state !== "ready") {
      if (image?.state === "pending" || (await setupMachines.find())) {
        throw new CloudError("setup-incomplete", "The GPU image is still being set up. Run `rendr gpu setup` to follow it until it's ready.");
      }
      throw new CloudError("not-set-up", "There's no GPU image yet. Create it with `rendr gpu setup`.");
    }

    const placements = await network.placements(machineType);
    const firewallId = await network.findFirewall(placements[0]!.networkId);
    if (!firewallId) {
      throw new CloudError("not-set-up", "rendr's security group is missing. Run `rendr gpu remove`, then `rendr gpu setup` again.");
    }
    const id = await this.#launchInAnyZone(placements, image.id, firewallId);
    try {
      await alarm.ensure(id, idleStopMinutes + ALARM_GRACE_MINUTES, "remove");
    } catch (error) {
      // Never leave a machine running without its backstop.
      await machines.remove(id);
      throw error;
    }
    // Housekeeping for machines that have switched themselves off since; it doesn't matter if it fails.
    await alarm.prune().catch(() => {});
    return { id, type: machineType, state: "starting", startedAt: new Date(this.#clock.now()) };
  }

  /** Zones run out of GPU machines independently, so try each one. */
  async #launchInAnyZone(placements: Placement[], imageId: string, firewallId: string): Promise<string> {
    const { machineType } = this.#options;
    for (const placement of placements) {
      try {
        return await this.#deps.machines.launch({ machineType, imageId, subnetId: placement.subnetId, firewallId });
      } catch (error) {
        if (!(error instanceof CloudError && error.code === "no-capacity")) throw error;
      }
    }
    throw new CloudError("no-capacity", `AWS has no free ${machineType} machines in any zone of your default VPC right now. Try again in a few minutes.`);
  }

  async #remove(id: string): Promise<void> {
    await this.#deps.machines.remove(id);
    await this.#deps.alarm.remove(id);
  }

  /** Checks the machines until `done` or `waitMs` runs out, and returns the last list. */
  async #watch(done: (machines: MachineSnapshot[]) => boolean, waitMs: number): Promise<MachineSnapshot[]> {
    const deadline = this.#clock.now() + waitMs;
    for (;;) {
      const machines = await this.#deps.machines.list();
      if (done(machines) || this.#clock.now() >= deadline) return machines;
      await this.#clock.sleep(this.#pollMs);
    }
  }

  async #describeOff(): Promise<GpuStatus> {
    const [[image], setupMachine] = await Promise.all([this.#deps.images.list(), this.#deps.setupMachines.find()]);
    if (image?.state === "ready") return this.#describe(undefined, "off");
    return this.#describe(undefined, setupMachine || image?.state === "pending" ? "setting-up" : "not-set-up");
  }

  #describe(machine: MachineSnapshot | undefined, offState: GpuState = "off"): GpuStatus {
    const machineType = machine?.type ?? this.#options.machineType;
    const spec = machineSpec(machineType);
    const base = { machineType, gpu: spec?.gpu, usdPerHour: spec?.onDemandUsdPerHour, idleStopMinutes: this.#options.idleStopMinutes };
    if (!machine) return { state: offState, ...base };

    const on = machine.state === "starting" || machine.state === "running";
    const startedAt = on ? machine.startedAt : undefined;
    const hours = startedAt && Math.max(0, this.#clock.now() - startedAt.getTime()) / 3_600_000;
    return {
      state: machine.state === "stopped" ? "off" : machine.state,
      machineId: machine.id,
      ...base,
      startedAt,
      costSoFarUsd: hours !== undefined && spec ? hours * spec.onDemandUsdPerHour : undefined,
    };
  }
}
