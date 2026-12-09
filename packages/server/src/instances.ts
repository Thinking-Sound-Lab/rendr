import type { Clock } from "@rendr/core";

import type { CloudInstance } from "./cloud.ts";

/**
 * One listing of every customer's machines, shared by every request and the metering loop, so customers polling their
 * status don't each cost a DescribeInstances call on rendr's one AWS account (EC2 limits how often those can be made).
 * A listing a couple of seconds old is fine for status: the services already allow for a new machine not being listed
 * yet (LISTING_GRACE_MS). Callers that act on a machine ask for a fresh one.
 */
export class InstanceSnapshot {
  #source: () => Promise<CloudInstance[]>;
  #clock: Clock;
  #listed: { at: number; instances: CloudInstance[] } | undefined;
  #pending: Promise<CloudInstance[]> | undefined;

  constructor(source: () => Promise<CloudInstance[]>, clock: Clock) {
    this.#source = source;
    this.#clock = clock;
  }

  /** A listing at most `maxAgeMs` old. Requests at once share one call. */
  async get(maxAgeMs: number): Promise<CloudInstance[]> {
    const listed = this.#listed;
    if (listed && this.#clock.now() - listed.at <= maxAgeMs) return listed.instances;
    this.#pending ??= this.#source()
      .then((instances) => {
        this.#listed = { at: this.#clock.now(), instances };
        return instances;
      })
      .finally(() => (this.#pending = undefined));
    return this.#pending;
  }

  /** A listing made elsewhere (the metering loop's), for requests to share. */
  fill(instances: CloudInstance[]): void {
    this.#listed = { at: this.#clock.now(), instances };
  }

  /** After starting or deleting a machine: the next listing asks EC2 again. */
  invalidate(): void {
    this.#listed = undefined;
  }
}
