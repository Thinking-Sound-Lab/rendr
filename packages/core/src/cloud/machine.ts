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
  /**
   * A private route from the network to the cloud's file storage, created if needed. Storage can then let
   * machines on this route in without credentials, which they don't have. Returns the route's id.
   */
  storageRoute(networkId: string): Promise<string>;
}

/** rendr's image: the saved system disk of a set-up machine, with Blender and the idle timer installed. */
export interface GpuImage {
  id: string;
  name: string;
  /** "pending" while the cloud is still saving it. */
  state: "pending" | "ready" | "failed";
  /** What it offers machines (IMAGE_VERSION when it was made); 1 for an image made before versions were recorded. */
  version: number;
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

export interface JobLaunch extends RenderLaunch {
  jobId: string;
  /** Runs once, as root, when the machine boots. */
  startupScript: string;
}

export interface JobMachineSnapshot extends MachineSnapshot {
  jobId: string;
}

/** Machines started for one render job. Each renders its frames, uploads them and deletes itself. */
export interface JobMachines {
  /** Machines that still exist, for one job or all of them. */
  list(jobId?: string): Promise<JobMachineSnapshot[]>;
  launch(spec: JobLaunch): Promise<string>;
  remove(id: string): Promise<void>;
}

export interface StoredFile {
  key: string;
  size: number;
  /** When it was last written, if storage says. */
  modified?: Date;
}

/** Where render jobs keep their files: scenes going up, frames coming back. Keys are "/"-separated paths. */
export interface JobStorage {
  /**
   * Create the storage if needed, and let machines on `routeId` (see DefaultNetwork.storageRoute) read and
   * write job files without signing in. Returns the address machines use: `${address}/${key}`.
   */
  prepare(routeId: string): Promise<string>;
  /**
   * Uploads file to key. A big file goes up in parts. With `resume`, an upload stopped by `signal` keeps the parts it
   * sent, and the next upload of the same file to the same key carries on from them (starting again if the file
   * changed since). Without it, nothing is looked up first: for keys that are never uploaded twice.
   */
  upload(key: string, file: string, options?: { signal?: AbortSignal; resume?: boolean }): Promise<void>;
  write(key: string, text: string): Promise<void>;
  /** Undefined when there's no such file. */
  read(key: string): Promise<string | undefined>;
  /** The file's text, the version `writeIf` checks against, and when it was written. Undefined when there's no such file. */
  readVersioned(key: string): Promise<{ text: string; version: string; modified?: Date } | undefined>;
  /**
   * Writes the file only if it is still at `version` or, when `version` is undefined, only if it doesn't exist.
   * The check and the write are one step in storage. Returns false, having written nothing, when another write
   * got there first.
   */
  writeIf(key: string, text: string, version: string | undefined): Promise<boolean>;
  list(prefix: string): Promise<StoredFile[]>;
  /** Deletes these files. One that isn't there is no error. */
  remove(keys: string[]): Promise<void>;
  /**
   * Downloads key to file. Until it's complete it's file + ".part"; a download stopped by `signal` leaves that, and the
   * next download of the same key to the same file carries on from it (starting again if the file changed since).
   */
  download(key: string, file: string, options?: { signal?: AbortSignal }): Promise<void>;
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
