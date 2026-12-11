import { randomUUID } from "node:crypto";

import { CloudError } from "../errors.ts";
import type {
  DefaultNetwork,
  GpuImage,
  IdleAlarm,
  ImageStore,
  JobLaunch,
  JobMachines,
  JobMachineSnapshot,
  MachineSnapshot,
  Placement,
  RenderLaunch,
  RenderMachines,
} from "../machine.ts";
import type { SetupMachines, SetupMachineSnapshot } from "../setup.ts";
import type { GpuApi } from "./api.ts";
import { GPU_PATHS, type LaunchRequest, type MachineView } from "./protocol.ts";

/*
 * The customer's machines, and what they start from, through rendr's GPU server. The server picks rendr's image and
 * firewall itself and checks every start (the balance, the customer's vCPU cap), so the ids in a launch spec other than
 * the machine type and subnet are only what the services pass along. A launch carries a new launch id, sent again
 * unchanged if the request has to be retried, so a retry can't start a second machine.
 */

function snapshot(view: MachineView): MachineSnapshot {
  return { id: view.id, type: view.type, state: view.state, ...(view.startedAt ? { startedAt: new Date(view.startedAt) } : {}) };
}

/** Machines for render jobs, projects and GPU tasks, by job id. */
export class RendrJobMachines implements JobMachines {
  #api: GpuApi;

  constructor(api: GpuApi) {
    this.#api = api;
  }

  async list(jobId?: string): Promise<JobMachineSnapshot[]> {
    const { machines } = await this.#api.call<{ machines: MachineView[] }>(GPU_PATHS.machines, { kind: "job", jobId });
    return machines.map((view) => ({ ...snapshot(view), jobId: view.jobId ?? "" }));
  }

  async launch(spec: JobLaunch): Promise<string> {
    const request: LaunchRequest = {
      kind: "job",
      launchId: randomUUID(),
      machineType: spec.machineType,
      subnetId: spec.subnetId,
      jobId: spec.jobId,
      startupScript: spec.startupScript,
    };
    return (await this.#api.call<{ id: string }>(GPU_PATHS.launch, request, { retry: true })).id;
  }

  async remove(id: string): Promise<void> {
    await this.#api.call(GPU_PATHS.terminate, { kind: "job", id });
  }
}

/** Plain GPU machines (`rendr gpu start`). */
export class RendrGpuMachines implements RenderMachines {
  #api: GpuApi;

  constructor(api: GpuApi) {
    this.#api = api;
  }

  async list(): Promise<MachineSnapshot[]> {
    const { machines } = await this.#api.call<{ machines: MachineView[] }>(GPU_PATHS.machines, { kind: "gpu" });
    return machines.map(snapshot);
  }

  async launch(spec: RenderLaunch): Promise<string> {
    const request: LaunchRequest = { kind: "gpu", launchId: randomUUID(), machineType: spec.machineType, subnetId: spec.subnetId };
    return (await this.#api.call<{ id: string }>(GPU_PATHS.launch, request, { retry: true })).id;
  }

  async remove(id: string): Promise<void> {
    await this.#api.call(GPU_PATHS.terminate, { kind: "gpu", id });
  }
}

/** rendr's image, as the server reports it. Only rendr's admin makes or deletes images (`rendr gpu setup`). */
export class RendrImages implements Pick<ImageStore, "list"> {
  #api: GpuApi;

  constructor(api: GpuApi) {
    this.#api = api;
  }

  async list(): Promise<GpuImage[]> {
    return (await this.#api.call<{ images: GpuImage[] }>(GPU_PATHS.images, {})).images;
  }
}

/** Where machines go, as the server reports it. The server owns the network: customers never change it. */
export class RendrNetwork implements DefaultNetwork {
  #api: GpuApi;

  constructor(api: GpuApi) {
    this.#api = api;
  }

  async placements(machineType: string): Promise<Placement[]> {
    return (await this.#api.call<{ placements: Placement[] }>(GPU_PATHS.placements, { machineType })).placements;
  }

  async findFirewall(networkId: string): Promise<string | undefined> {
    return (await this.#api.call<{ id?: string }>(GPU_PATHS.firewall, { networkId })).id;
  }

  async createFirewall(_networkId: string): Promise<string> {
    throw new CloudError("permission", "rendr's GPU server keeps its own firewall.");
  }

  /** The server reaches storage itself; machines reach it through their storage proxy. */
  async storageRoute(_networkId: string): Promise<string> {
    return "rendr";
  }
}

/** Whether rendr's admin is making a new image, so status can say rendr's GPUs are being updated. */
export class RendrSetupState implements Pick<SetupMachines, "find"> {
  #api: GpuApi;

  constructor(api: GpuApi) {
    this.#api = api;
  }

  async find(): Promise<SetupMachineSnapshot | undefined> {
    const { machine } = await this.#api.call<{ machine?: SetupMachineSnapshot & { startedAt?: string } }>(GPU_PATHS.setup, {});
    return machine && { ...machine, ...(machine.startedAt ? { startedAt: new Date(machine.startedAt) } : {}) };
  }
}

/** The server makes each machine's backstop alarm when it starts it, and prunes them; nothing to do here. */
export class RendrAlarm implements IdleAlarm {
  async ensure(): Promise<void> {}
  async remove(): Promise<void> {}
  async prune(): Promise<void> {}
}
