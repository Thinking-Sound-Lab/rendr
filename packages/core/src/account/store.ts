import type { HeardFrom } from "./onboarding.ts";
import type { Subscription } from "./subscriptions.ts";

/**
 * What rendr's server keeps about the people who use it: their accounts, the sign-ins the rendr command
 * starts, the keys it gets from them, and their money (top-ups and the ledger). Supabase keeps them in
 * production (supabase-store.ts); tests use a store in memory.
 */

export type DeviceLoginStatus = "pending" | "approved" | "denied" | "used";

/** A sign-in started by `rendr login`, waiting for its person to approve it on the website. */
export interface DeviceLogin {
  /** SHA-256 of the device code. Only the waiting command has the code itself. */
  codeHash: string;
  /** What the person sees in the command and on the website, like "BCDF-GHJK". */
  userCode: string;
  /** What asked to sign in, like "rendr on studio-mac". The command says so, and nothing checks it. */
  client: string;
  /**
   * The network the sign-in was started from, when the server knows it: the IPv4 address, or an IPv6 address's
   * /64, like "2001:db8:1:2::/64", which is one home or office (see `networkOf`).
   */
  requestedFrom?: string;
  /**
   * SHA-256 of the key the command made for itself. Once the sign-in is approved, the command's poll adds the key
   * to the person's account; the key itself never leaves the command.
   */
  keyHash: string;
  status: DeviceLoginStatus;
  /** Who approved it. */
  userId?: string;
  createdAt: number;
  /** After this it can't be approved, or, once approved, collected. */
  expiresAt: number;
  lastPolledAt?: number;
}

/** A key the rendr command sends with each request. Only its SHA-256 is kept. */
export interface ApiKey {
  id: string;
  userId: string;
  keyHash: string;
  /** What it was made for: the client of the sign-in that made it. */
  name: string;
  createdAt: number;
  lastUsedAt?: number;
  revokedAt?: number;
}

export interface Account {
  userId: string;
  email: string;
  /** In millionths of a US dollar (see money.ts). */
  balanceMicros: number;
  subscription?: Subscription;
  /** Where the person said they heard of rendr; undefined until they answer. */
  heardFrom?: HeardFrom;
  /**
   * Bought rendr's skills once (skills.ts): kept whatever plan the account has later. False again once the payment is
   * refunded in full, or while a dispute of it is open.
   */
  ownsSkills?: boolean;
}

export interface AccountStore {
  /**
   * Adds a sign-in, unless `limit.count` sign-ins were started from its `requestedFrom` since `limit.since`.
   * Counting and adding are one step in the store, so requests at once can't all count fewer than the limit.
   * "code-taken" when its user code or code hash is taken already.
   */
  addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken">;
  deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined>;
  deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined>;
  /**
   * Changes the sign-in only if its status is still `from`, as one step in the store, so two requests can't
   * both approve it or both collect its key. True when it changed.
   */
  updateDeviceLogin(
    codeHash: string,
    from: DeviceLoginStatus,
    change: Partial<Pick<DeviceLogin, "status" | "userId" | "expiresAt" | "lastPolledAt">>,
  ): Promise<boolean>;
  /** Deletes the sign-ins that expired before `time`. */
  removeDeviceLogins(expiredBefore: number): Promise<void>;
  /** Adds a key, or, when there's one with its hash already, returns that one unchanged. */
  addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey>;
  apiKeyByHash(keyHash: string): Promise<ApiKey | undefined>;
  /** The user's keys that aren't revoked, newest first. */
  apiKeys(userId: string): Promise<ApiKey[]>;
  /** Revokes one of the user's keys. False when it isn't theirs or is already revoked. */
  revokeApiKey(id: string, userId: string, at: number): Promise<boolean>;
  touchApiKey(id: string, at: number): Promise<void>;

  /** Creates the user's account with nothing in it, or updates its email. Never changes the balance. */
  saveAccount(userId: string, email: string): Promise<void>;
  /** Records where the person heard of rendr, creating their account if it's new. Never changes the balance. */
  saveHeardFrom(userId: string, email: string, heardFrom: HeardFrom): Promise<void>;
  account(userId: string): Promise<Account | undefined>;
  /**
   * Takes a clip's price before it's generated: `credits` from a plan, or `priceMicros` from the prepaid balance of an
   * account without one. The charge stays pending until `completeAudio` or `refundAudio` settles it.
   */
  chargeAudio(userId: string, credits: number, priceMicros: number, ref: string, digest: string): Promise<"charged" | "balance" | "duplicate">;
  /** Atomically confirm a saved clip. False if recovery already refunded it. */
  completeAudio(userId: string, ref: string): Promise<boolean>;
  pendingAudio(before: number): Promise<{ userId: string; ref: string; digest: string }[]>;
  refundAudio(userId: string, ref: string): Promise<void>;
}

export type TopUpStatus = "pending" | "paid" | "mismatch";

/** Money a person adds to their balance through a payment (Dodo's checkout, see top-ups.ts). */
export interface TopUp {
  id: string;
  userId: string;
  /** What it adds to the balance: the amount chosen, before tax. */
  amountMicros: number;
  /** "mismatch": a payment came for it that didn't match it, so nothing was added and someone must look. */
  status: TopUpStatus;
  checkoutSessionId?: string;
  paymentId?: string;
  /** What the person paid, tax included, in cents. */
  paidTotalCents?: number;
  /** What refunds and disputes have taken back so far; never more than `amountMicros`. */
  takenBackMicros: number;
  createdAt: number;
  paidAt?: number;
}

export type BalanceKind = "top-up" | "refund" | "dispute" | "dispute-restore" | "usage" | "adjustment" | "audio" | "audio-refund";

/** One change to a balance. The ledger only grows: each entry's `ref` is unique, so one event can't count twice. */
export interface BalanceEntry {
  userId: string;
  /** Added (positive) or taken (negative), in micros. */
  amountMicros: number;
  kind: BalanceKind;
  /** What made it, like "payment:pay_123" or "usage:<launch>:<until>". */
  ref: string;
  topUpId?: string;
  createdAt: number;
}

/**
 * Top-ups and the ledger. Every change to a balance is one step in the store, entry and balance together, and each
 * names the event that made it (`ref`), so an event delivered twice changes nothing the second time.
 */
export interface BalanceStore {
  addTopUp(topUp: Pick<TopUp, "id" | "userId" | "amountMicros" | "createdAt">): Promise<void>;
  setTopUpSession(id: string, checkoutSessionId: string): Promise<void>;
  topUp(id: string): Promise<TopUp | undefined>;
  topUpByPayment(paymentId: string): Promise<TopUp | undefined>;
  /** The top-up whose checkout this was. */
  topUpBySession(checkoutSessionId: string): Promise<TopUp | undefined>;
  /** The user's top-ups, newest first. */
  topUps(userId: string, limit: number): Promise<TopUp[]>;
  /** The user's ledger, newest first. */
  balanceEntries(userId: string, limit: number): Promise<BalanceEntry[]>;
  /** Marks a pending top-up as paid by a payment that didn't match it. Adds nothing. */
  markTopUpMismatch(id: string, paymentId: string): Promise<void>;
  /** Marks a pending top-up paid and adds it to the balance. "already" when it isn't pending. */
  creditTopUp(id: string, paymentId: string, paidTotalCents: number, at: number): Promise<"credited" | "already" | "missing">;
  /**
   * Takes up to `amountMicros` of a paid top-up back off the balance, never more than is left of it. "unpaid" when the
   * top-up never added anything (pending, or a payment that didn't match it): there's nothing to take back.
   */
  takeBack(topUpId: string, amountMicros: number, kind: "refund" | "dispute", ref: string, at: number): Promise<"added" | "duplicate" | "missing" | "unpaid">;
  /**
   * Gives back what the entry `takeRef` took (a dispute won or withdrawn). "missing" when nothing was taken; it then
   * records `takeRef` as settled at $0, so a take delivered after the restore changes nothing.
   */
  restoreTakeBack(topUpId: string, takeRef: string, ref: string, at: number): Promise<"added" | "duplicate" | "missing">;
  /** Adds an entry not tied to a top-up, like credit granted by hand. */
  addBalanceEntry(userId: string, amountMicros: number, kind: "adjustment", ref: string, at: number): Promise<"added" | "duplicate">;
}

export type MachineKind = "job" | "gpu";
export type MachineEndReason = "gone" | "balance" | "max-hours" | "cancelled" | "launch-failed";

/**
 * A machine rendr's GPU server started (or found running) for a customer: what it costs, and how far it's been
 * charged. A row is reserved before the machine is asked for, so the balance and vCPU checks and the machine are one
 * decision, and a retried start (the same launch id) finds the same row.
 */
export interface MachineRecord {
  /** Chosen by the client for the start, and EC2's idempotency token. */
  launchId: string;
  instanceId?: string;
  userId: string;
  kind: MachineKind;
  jobId?: string;
  machineType: string;
  vcpus: number;
  /** What a customer pays per hour for it, in micros: the catalog's price when it started. */
  microsPerHour: number;
  /** Fixed at reservation. A missing rate means this machine uses prepaid dollars. */
  creditsPerHour?: number;
  reservedAt: number;
  launchedAt?: number;
  /** Charged up to here. */
  meteredUntil?: number;
  /** When the server last saw it in the cloud, alive or gone. */
  lastSeenAt?: number;
  endedAt?: number;
  endedReason?: MachineEndReason;
}

/** An upload in parts the GPU server started for a customer: its parts are signed only for this size. */
export interface UploadRecord {
  uploadId: string;
  userId: string;
  /** The object's key in the bucket, the customer's folder included. */
  key: string;
  size: number;
  startedAt: number;
}

/** The GPU server's records of machines, and of what each customer stores and downloads. */
export interface MachineStore {
  /**
   * Reserves a machine for the customer if their balance is at least `minBalanceMicros` and their machines that
   * haven't ended, with this one, have at most `maxVcpus`: checked and reserved in one step. "already" when this
   * launch id was reserved before (by anyone: the caller checks whose it is).
   */
  reserveMachine(
    machine: Pick<MachineRecord, "launchId" | "userId" | "kind" | "jobId" | "machineType" | "vcpus" | "microsPerHour" | "reservedAt">,
    limits: { minBalanceMicros: number; maxVcpus: number },
  ): Promise<"reserved" | "balance" | "cap" | "plan" | "already">;
  machine(launchId: string): Promise<MachineRecord | undefined>;
  /** The machine that got this EC2 instance, if rendr recorded it. */
  machineByInstance(instanceId: string): Promise<MachineRecord | undefined>;
  /** Machines that haven't ended, oldest first. */
  openMachines(): Promise<MachineRecord[]>;
  /** Records the instance a reservation got. Charging starts at `at` (the first time only). */
  machineLaunched(launchId: string, instanceId: string, at: number): Promise<void>;
  /**
   * Records a machine running that rendr has no row for (a lost insert): charged from `launchedAt`. If there's a row
   * for its launch id or instance already: "open" while it hasn't ended (another server task adopted it just now),
   * "ended" once it has. "no-account": its customer is gone, so nobody pays for it.
   * "unfunded": a subscriber machine has no authorized rate.
   */
  adoptMachine(machine: MachineRecord): Promise<"added" | "open" | "ended" | "no-account" | "unfunded">;
  seenMachines(launchIds: string[], at: number): Promise<void>;
  /** Ends a machine's row, unless it has ended already. */
  endMachine(launchId: string, reason: MachineEndReason, at: number): Promise<void>;
  /**
   * Charges the machine from where it was charged to up to `until` (never past now, never twice for the same time),
   * and returns its customer's balance after. Undefined when there's no such launched machine.
   */
  chargeMachine(launchId: string, until: number): Promise<number | undefined>;
  storedBytes(userId: string): Promise<number>;
  addStoredBytes(userId: string, bytes: number): Promise<void>;
  setStoredBytes(userId: string, bytes: number): Promise<void>;
  /** Counts `bytes` more as stored if that keeps the customer within `quotaBytes`, in one step. False, counting nothing, if not. */
  reserveStorage(userId: string, bytes: number, quotaBytes: number): Promise<boolean>;
  /**
   * Records an upload that has started, counted as stored at its whole size until it finishes: one in parts, or the
   * address of a whole-file upload (its id starts with "put:"), which counts until it's used or runs out.
   */
  addUpload(upload: UploadRecord): Promise<void>;
  upload(uploadId: string): Promise<UploadRecord | undefined>;
  removeUpload(uploadId: string): Promise<void>;
  /** The customer's recorded uploads started since `since`. */
  uploadsSince(userId: string, since: number): Promise<UploadRecord[]>;
  /** Counts a download of `bytes` against the customer's `limit` for `day` (YYYY-MM-DD, UTC). False, counting nothing, if it's over. */
  countDownload(userId: string, bytes: number, limit: number, day: string): Promise<boolean>;
}
