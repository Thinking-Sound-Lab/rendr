import { randomBytes } from "node:crypto";
import { IMAGE_VERSION } from "./bootstrap.ts";

import type { Clock } from "./clock.ts";
import { CloudError, errorText, withNote } from "./errors.ts";
import { ALARM_GRACE_MINUTES, type DefaultNetwork, type GpuImage, type IdleAlarm, type ImageStore, type JobMachines, type JobStorage, type Placement } from "./machine.ts";
import { launchInAnyZone } from "./zones.ts";

/*
 * What render jobs, cloud projects and GPU tasks share: getting ready to start a job machine from rendr's image,
 * starting one with its backstop alarm, and telling from what a machine wrote whether its work is done.
 */

/** What a customer is told while rendr's image is being made: nothing they can do but wait. */
export const GPUS_UPDATING = "rendr's GPUs are being updated. Try again in a few minutes.";

/**
 * A machine the cloud doesn't list yet may just be new, and one rendr is still starting has no id yet. After
 * this long, a machine that isn't listed has gone.
 */
export const LISTING_GRACE_MS = 3 * 60_000;

/** Where job machines start, found before anything is recorded or started. */
export interface LaunchTarget {
  /** The storage address machines use: `${address}/${key}`. */
  address: string;
  imageId: string;
  placements: Placement[];
  firewallId: string;
}

export interface LaunchTargetDeps {
  images: Pick<ImageStore, "list">;
  network: Pick<DefaultNetwork, "placements" | "findFirewall" | "storageRoute">;
  storage: Pick<JobStorage, "prepare">;
}

/**
 * The image machines start from: the newest ready one. While a new image is being made (`rendr gpu setup --update`),
 * that's the one before it, so machines keep starting.
 */
export function readyImage(images: GpuImage[]): GpuImage | undefined {
  return images.find((image) => image.state === "ready" && image.version >= IMAGE_VERSION);
}

/** Checks rendr's image, finds the zones that offer `machineType` and rendr's firewall, and prepares storage. Starts nothing. */
export async function launchTarget(deps: LaunchTargetDeps, machineType: string): Promise<LaunchTarget> {
  const image = readyImage(await deps.images.list());
  if (!image) throw new CloudError("not-set-up", GPUS_UPDATING);
  const placements = await deps.network.placements(machineType);
  const networkId = placements[0]?.networkId;
  if (!networkId) throw new CloudError("not-offered", `AWS doesn't offer ${machineType} where rendr's machines run.`);
  const firewallId = await deps.network.findFirewall(networkId);
  if (!firewallId) throw new CloudError("not-set-up", GPUS_UPDATING);
  const address = await deps.storage.prepare(await deps.network.storageRoute(networkId));
  return { address, imageId: image.id, placements, firewallId };
}

export interface OneMachineDeps {
  machines: JobMachines;
  alarm: IdleAlarm;
}

export interface OneMachineSpec {
  target: LaunchTarget;
  machineType: string;
  /** The rendr:job tag, so a later list finds this machine and only it. */
  jobId: string;
  startupScript: string;
  idleStopMinutes: number;
}

/**
 * Starts one machine and its backstop alarm. If the alarm can't be created, the machine is deleted: nothing is
 * left running without the thing that switches it off. Returns the machine's id. Callers prune old alarms once
 * they have started what they need.
 */
export async function startMachine(deps: OneMachineDeps, spec: OneMachineSpec): Promise<string> {
  const { target } = spec;
  const machineId = await launchInAnyZone(target.placements, spec.machineType, (placement) =>
    deps.machines.launch({
      machineType: spec.machineType,
      imageId: target.imageId,
      subnetId: placement.subnetId,
      firewallId: target.firewallId,
      jobId: spec.jobId,
      startupScript: spec.startupScript,
    }),
  );
  try {
    await deps.alarm.ensure(machineId, spec.idleStopMinutes + ALARM_GRACE_MINUTES, "remove");
  } catch (error) {
    try {
      await deps.machines.remove(machineId);
    } catch (cleanup) {
      // The first error is what the user can fix; this one says what is still running.
      throw withNote(error, `rendr then couldn't delete ${machineId} (${errorText(cleanup)}). It switches itself off when its work ends, and after its idle minutes at most.`);
    }
    await deps.alarm.remove(machineId).catch(() => {});
    throw error;
  }
  return machineId;
}

export interface MachineOutcome {
  done: boolean;
  ok: boolean;
  failure?: string;
}

/** Whether a status a machine wrote is its last: "done" or "failed <reason>". */
export function isFinished(status: string | undefined): boolean {
  const text = status?.trim();
  return text === "done" || Boolean(text?.startsWith("failed"));
}

/**
 * Marks the status at `key` "failed cancelled" unless it's already a last status. The write goes through only if the
 * status hasn't changed since it was read, so a last status the machine writes meanwhile isn't replaced. Returns the
 * status it ends with.
 */
export async function markCancelled(storage: Pick<JobStorage, "readVersioned" | "writeIf">, key: string): Promise<string | undefined> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await storage.readVersioned(key);
    if (isFinished(current?.text)) return current!.text.trim();
    if (await storage.writeIf(key, "failed cancelled", current?.version)) return "failed cancelled";
  }
  return (await storage.readVersioned(key))?.text.trim();
}

/**
 * Where one machine's work is, from the status it writes ("done" or "failed <reason>") and whether the cloud
 * still lists it. List the machines before reading the status: a machine writes its last status before it
 * switches off, so a list that no longer has it was made after that write, and the read then sees it. `gone` is
 * true when the cloud lists the machine as switching off: then there's no waiting for it to be listed.
 */
export function machineOutcome(input: { status: string | undefined; machineId: string | undefined; on: boolean; age: number; gone?: boolean }): MachineOutcome {
  const status = input.status?.trim();
  if (status === "done") return { done: true, ok: true };
  if (status?.startsWith("failed")) return { done: true, ok: false, failure: status.slice("failed".length).trim() || "unknown error" };
  if (input.on || (!input.gone && input.age < LISTING_GRACE_MS)) return { done: false, ok: false };
  if (!input.machineId) return { done: true, ok: false, failure: "its machine never started" };
  return { done: true, ok: false, failure: "its machine switched itself off before it finished" };
}

/** Sortable and readable: 20261118-201530-a1b2, or p-20261118-201530-a1b2 with a prefix. */
export function newId(clock: Clock, prefix?: string): string {
  const stamp = new Date(clock.now()).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const id = `${stamp}-${randomBytes(2).toString("hex")}`;
  return prefix ? `${prefix}-${id}` : id;
}

/** How long a command an agent runs may wait for work in the cloud: agents' shell tools give up at about two minutes. */
export const AGENT_WAIT_MS = 90_000;

/** What's left of an agent's wait that began at `began` (Date.now() time), so the work before the wait comes out of it. */
export function waitLeft(began: number, now = Date.now()): number {
  return Math.max(0, AGENT_WAIT_MS - (now - began));
}

/** Waits one poll, but never past `deadline`. Returns false, without waiting, once the deadline has passed. */
export async function waitUntil(clock: Clock, deadline: number, pollMs: number): Promise<boolean> {
  const left = deadline - clock.now();
  if (left <= 0) return false;
  await clock.sleep(Math.min(pollMs, left));
  return true;
}
