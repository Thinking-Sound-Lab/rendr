/*
 * The cloud-neutral parts the GPU services work with. rendr sets a machine up once and saves its system
 * disk as an image; every GPU machine starts as a fresh copy of that image and is deleted when it stops,
 * so nothing but the image is kept (and paid for) between renders. Each cloud implements these interfaces.
 */

/** What a machine is doing, in cloud-neutral terms. */
export type MachineState = "starting" | "running" | "stopping" | "stopped";

/** A machine as the cloud reports it. */
export interface MachineSnapshot {
  id: string;
  /** Cloud machine type, e.g. "g7e.2xlarge". */
  type: string;
  state: MachineState;
  /** When the current run began. Set while starting or running. */
  startedAt?: Date;
  zone?: string;
}

/** Where a machine goes in the account's default network. */
export interface Placement {
  networkId: string;
  subnetId: string;
  zone: string;
}

/** The account's default network. rendr uses it as it is and only adds a firewall. */
export interface DefaultNetwork {
  /** Subnets of the default network in zones that offer `machineType`, in the order to try them. */
  placements(machineType: string): Promise<Placement[]>;
  findFirewall(networkId: string): Promise<string | undefined>;
  /** A firewall that lets nothing in. The machines only make outgoing connections. */
  createFirewall(networkId: string): Promise<string>;
}

/** rendr's image: the saved system disk of a set-up machine, with Blender and the idle timer installed. */
export interface GpuImage {
  id: string;
  name: string;
  /** "pending" while the cloud is still saving it. */
  state: "pending" | "ready" | "failed";
}

/** rendr's saved images. */
export interface ImageStore {
  /** Newest first. */
  list(): Promise<GpuImage[]>;
  /**
   * Saves a stopped machine's system disk as a new image and returns its id. Names are unique: saving under
   * a name that's taken returns that image, so two rendr processes following one setup save it once.
   */
  capture(machineId: string, name: string): Promise<string>;
  /** Deletes the image and the disk copy it keeps. */
  remove(id: string): Promise<void>;
}

export interface RenderLaunch {
  machineType: string;
  imageId: string;
  subnetId: string;
  firewallId: string;
}

/** The machines that render. Each starts from rendr's image and is deleted, with its disk, when it stops. */
export interface RenderMachines {
  /** Machines that still exist, newest first. */
  list(): Promise<MachineSnapshot[]>;
  /** Returns the new machine's id. */
  launch(spec: RenderLaunch): Promise<string>;
  /** Deletes the machine and its disk. */
  remove(id: string): Promise<void>;
}

/** The backstop alarm acts this long after the machine's own idle timer should have. */
export const ALARM_GRACE_MINUTES = 15;

/** A cloud-side backstop that acts on an idle machine, in case the machine's own idle timer fails. */
export interface IdleAlarm {
  /** `then` is what happens to the machine: GPU machines are deleted, the machine being set up is stopped. */
  ensure(machineId: string, idleMinutes: number, then: "stop" | "remove"): Promise<void>;
  remove(machineId: string): Promise<void>;
  /** Deletes alarms whose machine no longer exists, e.g. one that switched itself off. */
  prune(): Promise<void>;
}
