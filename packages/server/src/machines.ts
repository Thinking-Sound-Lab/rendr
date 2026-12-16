import {
  ALARM_GRACE_MINUTES,
  CloudError,
  MAX_VCPUS_PER_CUSTOMER,
  MIN_BALANCE_TO_START_MICROS,
  MICROS_PER_USD,
  machineSpec,
  readyImage,
  withStoragePreamble,
  type AccountStore,
  type Clock,
  type GpuImage,
  type LaunchRequest,
  type MachineStore,
  type MachineView,
  type Placement,
} from "@rendr/core";

import type { CloudInstance, ServerCloud } from "./cloud.ts";
import type { InstanceSnapshot } from "./instances.ts";
import { machineToken } from "./machine-tokens.ts";
import { GPUS_UPDATING, tooLowToStart } from "./messages.ts";

/** rendr:role of each kind of customer machine (cloud/aws/session.ts). */
export const ROLES = { job: "gpu-job", gpu: "gpu" } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const JOB_ID = /^[A-Za-z0-9-]{1,64}$/;
/** EC2's limit on a startup script. */
const SCRIPT_BYTES = 16 * 1024;
/** How stale a listing may be for status; a few seconds, so customers polling don't each cost an EC2 call. */
const LIST_AGE_MS = 3_000;
/** How often a start checks its network's S3 gateway endpoint is still there. */
const ROUTE_CHECK_MS = 5 * 60_000;

const STATES: Partial<Record<CloudInstance["state"], MachineView["state"]>> = {
  pending: "starting",
  running: "running",
  stopping: "stopping",
  "shutting-down": "stopping",
  stopped: "stopped",
};

export interface MachineSettings {
  publicUrl: string;
  siteUrl: string;
  machineTokenSecret: string;
  maxVcpusPerCustomer: number;
  idleStopMinutes: number;
}

/**
 * Each customer's machines in rendr's account. A customer sees and deletes only machines tagged with them. A start is
 * checked here whatever the client says: a machine type from the catalog, rendr's newest ready image and rendr's
 * firewall, one of rendr's own subnets, a balance of $10 or more and room under the customer's vCPU cap (reserved in
 * one step in the store). Every machine gets its backstop alarm, and its storage preamble, which hands its storage proxy
 * the token it gets the customer's credentials with.
 */
export class CustomerMachines {
  #cloud: ServerCloud;
  #store: AccountStore & MachineStore;
  #instances: InstanceSnapshot;
  #clock: Clock;
  #settings: MachineSettings;
  /** When each network's S3 gateway endpoint was last found. */
  #routesChecked = new Map<string, number>();

  constructor(deps: { cloud: ServerCloud; store: AccountStore & MachineStore; instances: InstanceSnapshot; clock: Clock; settings: MachineSettings }) {
    this.#cloud = deps.cloud;
    this.#store = deps.store;
    this.#instances = deps.instances;
    this.#clock = deps.clock;
    this.#settings = deps.settings;
  }

  async list(uid: string, kind: "job" | "gpu", jobId?: string): Promise<MachineView[]> {
    const instances = await this.#instances.get(LIST_AGE_MS);
    return instances
      .filter((one) => one.userId === uid && one.role === ROLES[kind] && (jobId === undefined || one.jobId === jobId))
      .sort((a, b) => (b.launchedAt ?? 0) - (a.launchedAt ?? 0))
      .flatMap((one) => {
        const state = STATES[one.state];
        if (!state) return [];
        const live = state === "starting" || state === "running";
        return [
          {
            id: one.id,
            type: one.type,
            state,
            ...(live && one.launchedAt ? { startedAt: new Date(one.launchedAt).toISOString() } : {}),
            ...(one.jobId ? { jobId: one.jobId } : {}),
          },
        ];
      });
  }

  async launch(uid: string, request: LaunchRequest): Promise<{ id: string }> {
    const spec = machineSpec(String(request.machineType));
    if (!spec) throw new CloudError("invalid", `rendr has no machine type ${JSON.stringify(request.machineType)}.`);
    if (request.kind !== "job" && request.kind !== "gpu") throw new CloudError("invalid", "A machine is a job's or a plain GPU machine.");
    if (!UUID.test(String(request.launchId))) throw new CloudError("invalid", "A start needs a launch id (a UUID).");
    const jobId = request.kind === "job" ? String(request.jobId ?? "") : undefined;
    if (jobId !== undefined && !JOB_ID.test(jobId)) throw new CloudError("invalid", "A job machine needs its job's id.");
    const script = request.kind === "job" ? request.startupScript : undefined;
    if (request.kind === "job" && (typeof script !== "string" || !/^#![^\n]*\n/.test(script))) {
      throw new CloudError("invalid", "A job machine needs its startup script, starting with its #! line.");
    }

    const placements = await this.#cloud.network.placements(spec.instanceType);
    const placement = placements.find((one) => one.subnetId === request.subnetId);
    if (!placement) throw new CloudError("invalid", `${request.subnetId} isn't somewhere rendr starts ${spec.instanceType} machines.`);
    const [image, firewallId] = await Promise.all([
      this.#image(),
      this.#cloud.network.findFirewall(placement.networkId),
      // Machines' storage credentials work only from the VPC: without its S3 endpoint, a machine could never reach its files.
      this.#storageRoute(placement.networkId),
    ]);
    if (!firewallId) throw new CloudError("not-set-up", GPUS_UPDATING);

    const launchId = request.launchId;
    // Checked before anything is reserved, so a refused start never holds the customer's room for a while.
    const startupScript = withStoragePreamble(script, { server: this.#settings.publicUrl, token: machineToken(this.#settings.machineTokenSecret, launchId) });
    if (Buffer.byteLength(startupScript) > SCRIPT_BYTES) throw new CloudError("invalid", "That startup script is too big for a machine.");

    const reserved = await this.#store.reserveMachine(
      {
        launchId,
        userId: uid,
        kind: request.kind,
        jobId,
        machineType: spec.instanceType,
        vcpus: spec.vcpus,
        microsPerHour: Math.round(spec.usdPerHour * MICROS_PER_USD),
        reservedAt: this.#clock.now(),
      },
      { minBalanceMicros: MIN_BALANCE_TO_START_MICROS, maxVcpus: this.#settings.maxVcpusPerCustomer },
    );
    if (reserved === "plan") {
      throw new CloudError("quota", "That GPU or simultaneous machine count exceeds your plan. Check account_status and try an available GPU or stop a machine.");
    }
    if (reserved === "balance") {
      const account = await this.#store.account(uid);
      if (account?.subscription) throw new CloudError("balance", "A GPU needs 1 available monthly credit. Check Billing. Nothing was started.");
      throw tooLowToStart(account?.balanceMicros ?? 0, this.#settings.siteUrl);
    }
    if (reserved === "cap") {
      const account = await this.#store.account(uid);
      const limit = account?.subscription ? this.#settings.maxVcpusPerCustomer : Math.min(MAX_VCPUS_PER_CUSTOMER, this.#settings.maxVcpusPerCustomer);
      throw new CloudError(
        "quota",
        `rendr runs up to ${limit} vCPUs of machines for one account at a time, and yours are in use. Stop one, or wait for one to finish.`,
      );
    }
    if (reserved === "already") {
      // A retry of a start: the same machine, never a second one.
      const earlier = await this.#store.machine(launchId);
      if (!earlier || earlier.userId !== uid) throw new CloudError("invalid", "That launch id is taken. Start again.");
      if (earlier.machineType !== spec.instanceType || earlier.kind !== request.kind || earlier.jobId !== jobId) {
        throw new CloudError("invalid", "A retry must use the same GPU and job as its reservation.");
      }
      if (earlier.instanceId) return { id: earlier.instanceId };
      if (earlier.endedAt !== undefined) throw new CloudError("invalid", "That start failed. Start again.");
    }

    let id: string;
    try {
      id = await this.#cloud.launch({ kind: request.kind, machineType: spec.instanceType, imageId: image.id, subnetId: placement.subnetId, firewallId, jobId, startupScript, owner: uid, launchId });
    } catch (error) {
      await this.#store.endMachine(launchId, "launch-failed", this.#clock.now());
      throw explainLaunch(error);
    }
    try {
      await this.#cloud.alarm.ensure(id, this.#settings.idleStopMinutes + ALARM_GRACE_MINUTES, "remove");
    } catch (error) {
      // Nothing runs without the thing that switches it off.
      await this.#cloud.terminate(id).catch(() => {});
      await this.#store.endMachine(launchId, "launch-failed", this.#clock.now());
      throw error;
    }
    await this.#store.machineLaunched(launchId, id, this.#clock.now());
    this.#instances.invalidate();
    return { id };
  }

  /**
   * Deletes one of the customer's machines. Another customer's, or one that's gone, isn't found. EC2's listing lags a
   * launch by a few seconds, so a machine rendr recorded starting for this customer counts even before it's listed:
   * that's when a failed start deletes the machines it started a moment ago.
   */
  async remove(uid: string, kind: "job" | "gpu", id: string): Promise<void> {
    const instances = await this.#instances.get(0);
    const machine = instances.find((one) => one.id === id && one.userId === uid && one.role === ROLES[kind]);
    if (machine) {
      if (machine.state !== "terminated") await this.#cloud.terminate(id);
    } else {
      const recorded = await this.#store.machineByInstance(id);
      if (!recorded || recorded.userId !== uid || recorded.kind !== kind || recorded.endedAt !== undefined || instances.some((one) => one.id === id)) {
        throw new CloudError("not-found", `You have no machine ${id}.`);
      }
      await this.#cloud.terminate(id);
    }
    await this.#cloud.alarm.remove(id).catch(() => {});
    this.#instances.invalidate();
  }

  /** What status shows: whether rendr's image is ready. Ids are rendr's, not secrets. */
  async images(): Promise<GpuImage[]> {
    return this.#cloud.images.list();
  }

  async placements(machineType: string): Promise<Placement[]> {
    const spec = machineSpec(machineType);
    if (!spec) throw new CloudError("invalid", `rendr has no machine type ${JSON.stringify(machineType)}.`);
    return this.#cloud.network.placements(spec.instanceType);
  }

  async firewall(networkId: string): Promise<{ id?: string }> {
    const id = await this.#cloud.network.findFirewall(networkId);
    return id ? { id } : {};
  }

  async setup(): Promise<{ machine?: { id: string; type: string; state: string; setup: string } }> {
    const machine = await this.#cloud.setupMachines.find();
    return machine ? { machine: { id: machine.id, type: machine.type, state: machine.state, setup: machine.setup } } : {};
  }

  /**
   * Makes sure the network's S3 gateway endpoint is there (making it if not), at most every few minutes per network.
   * A failure refuses the start, before anything is reserved or started.
   */
  async #storageRoute(networkId: string): Promise<void> {
    const checked = this.#routesChecked.get(networkId);
    if (checked !== undefined && this.#clock.now() - checked < ROUTE_CHECK_MS) return;
    await this.#cloud.network.storageRoute(networkId);
    this.#routesChecked.set(networkId, this.#clock.now());
  }

  /**
   * rendr's newest ready image that machines can use (core's IMAGE_VERSION or newer: one without the storage proxy
   * would leave every machine without its files). While the admin makes one, nothing can start.
   */
  async #image(): Promise<GpuImage> {
    const image = readyImage(await this.#cloud.images.list());
    if (!image) throw new CloudError("not-set-up", GPUS_UPDATING);
    return image;
  }
}

/** AWS's errors about rendr's own account, in words a customer can act on. */
function explainLaunch(error: unknown): unknown {
  if (error instanceof CloudError && error.code === "quota") {
    return new CloudError("quota", "rendr's GPU machines of this type are all in use right now. Try another type (`--machine`), or again in a few minutes.");
  }
  return error;
}
