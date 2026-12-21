import type { McpGrant, McpExchange } from "./mcp-oauth.ts";
import { isHeardFrom, type HeardFrom } from "./onboarding.ts";
import type { SkillsPayment } from "./skills.ts";
import type { Currency, PaidPeriod, Plan } from "./subscriptions.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  Account,
  AccountStore,
  ApiKey,
  BalanceEntry,
  BalanceKind,
  BalanceStore,
  DeviceLogin,
  DeviceLoginStatus,
  MachineEndReason,
  MachineKind,
  MachineRecord,
  MachineStore,
  TopUp,
  TopUpStatus,
  UploadRecord,
} from "./store.ts";

interface DeviceLoginRow {
  code_hash: string;
  user_code: string;
  client: string;
  requested_from: string | null;
  key_hash: string;
  status: DeviceLoginStatus;
  user_id: string | null;
  created_at: string;
  expires_at: string;
  last_polled_at: string | null;
}

interface ApiKeyRow {
  id: string;
  user_id: string;
  key_hash: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface AccountRow {
  user_id: string;
  email: string;
  balance_micros: number;
  heard_from?: string | null;
  subscriptions?: {
    subscription_id: string;
    customer_id: string;
    plan: Plan;
    currency: Currency;
    status: string;
    cancelling: boolean;
    remaining: number;
    ends_at: string;
  } | null;
  skills_purchases?: { amount_cents: number; refunded_cents: number; dispute_id: string | null }[] | null;
}

interface TopUpRow {
  id: string;
  user_id: string;
  amount_micros: number | string;
  status: TopUpStatus;
  checkout_session_id: string | null;
  payment_id: string | null;
  paid_total_cents: number | null;
  taken_back_micros: number | string;
  created_at: string;
  paid_at: string | null;
}

interface BalanceEntryRow {
  user_id: string;
  amount_micros: number | string;
  kind: BalanceKind;
  ref: string;
  top_up_id: string | null;
  created_at: string;
}

const iso = (time: number) => new Date(time).toISOString();
const time = (text: string) => Date.parse(text);
const maybeTime = (text: string | null) => (text === null ? undefined : Date.parse(text));

function check<T>(result: { data: T; error: { message: string } | null }, doing: string): T {
  if (result.error) throw new Error(`Couldn't ${doing} in Supabase: ${result.error.message}`);
  return result.data;
}

/** The rows a query returned: none rather than null. */
function rows<T>(result: { data: T[] | null; error: { message: string } | null }, doing: string): T[] {
  return check(result, doing) ?? [];
}

function deviceLogin(row: DeviceLoginRow): DeviceLogin {
  return {
    codeHash: row.code_hash,
    userCode: row.user_code,
    client: row.client,
    requestedFrom: row.requested_from ?? undefined,
    keyHash: row.key_hash,
    status: row.status,
    userId: row.user_id ?? undefined,
    createdAt: time(row.created_at),
    expiresAt: time(row.expires_at),
    lastPolledAt: maybeTime(row.last_polled_at),
  };
}

function topUp(row: TopUpRow): TopUp {
  return {
    id: row.id,
    userId: row.user_id,
    // Postgres bigints may arrive as strings.
    amountMicros: Number(row.amount_micros),
    status: row.status,
    checkoutSessionId: row.checkout_session_id ?? undefined,
    paymentId: row.payment_id ?? undefined,
    paidTotalCents: row.paid_total_cents ?? undefined,
    takenBackMicros: Number(row.taken_back_micros),
    createdAt: time(row.created_at),
    paidAt: maybeTime(row.paid_at),
  };
}

function balanceEntry(row: BalanceEntryRow): BalanceEntry {
  return {
    userId: row.user_id,
    amountMicros: Number(row.amount_micros),
    kind: row.kind,
    ref: row.ref,
    topUpId: row.top_up_id ?? undefined,
    createdAt: time(row.created_at),
  };
}

interface MachineRow {
  launch_id: string;
  instance_id: string | null;
  user_id: string;
  kind: MachineKind;
  job_id: string | null;
  machine_type: string;
  vcpus: number;
  micros_per_hour: number | string;
  credits_per_hour: number | null;
  reserved_at: string;
  launched_at: string | null;
  metered_until: string | null;
  last_seen_at: string | null;
  ended_at: string | null;
  ended_reason: MachineEndReason | null;
}

function machine(row: MachineRow): MachineRecord {
  return {
    launchId: row.launch_id,
    instanceId: row.instance_id ?? undefined,
    userId: row.user_id,
    kind: row.kind,
    jobId: row.job_id ?? undefined,
    machineType: row.machine_type,
    vcpus: row.vcpus,
    microsPerHour: Number(row.micros_per_hour),
    creditsPerHour: row.credits_per_hour ?? undefined,
    reservedAt: time(row.reserved_at),
    launchedAt: maybeTime(row.launched_at),
    meteredUntil: maybeTime(row.metered_until),
    lastSeenAt: maybeTime(row.last_seen_at),
    endedAt: maybeTime(row.ended_at),
    endedReason: row.ended_reason ?? undefined,
  };
}

function apiKey(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    userId: row.user_id,
    keyHash: row.key_hash,
    name: row.name,
    createdAt: time(row.created_at),
    lastUsedAt: maybeTime(row.last_used_at),
    revokedAt: maybeTime(row.revoked_at),
  };
}

/**
 * rendr's accounts and money in Supabase's Postgres: the tables in supabase/migrations, reached with the secret key.
 * The website and the GPU server each pass their own client (made with the secret key); this file only needs its type.
 */
export class SupabaseAccountStore implements AccountStore, BalanceStore, MachineStore {
  #db: SupabaseClient;

  constructor(db: SupabaseClient) {
    this.#db = db;
  }

  async addDeviceLogin(login: DeviceLogin, limit: { since: number; count: number }): Promise<"added" | "busy" | "code-taken"> {
    // Counted and added in one step, in Postgres (supabase/migrations/*_device_login_keys.sql).
    const outcome = check(
      await this.#db.rpc("add_device_login", {
        p_code_hash: login.codeHash,
        p_user_code: login.userCode,
        p_client: login.client,
        p_requested_from: login.requestedFrom ?? null,
        p_key_hash: login.keyHash,
        p_created_at: iso(login.createdAt),
        p_expires_at: iso(login.expiresAt),
        p_since: iso(limit.since),
        p_limit: limit.count,
      }),
      "save a sign-in",
    );
    if (outcome === "added" || outcome === "busy" || outcome === "code-taken") return outcome;
    throw new Error(`Supabase's add_device_login answered ${JSON.stringify(outcome)}`);
  }

  async deviceLoginByCode(userCode: string): Promise<DeviceLogin | undefined> {
    const row = check(await this.#db.from("device_logins").select().eq("user_code", userCode).maybeSingle<DeviceLoginRow>(), "read a sign-in");
    return row ? deviceLogin(row) : undefined;
  }

  async deviceLoginByHash(codeHash: string): Promise<DeviceLogin | undefined> {
    const row = check(await this.#db.from("device_logins").select().eq("code_hash", codeHash).maybeSingle<DeviceLoginRow>(), "read a sign-in");
    return row ? deviceLogin(row) : undefined;
  }

  async updateDeviceLogin(
    codeHash: string,
    from: DeviceLoginStatus,
    change: Partial<Pick<DeviceLogin, "status" | "userId" | "expiresAt" | "lastPolledAt">>,
  ): Promise<boolean> {
    const row: Partial<DeviceLoginRow> = {};
    if (change.status !== undefined) row.status = change.status;
    if (change.userId !== undefined) row.user_id = change.userId;
    if (change.expiresAt !== undefined) row.expires_at = iso(change.expiresAt);
    if (change.lastPolledAt !== undefined) row.last_polled_at = iso(change.lastPolledAt);
    // One UPDATE ... WHERE status = from: of two requests at once, only one changes it.
    const changed = rows(
      await this.#db.from("device_logins").update(row).eq("code_hash", codeHash).eq("status", from).select("code_hash"),
      "update a sign-in",
    );
    return changed.length > 0;
  }

  async removeDeviceLogins(expiredBefore: number): Promise<void> {
    check(await this.#db.from("device_logins").delete().lt("expires_at", iso(expiredBefore)), "clear old sign-ins");
  }

  async addApiKey(key: Omit<ApiKey, "id">): Promise<ApiKey> {
    // A key with this hash already (a second poll for one sign-in) is left as it is.
    check(
      await this.#db
        .from("api_keys")
        .upsert({ user_id: key.userId, key_hash: key.keyHash, name: key.name, created_at: iso(key.createdAt) }, { onConflict: "key_hash", ignoreDuplicates: true }),
      "save a key",
    );
    const saved = await this.apiKeyByHash(key.keyHash);
    if (!saved) throw new Error("Supabase saved a key but can't find it");
    return saved;
  }

  async apiKeyByHash(keyHash: string): Promise<ApiKey | undefined> {
    const row = check(await this.#db.from("api_keys").select().eq("key_hash", keyHash).maybeSingle<ApiKeyRow>(), "read a key");
    return row ? apiKey(row) : undefined;
  }

  async apiKeys(userId: string): Promise<ApiKey[]> {
    return rows(
      await this.#db.from("api_keys").select().eq("user_id", userId).is("revoked_at", null).order("created_at", { ascending: false }).returns<ApiKeyRow[]>(),
      "list keys",
    ).map(apiKey);
  }

  async revokeApiKey(id: string, userId: string, at: number): Promise<boolean> {
    const revoked = rows(
      await this.#db.from("api_keys").update({ revoked_at: iso(at) }).eq("id", id).eq("user_id", userId).is("revoked_at", null).select("id"),
      "revoke a key",
    );
    return revoked.length > 0;
  }

  async touchApiKey(id: string, at: number): Promise<void> {
    check(await this.#db.from("api_keys").update({ last_used_at: iso(at) }).eq("id", id), "record a key's use");
  }

  async saveAccount(userId: string, email: string): Promise<void> {
    // Only the email is sent, so on conflict only the email changes: never the balance.
    check(await this.#db.from("accounts").upsert({ user_id: userId, email }, { onConflict: "user_id" }), "save an account");
  }

  async saveHeardFrom(userId: string, email: string, heardFrom: HeardFrom): Promise<void> {
    // As saveAccount: only these columns change on conflict, never the balance.
    check(
      await this.#db.from("accounts").upsert({ user_id: userId, email, heard_from: heardFrom }, { onConflict: "user_id" }),
      "record where a person heard of rendr",
    );
  }

  async account(userId: string): Promise<Account | undefined> {
    const row = check(
      await this.#db.from("accounts").select("user_id, email, balance_micros, heard_from, subscriptions(subscription_id,customer_id,plan,currency,status,cancelling,remaining,ends_at), skills_purchases(amount_cents,refunded_cents,dispute_id)").eq("user_id", userId).maybeSingle<AccountRow>(),
      "read an account",
    );
    if (!row) return undefined;
    const sub = row.subscriptions;
    const until = sub ? time(sub.ends_at) : 0;
    return {
      userId: row.user_id, email: row.email, balanceMicros: Number(row.balance_micros),
      ...(isHeardFrom(row.heard_from) && { heardFrom: row.heard_from }),
      // As save_skills_checkout counts it: a purchase not refunded in full, with no dispute open.
      ...((row.skills_purchases ?? []).some((buy) => Number(buy.refunded_cents) < Number(buy.amount_cents) && !buy.dispute_id) && { ownsSkills: true }),
      ...(sub && !(until <= Date.now() && ["cancelled", "expired", "failed"].includes(sub.status)) && { subscription: {
        subscriptionId: sub.subscription_id, customerId: sub.customer_id,
        plan: sub.plan, currency: sub.currency, status: sub.status, cancelling: sub.cancelling, until,
        credits: until > Date.now() ? Number(sub.remaining) / 1e6 : 0,
      } }),
    };
  }

  async authorizeMcp(grant: McpGrant): Promise<void> {
    check(await this.#db.from("mcp_grants").insert(grant), "approve an MCP connection");
  }

  async exchangeMcp(params: McpExchange): Promise<boolean> {
    return check(await this.#db.rpc("mcp_exchange", { ...params }), "exchange an MCP grant") === true;
  }

  async mcpIdentity(hash: string, resource: string): Promise<string | null> {
    return check(await this.#db.rpc("mcp_identity", { p_hash: hash, p_resource: resource }), "verify an MCP connection");
  }

  /** The account behind a remote MCP access token, and the name its client registered with. */
  async mcpConnection(hash: string, resource: string): Promise<{ userId: string; clientName: string } | null> {
    const rows = check(await this.#db.rpc("mcp_connection", { p_hash: hash, p_resource: resource }), "verify an MCP connection") as
      { user_id: string; client_name: string }[] | null;
    const row = rows?.[0];
    return row ? { userId: row.user_id, clientName: row.client_name } : null;
  }

  async pruneMcpConnections(): Promise<void> {
    check(await this.#db.rpc("prune_mcp_connections"), "prune expired MCP connections");
  }

  async saveCheckout(userId: string, session: string, plan: Plan, url: string): Promise<string | null> {
    return check(await this.#db.rpc("save_subscription_checkout", {
      p_user: userId, p_session: session, p_plan: plan, p_url: url,
    }), "bind the subscription checkout");
  }

  async reserveUpgrade(subscriptionId: string, plan: Plan, until: number): Promise<boolean> {
    return check(await this.#db.rpc("reserve_subscription_upgrade", {
      p_subscription: subscriptionId, p_plan: plan, p_ends: iso(until),
    }), "reserve an upgrade");
  }

  /**
   * Binds a skills checkout to the account before its page is handed out (save_skills_checkout): the page to send the
   * person to, which may be one started in the last 15 minutes, or null when the account owns the skills already.
   */
  async saveSkillsCheckout(userId: string, session: string, url: string): Promise<string | null> {
    return check(await this.#db.rpc("save_skills_checkout", { p_user: userId, p_session: session, p_url: url }), "bind the skills checkout");
  }

  /** Records a paid skills checkout once (apply_skills_payment): "credited", "twice", "duplicate", "unknown" or "mismatch". */
  async applySkillsPayment(payment: SkillsPayment): Promise<string> {
    return check(await this.#db.rpc("apply_skills_payment", { p: payment }), "record a skills purchase");
  }

  /** A refund or dispute of a skills purchase, once per event (reverse_skills_payment). "unknown" when it isn't recorded. */
  async reverseSkillsPayment(paymentId: string, kind: string, eventId: string, cents?: number): Promise<string> {
    return check(await this.#db.rpc("reverse_skills_payment", {
      p_payment: paymentId, p_kind: kind, p_event: eventId, p_cents: cents ?? null,
    }), "reverse a skills purchase");
  }

  async applyPeriod(payment: PaidPeriod): Promise<string> {
    return check(await this.#db.rpc("apply_subscription_payment", { p: payment }), "apply a subscription payment");
  }

  /** The account a subscription belongs to, once its first payment is applied. */
  async subscriptionOwner(subscriptionId: string): Promise<string | undefined> {
    const row = check(
      await this.#db.from("subscriptions").select("user_id").eq("subscription_id", subscriptionId).maybeSingle<{ user_id: string }>(),
      "find a subscription's account",
    );
    return row?.user_id;
  }

  /**
   * Stores a subscription's status from Dodo. Answers its account only when the status or cancelling differs from what
   * was last reported (sync_subscription), so the several webhooks Dodo sends for one change, or a redelivery, report it
   * once, and a recovery a renewal payment applied first is still reported.
   */
  async syncSubscription(id: string, status: string, cancelling: boolean): Promise<string | undefined> {
    const owner = check(await this.#db.rpc("sync_subscription", { p_id: id, p_status: status, p_cancelling: cancelling }),
      "sync subscription status") as string | null;
    return owner ?? undefined;
  }

  async reverseSubscription(paymentId: string, kind: string, eventId: string, cents?: number): Promise<string> {
    return check(await this.#db.rpc("reverse_subscription_payment", {
      p_payment: paymentId, p_kind: kind, p_event: eventId, p_cents: cents ?? null,
    }), "reverse a subscription payment");
  }

  async chargeAudio(userId: string, credits: number, priceMicros: number, ref: string, digest: string): Promise<"charged" | "balance" | "duplicate"> {
    return this.#outcome(await this.#db.rpc("charge_audio", { p_user: userId, p_credits: credits, p_ref: ref, p_digest: digest, p_micros: priceMicros }),
      "charge_audio", ["charged", "balance", "duplicate"]);
  }

  async completeAudio(userId: string, ref: string): Promise<boolean> {
    return check(await this.#db.rpc("complete_audio", { p_user: userId, p_ref: ref }), "confirm saved audio") === true;
  }

  async pendingAudio(before: number) {
    return rows(await this.#db.from("pending_audio").select("user_id,ref,digest").lt("created_at", iso(before))
      .order("created_at").limit(100).returns<{ user_id: string; ref: string; digest: string }[]>(),
      "find interrupted audio").map(({ user_id, ref, digest }) => ({ userId: user_id, ref, digest }));
  }

  async refundAudio(userId: string, ref: string): Promise<void> {
    check(await this.#db.rpc("refund_audio", { p_user: userId, p_ref: ref }), "refund failed audio");
  }

  async creditHistory(userId: string) {
    return rows(await this.#db.from("credit_entries").select("kind,amount,created_at").eq("user_id", userId)
      .order("created_at", { ascending: false }).limit(12).returns<{ kind: string; amount: number; created_at: string }[]>(),
      "list credit usage").map(row => ({ kind: row.kind, credits: Number(row.amount)/1e6, at: time(row.created_at) }));
  }

  async addTopUp(topUp: Pick<TopUp, "id" | "userId" | "amountMicros" | "createdAt">): Promise<void> {
    check(
      await this.#db.from("top_ups").insert({ id: topUp.id, user_id: topUp.userId, amount_micros: topUp.amountMicros, created_at: iso(topUp.createdAt) }),
      "save a top-up",
    );
  }

  async setTopUpSession(id: string, checkoutSessionId: string): Promise<void> {
    check(await this.#db.from("top_ups").update({ checkout_session_id: checkoutSessionId }).eq("id", id), "save a top-up's checkout");
  }

  async topUp(id: string): Promise<TopUp | undefined> {
    const row = check(await this.#db.from("top_ups").select().eq("id", id).maybeSingle<TopUpRow>(), "read a top-up");
    return row ? topUp(row) : undefined;
  }

  async topUpByPayment(paymentId: string): Promise<TopUp | undefined> {
    const row = check(await this.#db.from("top_ups").select().eq("payment_id", paymentId).maybeSingle<TopUpRow>(), "read a top-up");
    return row ? topUp(row) : undefined;
  }

  async topUpBySession(checkoutSessionId: string): Promise<TopUp | undefined> {
    const row = check(await this.#db.from("top_ups").select().eq("checkout_session_id", checkoutSessionId).maybeSingle<TopUpRow>(), "read a top-up");
    return row ? topUp(row) : undefined;
  }

  async topUps(userId: string, limit: number): Promise<TopUp[]> {
    return rows(
      await this.#db.from("top_ups").select().eq("user_id", userId).order("created_at", { ascending: false }).limit(limit).returns<TopUpRow[]>(),
      "list top-ups",
    ).map(topUp);
  }

  async balanceEntries(userId: string, limit: number): Promise<BalanceEntry[]> {
    return rows(
      await this.#db
        .from("balance_entries")
        .select("user_id, amount_micros, kind, ref, top_up_id, created_at")
        .eq("user_id", userId)
        .order("id", { ascending: false })
        .limit(limit)
        .returns<BalanceEntryRow[]>(),
      "list balance changes",
    ).map(balanceEntry);
  }

  async markTopUpMismatch(id: string, paymentId: string): Promise<void> {
    check(await this.#db.from("top_ups").update({ status: "mismatch", payment_id: paymentId }).eq("id", id).eq("status", "pending"), "mark a top-up");
  }

  // Each of these is one transaction in Postgres (supabase/migrations/*_balance.sql): entry and balance together.

  async creditTopUp(id: string, paymentId: string, paidTotalCents: number, at: number): Promise<"credited" | "already" | "missing"> {
    return this.#outcome(
      await this.#db.rpc("credit_top_up", { p_top_up_id: id, p_payment_id: paymentId, p_paid_total_cents: paidTotalCents, p_at: iso(at) }),
      "credit_top_up",
      ["credited", "already", "missing"],
    );
  }

  async takeBack(topUpId: string, amountMicros: number, kind: "refund" | "dispute", ref: string, at: number): Promise<"added" | "duplicate" | "missing" | "unpaid"> {
    return this.#outcome(
      await this.#db.rpc("take_back", { p_top_up_id: topUpId, p_amount_micros: amountMicros, p_kind: kind, p_ref: ref, p_at: iso(at) }),
      "take_back",
      ["added", "duplicate", "missing", "unpaid"],
    );
  }

  async restoreTakeBack(topUpId: string, takeRef: string, ref: string, at: number): Promise<"added" | "duplicate" | "missing"> {
    return this.#outcome(
      await this.#db.rpc("restore_take_back", { p_top_up_id: topUpId, p_take_ref: takeRef, p_ref: ref, p_at: iso(at) }),
      "restore_take_back",
      ["added", "duplicate", "missing"],
    );
  }

  async addBalanceEntry(userId: string, amountMicros: number, kind: "adjustment", ref: string, at: number): Promise<"added" | "duplicate"> {
    return this.#outcome(
      await this.#db.rpc("add_balance_entry", { p_user_id: userId, p_amount_micros: amountMicros, p_kind: kind, p_ref: ref, p_at: iso(at) }),
      "add_balance_entry",
      ["added", "duplicate"],
    );
  }

  async reserveMachine(
    record: Pick<MachineRecord, "launchId" | "userId" | "kind" | "jobId" | "machineType" | "vcpus" | "microsPerHour" | "reservedAt">,
    limits: { minBalanceMicros: number; maxVcpus: number },
  ): Promise<"reserved" | "balance" | "cap" | "plan" | "already"> {
    return this.#outcome(
      await this.#db.rpc("reserve_machine", {
        p_launch_id: record.launchId,
        p_user_id: record.userId,
        p_kind: record.kind,
        p_job_id: record.jobId ?? null,
        p_machine_type: record.machineType,
        p_vcpus: record.vcpus,
        p_micros_per_hour: record.microsPerHour,
        p_reserved_at: iso(record.reservedAt),
        p_min_balance: limits.minBalanceMicros,
        p_max_vcpus: limits.maxVcpus,
      }),
      "reserve_machine",
      ["reserved", "balance", "cap", "plan", "already"],
    );
  }

  async machine(launchId: string): Promise<MachineRecord | undefined> {
    const row = check(await this.#db.from("machines").select().eq("launch_id", launchId).maybeSingle<MachineRow>(), "read a machine");
    return row ? machine(row) : undefined;
  }

  async machineByInstance(instanceId: string): Promise<MachineRecord | undefined> {
    const row = check(await this.#db.from("machines").select().eq("instance_id", instanceId).maybeSingle<MachineRow>(), "read a machine");
    return row ? machine(row) : undefined;
  }

  async openMachines(): Promise<MachineRecord[]> {
    return rows(
      await this.#db.from("machines").select().is("ended_at", null).order("reserved_at", { ascending: true }).returns<MachineRow[]>(),
      "list machines",
    ).map(machine);
  }

  async machineLaunched(launchId: string, instanceId: string, at: number): Promise<void> {
    check(await this.#db.rpc("machine_launched", { p_launch_id: launchId, p_instance_id: instanceId, p_at: iso(at) }), "record a machine's start");
  }

  async adoptMachine(record: MachineRecord): Promise<"added" | "open" | "ended" | "no-account" | "unfunded"> {
    const launched = record.launchedAt ?? record.reservedAt;
    return this.#outcome(
      await this.#db.rpc("adopt_machine", {
        p_launch_id: record.launchId,
        p_instance_id: record.instanceId ?? null,
        p_user_id: record.userId,
        p_kind: record.kind,
        p_job_id: record.jobId ?? null,
        p_machine_type: record.machineType,
        p_vcpus: record.vcpus,
        p_micros_per_hour: record.microsPerHour,
        p_launched_at: iso(launched),
        p_seen_at: iso(record.lastSeenAt ?? launched),
      }),
      "adopt_machine",
      ["added", "open", "ended", "no-account", "unfunded"],
    );
  }

  async seenMachines(launchIds: string[], at: number): Promise<void> {
    if (launchIds.length === 0) return;
    check(await this.#db.from("machines").update({ last_seen_at: iso(at) }).in("launch_id", launchIds), "record machines seen");
  }

  async endMachine(launchId: string, reason: MachineEndReason, at: number): Promise<void> {
    check(
      await this.#db.from("machines").update({ ended_at: iso(at), ended_reason: reason }).eq("launch_id", launchId).is("ended_at", null),
      "record a machine's end",
    );
  }

  async chargeMachine(launchId: string, until: number): Promise<number | undefined> {
    const balance = check(await this.#db.rpc("charge_machine", { p_launch_id: launchId, p_until: iso(until) }), "charge a machine");
    return balance === null || balance === undefined ? undefined : Number(balance);
  }

  async storedBytes(userId: string): Promise<number> {
    const row = check(
      await this.#db.from("accounts").select("stored_bytes").eq("user_id", userId).maybeSingle<{ stored_bytes: number | string }>(),
      "read stored bytes",
    );
    return row ? Number(row.stored_bytes) : 0;
  }

  async addStoredBytes(userId: string, bytes: number): Promise<void> {
    check(await this.#db.rpc("add_stored_bytes", { p_user_id: userId, p_bytes: bytes }), "count stored bytes");
  }

  async setStoredBytes(userId: string, bytes: number): Promise<void> {
    check(await this.#db.from("accounts").update({ stored_bytes: bytes }).eq("user_id", userId), "count stored bytes");
  }

  async reserveStorage(userId: string, bytes: number, quotaBytes: number): Promise<boolean> {
    return check(await this.#db.rpc("reserve_storage", { p_user_id: userId, p_bytes: bytes, p_quota: quotaBytes }), "count stored bytes") === true;
  }

  async addUpload(upload: UploadRecord): Promise<void> {
    check(
      await this.#db.from("uploads").insert({ upload_id: upload.uploadId, user_id: upload.userId, key: upload.key, size: upload.size, started_at: iso(upload.startedAt) }),
      "record an upload",
    );
  }

  async upload(uploadId: string): Promise<UploadRecord | undefined> {
    const row = check(
      await this.#db.from("uploads").select().eq("upload_id", uploadId).maybeSingle<{ upload_id: string; user_id: string; key: string; size: number | string; started_at: string }>(),
      "read an upload",
    );
    return row ? { uploadId: row.upload_id, userId: row.user_id, key: row.key, size: Number(row.size), startedAt: Date.parse(row.started_at) } : undefined;
  }

  async removeUpload(uploadId: string): Promise<void> {
    check(await this.#db.from("uploads").delete().eq("upload_id", uploadId), "record an upload's end");
  }

  async uploadsSince(userId: string, since: number): Promise<UploadRecord[]> {
    return rows(
      await this.#db
        .from("uploads")
        .select()
        .eq("user_id", userId)
        .gte("started_at", iso(since))
        .returns<{ upload_id: string; user_id: string; key: string; size: number | string; started_at: string }[]>(),
      "read uploads",
    ).map((row) => ({ uploadId: row.upload_id, userId: row.user_id, key: row.key, size: Number(row.size), startedAt: Date.parse(row.started_at) }));
  }

  async countDownload(userId: string, bytes: number, limit: number, day: string): Promise<boolean> {
    return check(await this.#db.rpc("count_download", { p_user_id: userId, p_bytes: bytes, p_limit: limit, p_day: day }), "count a download") === true;
  }

  /** What one of rendr's Postgres functions answered, which must be one of `expected`. */
  #outcome<const T extends string>(result: { data: unknown; error: { message: string } | null }, name: string, expected: readonly T[]): T {
    const outcome = check(result, `run ${name}`);
    if (typeof outcome === "string" && (expected as readonly string[]).includes(outcome)) return outcome as T;
    throw new Error(`Supabase's ${name} answered ${JSON.stringify(outcome)}`);
  }
}
