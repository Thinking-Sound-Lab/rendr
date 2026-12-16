import { type AccountStore, type Clock, type MachineCredentials, type MachineStore } from "@rendr/core";

import type { ServerCloud, TemporaryCredentials } from "./cloud.ts";
import type { InstanceSnapshot } from "./instances.ts";
import { launchOfToken } from "./machine-tokens.ts";
import { Refusal } from "./messages.ts";

/** Credentials are handed out again until this long before they expire, then made afresh. */
const REUSE_UNTIL_MS = 10 * 60_000;
/** Machines may be on this long past rendr's max hours before the meter switches them off. */
export const MAX_HOURS_GRACE_MS = 15 * 60_000;

export interface CredentialSettings {
  machineTokenSecret: string;
  bucket: string;
  region: string;
  maxRunHours: number;
}

/**
 * Storage credentials for one machine's storage proxy (../../core/cloud/storage-proxy.py): they reach only its
 * customer's folders, and only from rendr's machines' network (the machine-storage role's policy, packages/infra). Given
 * only while the machine is on, under its max hours, and its customer's balance is above $0. Each machine's are kept
 * and handed out again until shortly before they expire, so a machine asking in a loop costs one STS call an hour.
 */
export class MachineCredentialService {
  #cloud: ServerCloud;
  #store: AccountStore & MachineStore;
  #instances: InstanceSnapshot;
  #clock: Clock;
  #settings: CredentialSettings;
  #kept = new Map<string, TemporaryCredentials>();

  constructor(deps: { cloud: ServerCloud; store: AccountStore & MachineStore; instances: InstanceSnapshot; clock: Clock; settings: CredentialSettings }) {
    this.#cloud = deps.cloud;
    this.#store = deps.store;
    this.#instances = deps.instances;
    this.#clock = deps.clock;
    this.#settings = deps.settings;
  }

  async issue(authorization: string | null): Promise<MachineCredentials> {
    const token = /^Bearer\s+(\S+)\s*$/.exec(authorization ?? "")?.[1];
    const launchId = token ? launchOfToken(this.#settings.machineTokenSecret, token) : undefined;
    const refused = new Refusal("permission", "This machine can't have storage credentials.");
    if (!launchId) throw refused;
    const machine = await this.#store.machine(launchId);
    if (!machine?.instanceId || machine.endedAt !== undefined) throw refused;
    const now = this.#clock.now();
    if ((machine.launchedAt ?? machine.reservedAt) + this.#settings.maxRunHours * 3_600_000 + MAX_HOURS_GRACE_MS < now) throw refused;
    const [instances, account] = await Promise.all([this.#instances.get(10_000), this.#store.account(machine.userId)]);
    const instance = instances.find((one) => one.id === machine.instanceId);
    // Just started: it may not be listed yet.
    const listed = instance ? instance.state === "pending" || instance.state === "running" : now - (machine.launchedAt ?? now) < 5 * 60_000;
    const funded = machine.creditsPerHour === undefined ? account?.balanceMicros : account?.subscription?.credits;
    if (!listed || (funded ?? 0) <= 0) throw refused;

    let credentials = this.#kept.get(launchId);
    if (!credentials || credentials.expiration - REUSE_UNTIL_MS <= now) {
      credentials = await this.#cloud.machineCredentials(machine.userId, `rendr-${machine.instanceId}`);
      this.#kept.set(launchId, credentials);
      for (const [id, kept] of this.#kept) if (kept.expiration <= now) this.#kept.delete(id);
    }
    return {
      accessKeyId: credentials.accessKeyId,
      secretAccessKey: credentials.secretAccessKey,
      sessionToken: credentials.sessionToken,
      expiration: new Date(credentials.expiration).toISOString(),
      bucket: this.#settings.bucket,
      region: this.#settings.region,
      uid: machine.userId,
    };
  }
}
