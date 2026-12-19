import { randomUUID } from "node:crypto";
import { GPU_CREDITS, PLANS } from "@rendr/core/account";

import {
  ApiKeys,
  DeviceLogins,
  describeMe,
  pollDeviceLogin,
  revokeOwnKey,
  startDeviceLogin,
  API_PATHS,
  checkClientVersion,
  describeVersions,
  LATEST_HEADER,
  MAX_VCPUS_PER_CUSTOMER,
  VERSION_HEADER,
  type Account,
  type AccountServices,
  type AccountStore,
  type ApiKey,
  type BalanceEntry,
  type BalanceStore,
  type Clock,
  type DeviceLogin,
  type DeviceLoginStatus,
  type HeardFrom,
  type MachineEndReason,
  type MachineRecord,
  type MachineStore,
  type TopUp,
  type UploadRecord,
} from "@rendr/core";

/**
 * The store Supabase is in production, in memory, with the same one-step conditional updates: each method checks and
 * changes with no await in between, as each of Supabase's functions is one transaction.
 */
export class MemoryAccountStore implements AccountStore, BalanceStore, MachineStore {
  logins = new Map<string, DeviceLogin>();
  keys = new Map<string, ApiKey>();
  accounts = new Map<string, Account>();
  topUpRows = new Map<string, TopUp>();
  entries: BalanceEntry[] = [];
  machines = new Map<string, MachineRecord>();
  uploads = new Map<string, UploadRecord>();
  stored = new Map<string, number>();
  downloads = new Map<string, { day: string; bytes: number }>();
  /** Every audio charge by ref, kept once settled, as Postgres's ledgers do. `plan` when a plan's credits paid. */
  audioCharges = new Map<string, {
    userId: string; digest: string; at: number; outcome: "pending" | "paid" | "refunded"; priceMicros: number;
    plan?: { credits: number; until: number };
  }>();

  /** Counts and adds with no await in between, so it's one step, as Supabase's add_device_login is. */
  async addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken"> {
    const all = [...this.logins.values()];
    if (login.requestedFrom !== undefined && all.filter((one) => one.requestedFrom === login.requestedFrom && one.createdAt >= limit.since).length >= limit.count) {
      return "busy";
    }
    if (all.some((one) => one.userCode === login.userCode || one.codeHash === login.codeHash)) return "code-taken";
    this.logins.set(login.codeHash, { ...login });
    return "added";
  }

  async deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined> {
    const login = [...this.logins.values()].find((one) => one.userCode === userCode);
    return login && { ...login };
  }

  async deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined> {
    const login = this.logins.get(codeHash);
    return login && { ...login };
  }

  async updateDeviceLogin(codeHash: string, from: DeviceLoginStatus, change: Partial<DeviceLogin>): Promise<boolean> {
    const login = this.logins.get(codeHash);
    if (!login || login.status !== from) return false;
    Object.assign(login, change);
    return true;
  }

  async removeDeviceLogins(expiredBefore: number): Promise<void> {
    for (const [hash, login] of this.logins) if (login.expiresAt < expiredBefore) this.logins.delete(hash);
  }

  async addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey> {
    const existing = [...this.keys.values()].find((one) => one.keyHash === key.keyHash);
    if (existing) return { ...existing };
    const saved = { ...key, id: randomUUID() };
    this.keys.set(saved.id, saved);
    return { ...saved };
  }

  async apiKeyByHash(keyHash: string): Promise<ApiKey | undefined> {
    const key = [...this.keys.values()].find((one) => one.keyHash === keyHash);
    return key && { ...key };
  }

  async apiKeys(userId: string): Promise<ApiKey[]> {
    return [...this.keys.values()]
      .filter((key) => key.userId === userId && key.revokedAt === undefined)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((key) => ({ ...key }));
  }

  async revokeApiKey(id: string, userId: string, at: number): Promise<boolean> {
    const key = this.keys.get(id);
    if (!key || key.userId !== userId || key.revokedAt !== undefined) return false;
    key.revokedAt = at;
    return true;
  }

  async touchApiKey(id: string, at: number): Promise<void> {
    const key = this.keys.get(id);
    if (key) key.lastUsedAt = at;
  }

  async saveAccount(userId: string, email: string): Promise<void> {
    const account = this.accounts.get(userId);
    if (account) account.email = email;
    else this.accounts.set(userId, { userId, email, balanceMicros: 0 });
  }

  async saveHeardFrom(userId: string, email: string, heardFrom: HeardFrom): Promise<void> {
    await this.saveAccount(userId, email);
    this.accounts.get(userId)!.heardFrom = heardFrom;
  }

  async account(userId: string): Promise<Account | undefined> {
    const account = this.accounts.get(userId);
    return account && { ...account };
  }

  async chargeAudio(userId: string, credits: number, priceMicros: number, ref: string, digest: string): Promise<"charged" | "balance" | "duplicate"> {
    const account = this.accounts.get(userId);
    if (!account) return "balance";
    if (this.audioCharges.has(ref)) return "duplicate";
    const sub = account.subscription;
    if (sub ? sub.credits < credits : account.balanceMicros < priceMicros) return "balance";
    if (sub) sub.credits -= credits;
    else this.#add({ userId, amountMicros: -priceMicros, kind: "audio", ref: `audio:${ref}`, createdAt: this.now() });
    this.audioCharges.set(ref, { userId, digest, at: this.now(), outcome: "pending", priceMicros, ...(sub && { plan: { credits, until: sub.until } }) });
    return "charged";
  }

  async completeAudio(userId: string, ref: string): Promise<boolean> {
    const charge = this.audioCharges.get(ref);
    if (charge?.userId !== userId) return false;
    if (charge.outcome === "pending") charge.outcome = "paid";
    return charge.outcome === "paid";
  }

  async pendingAudio(before: number): Promise<{ userId: string; ref: string; digest: string }[]> {
    return [...this.audioCharges].filter(([, one]) => one.outcome === "pending" && one.at < before).map(([ref, { userId, digest }]) => ({ userId, ref, digest }));
  }

  async refundAudio(userId: string, ref: string): Promise<void> {
    const charge = this.audioCharges.get(ref);
    if (charge?.userId !== userId || charge.outcome !== "pending") return;
    charge.outcome = "refunded";
    if (!charge.plan) return this.#add({ userId, amountMicros: charge.priceMicros, kind: "audio-refund", ref: `audio-refund:${ref}`, createdAt: this.now() });
    // Credits go back only to the billing period they came from.
    const sub = this.accounts.get(userId)?.subscription;
    if (sub?.until === charge.plan.until) sub.credits += charge.plan.credits;
  }

  async addTopUp(topUp: Pick<TopUp, "id" | "userId" | "amountMicros" | "createdAt">): Promise<void> {
    this.topUpRows.set(topUp.id, { ...topUp, status: "pending", takenBackMicros: 0 });
  }

  async setTopUpSession(id: string, checkoutSessionId: string): Promise<void> {
    const topUp = this.topUpRows.get(id);
    if (topUp) topUp.checkoutSessionId = checkoutSessionId;
  }

  async topUp(id: string): Promise<TopUp | undefined> {
    const topUp = this.topUpRows.get(id);
    return topUp && { ...topUp };
  }

  async topUpByPayment(paymentId: string): Promise<TopUp | undefined> {
    const topUp = [...this.topUpRows.values()].find((one) => one.paymentId === paymentId);
    return topUp && { ...topUp };
  }

  async topUpBySession(checkoutSessionId: string): Promise<TopUp | undefined> {
    const topUp = [...this.topUpRows.values()].find((one) => one.checkoutSessionId === checkoutSessionId);
    return topUp && { ...topUp };
  }

  async topUps(userId: string, limit: number): Promise<TopUp[]> {
    return [...this.topUpRows.values()]
      .filter((one) => one.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((one) => ({ ...one }));
  }

  async balanceEntries(userId: string, limit: number): Promise<BalanceEntry[]> {
    return this.entries
      .filter((one) => one.userId === userId)
      .reverse()
      .slice(0, limit)
      .map((one) => ({ ...one }));
  }

  async markTopUpMismatch(id: string, paymentId: string): Promise<void> {
    const topUp = this.topUpRows.get(id);
    if (topUp?.status === "pending") Object.assign(topUp, { status: "mismatch", paymentId });
  }

  async creditTopUp(id: string, paymentId: string, paidTotalCents: number, at: number): Promise<"credited" | "already" | "missing"> {
    const topUp = this.topUpRows.get(id);
    if (!topUp) return "missing";
    if (topUp.status !== "pending") return "already";
    this.#add({ userId: topUp.userId, amountMicros: topUp.amountMicros, kind: "top-up", ref: `payment:${paymentId}`, topUpId: id, createdAt: at });
    Object.assign(topUp, { status: "paid", paymentId, paidTotalCents, paidAt: at });
    return "credited";
  }

  async takeBack(topUpId: string, amountMicros: number, kind: "refund" | "dispute", ref: string, at: number): Promise<"added" | "duplicate" | "missing" | "unpaid"> {
    const topUp = this.topUpRows.get(topUpId);
    if (!topUp) return "missing";
    if (topUp.status !== "paid") return "unpaid";
    if (this.entries.some((one) => one.ref === ref)) return "duplicate";
    const amount = Math.max(0, Math.min(amountMicros, topUp.amountMicros - topUp.takenBackMicros));
    this.#add({ userId: topUp.userId, amountMicros: -amount, kind, ref, topUpId, createdAt: at });
    topUp.takenBackMicros += amount;
    return "added";
  }

  async restoreTakeBack(topUpId: string, takeRef: string, ref: string, at: number): Promise<"added" | "duplicate" | "missing"> {
    const topUp = this.topUpRows.get(topUpId);
    if (!topUp) return "missing";
    const take = this.entries.find((one) => one.ref === takeRef);
    if (!take) {
      // Like Postgres: the take is settled at $0, so one delivered later is a duplicate.
      if (!this.entries.some((one) => one.ref === takeRef)) this.#add({ userId: topUp.userId, amountMicros: 0, kind: "dispute", ref: takeRef, topUpId, createdAt: at });
      return "missing";
    }
    if (this.entries.some((one) => one.ref === ref)) return "duplicate";
    this.#add({ userId: topUp.userId, amountMicros: -take.amountMicros, kind: "dispute-restore", ref, topUpId, createdAt: at });
    topUp.takenBackMicros += take.amountMicros;
    return "added";
  }

  async addBalanceEntry(userId: string, amountMicros: number, kind: "adjustment", ref: string, at: number): Promise<"added" | "duplicate"> {
    if (this.entries.some((one) => one.ref === ref)) return "duplicate";
    this.#add({ userId, amountMicros, kind, ref, createdAt: at });
    return "added";
  }

  async reserveMachine(
    machine: Pick<MachineRecord, "launchId" | "userId" | "kind" | "jobId" | "machineType" | "vcpus" | "microsPerHour" | "reservedAt">,
    limits: { minBalanceMicros: number; maxVcpus: number },
  ): Promise<"reserved" | "balance" | "cap" | "plan" | "already"> {
    if (this.machines.has(machine.launchId)) return "already";
    const account = this.accounts.get(machine.userId);
    const sub = account?.subscription;
    if (!account || (sub ? sub.credits < 1 : account.balanceMicros < limits.minBalanceMicros)) return "balance";
    const live = [...this.machines.values()].filter((one) => one.userId === machine.userId && one.endedAt === undefined);
    const plan = sub && PLANS[sub.plan];
    const type = plan?.machines.find((name) => name === machine.machineType);
    if (plan && (!type || live.length >= plan.gpus)) return "plan";
    const cap = sub ? limits.maxVcpus : Math.min(limits.maxVcpus, MAX_VCPUS_PER_CUSTOMER);
    if (live.reduce((sum, one) => sum + one.vcpus, 0) + machine.vcpus > cap) return "cap";
    this.machines.set(machine.launchId, { ...machine, ...(type && { creditsPerHour: GPU_CREDITS[type] }) });
    return "reserved";
  }

  async machine(launchId: string): Promise<MachineRecord | undefined> {
    const machine = this.machines.get(launchId);
    return machine && { ...machine };
  }

  async machineByInstance(instanceId: string): Promise<MachineRecord | undefined> {
    const machine = [...this.machines.values()].find((one) => one.instanceId === instanceId);
    return machine && { ...machine };
  }

  async openMachines(): Promise<MachineRecord[]> {
    return [...this.machines.values()]
      .filter((one) => one.endedAt === undefined)
      .sort((a, b) => a.reservedAt - b.reservedAt)
      .map((one) => ({ ...one }));
  }

  async machineLaunched(launchId: string, instanceId: string, at: number): Promise<void> {
    const machine = this.machines.get(launchId);
    if (!machine) return;
    Object.assign(machine, { instanceId, launchedAt: machine.launchedAt ?? at, meteredUntil: machine.meteredUntil ?? at, lastSeenAt: at });
  }

  async adoptMachine(machine: MachineRecord): Promise<"added" | "open" | "ended" | "no-account" | "unfunded"> {
    const known = [...this.machines.values()].filter((one) => one.launchId === machine.launchId || one.instanceId === machine.instanceId);
    if (known.some((one) => one.endedAt === undefined)) return "open";
    if (known.length) return "ended";
    if (!this.accounts.has(machine.userId)) return "no-account";
    if (this.accounts.get(machine.userId)?.subscription) return "unfunded";
    this.machines.set(machine.launchId, { ...machine });
    return "added";
  }

  async seenMachines(launchIds: string[], at: number): Promise<void> {
    for (const id of launchIds) {
      const machine = this.machines.get(id);
      if (machine) machine.lastSeenAt = at;
    }
  }

  async endMachine(launchId: string, reason: MachineEndReason, at: number): Promise<void> {
    const machine = this.machines.get(launchId);
    if (machine && machine.endedAt === undefined) Object.assign(machine, { endedAt: at, endedReason: reason });
  }

  /** `now` stands in for Postgres's now(): charging never runs past it, and audio charges are dated with it. */
  now: () => number = () => Number.MAX_SAFE_INTEGER;

  async chargeMachine(launchId: string, until: number): Promise<number | undefined> {
    const machine = this.machines.get(launchId);
    if (!machine || machine.meteredUntil === undefined) return undefined;
    const to = Math.min(until, this.now());
    const account = this.accounts.get(machine.userId)!;
    if (machine.creditsPerHour !== undefined) {
      const sub = account.subscription;
      if (!sub) return 0;
      if (to > machine.meteredUntil) {
        sub.credits = Math.max(0, sub.credits - (to - machine.meteredUntil) * machine.creditsPerHour / 3_600_000);
        machine.meteredUntil = to;
      }
      return Math.round(sub.credits * 1e6);
    }
    if (to <= machine.meteredUntil) return account.balanceMicros;
    const amount = Math.round(((to - machine.meteredUntil) * machine.microsPerHour) / 3_600_000);
    if (amount > 0) this.#add({ userId: machine.userId, amountMicros: -amount, kind: "usage", ref: `usage:${launchId}:${to}`, createdAt: to });
    machine.meteredUntil = to;
    return account.balanceMicros;
  }

  async storedBytes(userId: string): Promise<number> {
    return this.stored.get(userId) ?? 0;
  }

  async addStoredBytes(userId: string, bytes: number): Promise<void> {
    this.stored.set(userId, Math.max(0, (this.stored.get(userId) ?? 0) + bytes));
  }

  async setStoredBytes(userId: string, bytes: number): Promise<void> {
    this.stored.set(userId, bytes);
  }

  async reserveStorage(userId: string, bytes: number, quotaBytes: number): Promise<boolean> {
    if (!this.accounts.has(userId)) return false;
    const stored = this.stored.get(userId) ?? 0;
    if (stored + bytes > quotaBytes) return false;
    this.stored.set(userId, stored + bytes);
    return true;
  }

  async addUpload(upload: UploadRecord): Promise<void> {
    if (this.uploads.has(upload.uploadId)) throw new Error(`Upload ${upload.uploadId} is recorded already`);
    this.uploads.set(upload.uploadId, { ...upload });
  }

  async upload(uploadId: string): Promise<UploadRecord | undefined> {
    const upload = this.uploads.get(uploadId);
    return upload && { ...upload };
  }

  async removeUpload(uploadId: string): Promise<void> {
    this.uploads.delete(uploadId);
  }

  async uploadsSince(userId: string, since: number): Promise<UploadRecord[]> {
    return [...this.uploads.values()].filter((one) => one.userId === userId && one.startedAt >= since).map((one) => ({ ...one }));
  }

  async countDownload(userId: string, bytes: number, limit: number, day: string): Promise<boolean> {
    const today = this.downloads.get(userId);
    const used = today?.day === day ? today.bytes : 0;
    if (used + bytes > limit) return false;
    this.downloads.set(userId, { day, bytes: used + bytes });
    return true;
  }

  /** Adds an entry and changes the balance together. Like Postgres, a missing account fails the whole step. */
  #add(entry: BalanceEntry): void {
    const account = this.accounts.get(entry.userId);
    if (!account) throw new Error(`No account ${entry.userId}`);
    account.balanceMicros += entry.amountMicros;
    this.entries.push(entry);
  }
}

export function accountServices(clock: Clock, store = new MemoryAccountStore()): AccountServices & { store: MemoryAccountStore } {
  const keys = new ApiKeys({ store, clock });
  return { store, keys, logins: new DeviceLogins({ store, keys, clock }) };
}

export const SITE = "https://rendr.test";

/**
 * rendr's server as `fetch` sees it: the website's routes (apps/site/app/api) are these same functions behind
 * Next.js, and apps/site/lib/api.ts's version checks, so this is the contract the command relies on, without HTTP.
 */
export function serverFetch(
  services: AccountServices,
  onRequest: (path: string) => void = () => {},
  versions: { latest?: string; oldest?: string } = {},
  /** The internet address the server sees requests come from. */
  address?: string,
): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    onRequest(url.pathname);
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    const headers = new Headers(init?.headers);
    const authorization = headers.get("authorization");
    const answer = (route: { status: number; body: unknown }) =>
      Response.json(route.body, { status: route.status, headers: versions.latest ? { [LATEST_HEADER]: versions.latest } : {} });
    if (url.pathname === API_PATHS.version) return answer(describeVersions(versions.latest ?? null));
    const refusal = checkClientVersion(headers.get(VERSION_HEADER), versions.oldest);
    if (refusal) return answer(refusal);
    const route =
      url.pathname === API_PATHS.device && init?.method === "POST"
        ? await startDeviceLogin(services, body, url.origin, address)
        : url.pathname === API_PATHS.deviceToken && init?.method === "POST"
          ? await pollDeviceLogin(services, body)
          : url.pathname === API_PATHS.me && init?.method === "GET"
            ? await describeMe(services, authorization, url.origin)
            : url.pathname === API_PATHS.logout && init?.method === "POST"
              ? await revokeOwnKey(services, authorization)
              : { status: 404, body: { error: "no such route" } };
    return answer(route);
  };
}
