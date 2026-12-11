import { bootstrapScript, IMAGE_VERSION, parseBootLog, type BootReport } from "./bootstrap.ts";
import { machineSpec, SNAPSHOT_USD_PER_GB_MONTH } from "./catalog.ts";
import { systemClock, type Clock } from "./clock.ts";
import { CloudError } from "./errors.ts";
import { launchInAnyZone } from "./zones.ts";
import {
  ALARM_GRACE_MINUTES,
  type DefaultNetwork,
  type GpuImage,
  type IdleAlarm,
  type ImageStore,
  type MachineSnapshot,
  type Placement,
  type RenderMachines,
} from "./machine.ts";

/** How far first-boot setup got. Recorded on the machine, so following setup can stop and resume. */
export type SetupState = "in-progress" | "ok" | "failed";

/** The cloud's OS image with GPU drivers, which setup starts from. */
export interface BaseImage {
  id: string;
  name: string;
  rootDevice: string;
  rootDiskGb: number;
}

export interface ImageCatalog {
  baseImage(): Promise<BaseImage>;
}

export interface SetupLaunch {
  machineType: string;
  image: BaseImage;
  subnetId: string;
  /** Unset only when checking, before the firewall exists. */
  firewallId?: string;
  diskGb: number;
  /** Runs once, as root, on first boot. */
  firstBootScript: string;
}

export interface SetupMachineSnapshot extends MachineSnapshot {
  setup: SetupState;
}

/** The temporary machine that sets itself up, so its disk can be saved as rendr's image. */
export interface SetupMachines {
  find(): Promise<SetupMachineSnapshot | undefined>;
  /** Checks permissions and settings without creating anything. */
  check(spec: SetupLaunch): Promise<void>;
  /** Returns the new machine's id. The machine is marked as rendr's, with setup "in-progress". */
  launch(spec: SetupLaunch): Promise<string>;
  /** The machine's serial console, where the first-boot script reports progress. */
  bootLog(id: string): Promise<string>;
  markSetup(id: string, state: SetupState): Promise<void>;
  /** Deletes the machine and its disk. */
  remove(id: string): Promise<void>;
}

export interface SetupDeps {
  setupMachines: SetupMachines;
  images: ImageStore;
  /** To delete GPU machines along with the image. */
  machines: Pick<RenderMachines, "list" | "remove">;
  network: DefaultNetwork;
  baseImages: ImageCatalog;
  alarm: IdleAlarm;
}

export interface SetupOptions {
  machineType: string;
  blenderVersion: string;
  idleStopMinutes: number;
  maxRunHours: number;
  diskGb: number;
  pollMs?: number;
  /** Give up on first-boot setup this long after the machine was created. */
  timeoutMs?: number;
  clock?: Clock;
}

export interface SetupPlan {
  machineType: string;
  gpu?: string;
  usdPerHour?: number;
  placement: Placement;
  /** Unset when setup will create the firewall. */
  firewallId?: string;
  baseImage: BaseImage;
  diskGb: number;
  /** The most the image can cost to keep. The cloud bills only the disk space it actually uses. */
  imageUsdPerMonth: number;
  /** The backstop alarm switches a machine off after this many idle minutes. */
  alarmMinutes: number;
  /** Typical time the machine runs to set itself up. */
  setupMinutes: number;
  /** Typical time to save the image afterwards. */
  saveMinutes: number;
  /** Rough one-off cost of the setup run. */
  setupUsd?: number;
  blenderVersion: string;
  /**
   * The ready image this one replaces, when setup makes a new image beside it (`rendr gpu setup --update`). Customers'
   * machines keep starting from it until the new one is ready; then it's deleted.
   */
  replaces?: string;
}

export interface SetupResult extends BootReport {
  /** The machine being set up, while it exists. */
  machineId?: string;
  imageId?: string;
}

const SETUP_MINUTES = 15;
const SAVE_MINUTES = 10;
const DEFAULT_TIMEOUT_MS = 45 * 60_000;
/** Long enough for a whole setup, saving the image included. */
const DEFAULT_FOLLOW_MS = 90 * 60_000;
const DEFAULT_POLL_MS = 15_000;
/** After the machine stops, its last console lines can take a little while to arrive. Check this many more times. */
const LOG_RETRIES = 4;
const SAVING = "Saving the machine's disk as rendr's GPU image";

/**
 * Makes rendr's GPU image in the account's default network: a machine sets itself up and switches itself
 * off, rendr saves its disk as the image, then deletes the machine. `plan` only reads, so people can see
 * what will be created and what it costs; `create` starts it; `follow` sees it through.
 */
export class GpuSetup {
  #deps: SetupDeps;
  #options: SetupOptions;
  #pollMs: number;
  #timeoutMs: number;
  #clock: Clock;

  constructor(deps: SetupDeps, options: SetupOptions) {
    this.#deps = deps;
    this.#options = options;
    this.#pollMs = options.pollMs ?? DEFAULT_POLL_MS;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#clock = options.clock ?? systemClock;
  }

  /**
   * What setup would create, found with read-only calls. Also checks permissions with a dry run. With `update`, a new
   * image is made beside the ready one, which machines keep starting from until the new one is ready.
   */
  async plan(options: { update?: boolean } = {}): Promise<SetupPlan> {
    const { network, baseImages, setupMachines } = this.#deps;
    const { machineType, blenderVersion } = this.#options;
    const replaces = await this.#requireNotSetUp(options.update ?? false);

    const [placement] = await network.placements(machineType);
    const [firewallId, baseImage] = await Promise.all([network.findFirewall(placement!.networkId), baseImages.baseImage()]);
    const diskGb = Math.max(this.#options.diskGb, baseImage.rootDiskGb);
    await setupMachines.check(this.#spec(placement!, baseImage, firewallId, diskGb, "#!/bin/bash\n"));

    const spec = machineSpec(machineType);
    return {
      machineType,
      gpu: spec?.gpu,
      usdPerHour: spec?.onDemandUsdPerHour,
      placement: placement!,
      firewallId,
      baseImage,
      diskGb,
      imageUsdPerMonth: diskGb * SNAPSHOT_USD_PER_GB_MONTH,
      alarmMinutes: this.#options.idleStopMinutes + ALARM_GRACE_MINUTES,
      setupMinutes: SETUP_MINUTES,
      saveMinutes: SAVE_MINUTES,
      setupUsd: spec && (spec.onDemandUsdPerHour * SETUP_MINUTES) / 60,
      blenderVersion,
      ...(replaces ? { replaces } : {}),
    };
  }

  /** Start the machine that sets itself up, and return its id. `follow` sees the rest through. */
  async create(plan: SetupPlan, onProgress: (message: string) => void = () => {}): Promise<string> {
    const { network, setupMachines, images, alarm } = this.#deps;
    await this.#requireNotSetUp(plan.replaces !== undefined);
    // An image the cloud failed to save earlier would only get in the way. A ready one stays until the new one is.
    for (const image of await images.list()) if (image.state === "failed") await images.remove(image.id);

    const firewallId = plan.firewallId ?? (await network.createFirewall(plan.placement.networkId));
    const script = bootstrapScript({
      blenderVersion: plan.blenderVersion,
      idleStopMinutes: this.#options.idleStopMinutes,
      maxRunHours: this.#options.maxRunHours,
    });
    // The planned zone first, then the network's others: zones run out of GPU machines independently.
    const others = (await network.placements(plan.machineType)).filter((one) => one.networkId === plan.placement.networkId && one.subnetId !== plan.placement.subnetId);
    let zone = plan.placement.zone;
    const id = await launchInAnyZone([plan.placement, ...others], plan.machineType, async (placement) => {
      const launched = await setupMachines.launch(this.#spec(placement, plan.baseImage, firewallId, plan.diskGb, script));
      zone = placement.zone;
      return launched;
    });
    onProgress(`Created ${id} in ${zone}. It sets itself up in about ${plan.setupMinutes} minutes, then saving the image takes about ${plan.saveMinutes}.`);
    await alarm.ensure(id, plan.alarmMinutes, "stop");
    return id;
  }

  /** Create the image and wait until it's ready. */
  async run(plan: SetupPlan, onProgress: (message: string) => void = () => {}): Promise<SetupResult> {
    await this.create(plan, onProgress);
    return this.follow(onProgress);
  }

  /**
   * See setup through for up to `waitMs`: wait for the machine to set itself up and switch itself off,
   * save its disk as the image, wait for the image, then delete the machine. Each step is recorded in the
   * cloud, so this can stop and be called again at any point. Returns `done: false` if setup is still
   * going when the wait runs out.
   */
  async follow(onProgress: (message: string) => void = () => {}, { waitMs = DEFAULT_FOLLOW_MS }: { waitMs?: number } = {}): Promise<SetupResult> {
    const { setupMachines, images } = this.#deps;
    const deadline = this.#clock.now() + waitMs;
    const machine = await setupMachines.find();
    const listed = await images.list();
    // The image this machine is saved as (its name says so); without one, the newest. An older image may be ready
    // beside it, still used by customers' machines until this one is.
    let image = machine ? listed.find((one) => one.name === this.#imageName(machine.id)) : listed[0];
    if (!machine && !image) throw new CloudError("not-set-up", "There's no GPU image yet. Create it with `rendr gpu setup`.");

    let report: BootReport = { done: true, ok: true, checks: {}, progress: [] };
    if (machine) {
      report = await this.#followMachine(machine, deadline, onProgress);
      if (!report.done) return { ...report, machineId: machine.id };
      if (!report.ok) {
        await this.#removeSetupMachine(machine.id);
        return report;
      }
      image ??= { id: await images.capture(machine.id, this.#imageName(machine.id)), name: "", state: "pending", version: IMAGE_VERSION };
    }

    if (image!.state === "pending") onProgress(SAVING);
    image = await this.#waitForImage(image!, deadline);
    if (image.state === "pending") {
      return { ...report, done: false, ok: false, progress: [...report.progress, SAVING], machineId: machine?.id, imageId: image.id };
    }
    if (machine) await this.#removeSetupMachine(machine.id);
    if (image.state === "failed") {
      await images.remove(image.id);
      return { ...report, ok: false, failure: "the cloud couldn't save the image" };
    }
    // Machines start from the newest ready image now, so older ones can go. Machines already running from one keep
    // running: an image is only what a machine starts from.
    for (const old of await images.list()) if (old.id !== image.id) await images.remove(old.id);
    return { ...report, imageId: image.id };
  }

  /** Delete the GPU machines, the machine being set up and the image. The firewall stays. Returns what was deleted. */
  async remove(): Promise<string[]> {
    const { machines, setupMachines, images, alarm } = this.#deps;
    const removed: string[] = [];
    for (const machine of await machines.list()) {
      await machines.remove(machine.id);
      await alarm.remove(machine.id);
      removed.push(machine.id);
    }
    const machine = await setupMachines.find();
    if (machine) {
      await this.#removeSetupMachine(machine.id);
      removed.push(machine.id);
    }
    for (const image of await images.list()) {
      await images.remove(image.id);
      removed.push(image.id);
    }
    return removed;
  }

  /** Throws if setup is under way, or, unless `update`, if an image is ready. Returns the ready image, if any. */
  async #requireNotSetUp(update: boolean): Promise<string | undefined> {
    const [machine, images] = await Promise.all([this.#deps.setupMachines.find(), this.#deps.images.list()]);
    if (machine || images.some((image) => image.state === "pending")) {
      throw new CloudError("busy", "Setup is already under way. Run `rendr gpu setup` to follow it.");
    }
    const ready = images.find((image) => image.state === "ready");
    if (ready && !update) {
      if (ready.version < IMAGE_VERSION) {
        throw new CloudError(
          "image-outdated",
          `The GPU image (${ready.id}) was made by an older rendr, which machines can't use now: customers' machines start only from a newer one. Make it with \`rendr gpu setup --update\`.`,
        );
      }
      throw new CloudError(
        "already-set-up",
        `The GPU image already exists (${ready.id}). To make a new one beside it, which customers' machines start from once it's ready, run \`rendr gpu setup --update\`.`,
      );
    }
    return ready?.id;
  }

  /** Wait for first-boot setup, which switches the machine off when it's done, whether it worked or not. */
  async #followMachine(machine: SetupMachineSnapshot, deadline: number, onProgress: (message: string) => void): Promise<BootReport> {
    const { setupMachines } = this.#deps;
    const { id } = machine;
    if (machine.setup !== "in-progress") {
      // Recorded by an earlier follow. The console still has the GPU checks and any failure.
      const report = parseBootLog(await setupMachines.bootLog(id));
      const ok = machine.setup === "ok";
      return { ...report, done: true, ok, failure: ok ? undefined : (report.failure ?? "unknown error") };
    }

    // Measured from when the machine was created, so following again later doesn't restart the clock.
    const giveUpAt = (machine.startedAt?.getTime() ?? this.#clock.now()) + this.#timeoutMs;
    const shown = new Set<string>();
    let checksSinceStop = 0;
    for (;;) {
      const current = await setupMachines.find();
      if (current?.id !== id) throw new CloudError("busy", "The machine being set up was removed or replaced.");
      const report = parseBootLog(await setupMachines.bootLog(id));
      for (const message of report.progress) {
        if (!shown.has(message)) onProgress(message);
        shown.add(message);
      }

      if (current.state === "stopped") {
        if (report.done || checksSinceStop++ >= LOG_RETRIES) {
          const result = report.done ? report : { ...report, done: true, failure: "the machine switched off before setup reported a result" };
          await setupMachines.markSetup(id, result.ok ? "ok" : "failed");
          return result;
        }
      } else if (this.#clock.now() >= giveUpAt) {
        await this.#removeSetupMachine(id);
        const minutes = Math.round(this.#timeoutMs / 60_000);
        throw new CloudError("timeout", `Setup didn't finish within ${minutes} minutes, so rendr deleted the machine. Run \`rendr gpu setup\` to try again.`);
      } else if (this.#clock.now() >= deadline) {
        return report;
      }
      await this.#clock.sleep(this.#pollMs);
    }
  }

  async #waitForImage(image: GpuImage, deadline: number): Promise<GpuImage> {
    while (image.state === "pending" && this.#clock.now() < deadline) {
      await this.#clock.sleep(this.#pollMs);
      // The cloud can take a moment to list an image it has just started saving.
      image = (await this.#deps.images.list()).find((candidate) => candidate.id === image.id) ?? image;
    }
    return image;
  }

  async #removeSetupMachine(id: string): Promise<void> {
    await this.#deps.setupMachines.remove(id);
    await this.#deps.alarm.remove(id);
  }

  /** One name per setup machine, e.g. rendr-gpu-blender-5.2.2-i-0abc, so it's only ever saved once. */
  #imageName(machineId: string): string {
    return `rendr-gpu-blender-${this.#options.blenderVersion}-${machineId}`;
  }

  #spec(placement: Placement, image: BaseImage, firewallId: string | undefined, diskGb: number, firstBootScript: string): SetupLaunch {
    return { machineType: this.#options.machineType, image, subnetId: placement.subnetId, firewallId, diskGb, firstBootScript };
  }
}
