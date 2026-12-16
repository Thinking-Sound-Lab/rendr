import type { Account } from "./store.ts";
import type { MachineType } from "../cloud/catalog.ts";
import { MIN_BALANCE_TO_START_MICROS } from "./top-ups.ts";

export const PLANS = {
  creator: { name: "Creator", usd: 19, credits: 400, gpus: 1, machines: ["g6.xlarge"] },
  pro: { name: "Pro", usd: 49, credits: 1200, gpus: 2, machines: ["g6.xlarge", "g6e.xlarge"] },
  studio: { name: "Studio", usd: 119, credits: 3000, gpus: 4, machines: ["g6.xlarge", "g6e.xlarge", "g5.xlarge", "g7e.2xlarge"] },
} as const;
export type Plan = keyof typeof PLANS;
export const PLAN_IDS = Object.keys(PLANS) as Plan[];
export function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && Object.hasOwn(PLANS, value);
}

export const GPU_CREDITS: Record<MachineType, number> = {
  "g6.xlarge": 60, "g5.xlarge": 75, "g6e.xlarge": 140, "g7e.2xlarge": 255,
};

export interface Subscription {
  plan: Plan;
  status: string;
  credits: number;
  until: number;
  cancelling: boolean;
  subscriptionId: string;
  customerId: string;
}

export interface PaidPeriod {
  plan: Plan;
  isUpgrade: boolean;
  session: string | null;
  subscriptionId: string;
  customerId: string;
  paymentId: string;
  totalCents: number;
  netCents: number;
  starts: string;
  ends: string;
  cancelling: boolean;
}

export function hasCredits(account: Account | undefined): boolean {
  return account?.subscription ? account.subscription.credits > 0 : (account?.balanceMicros ?? 0) > 0;
}

export function canStart(account: Account | undefined): boolean {
  return account?.subscription ? account.subscription.credits >= 1 : (account?.balanceMicros ?? 0) >= MIN_BALANCE_TO_START_MICROS;
}

export function audioCredits(kind: "narration" | "effect" | "music", text: string, seconds?: number): number {
  if (kind === "narration") return 5 * Math.ceil(text.length / 600);
  return kind === "music" ? 6 * Math.ceil(seconds! / 30) : Math.ceil(seconds! / 5);
}

export function publicPlan(sub: Subscription) {
  const plan = PLANS[sub.plan];
  return {
    plan: sub.plan, credits: sub.credits, monthlyCredits: plan.credits, paidUntil: new Date(sub.until).toISOString(),
    maxGpus: plan.gpus, status: sub.status, cancelling: sub.cancelling,
    creditsPerHour: Object.fromEntries(plan.machines.map(type => [type, GPU_CREDITS[type]])),
  };
}

/** Shared by the CLI and MCP. Keep provider identifiers out of agent context. */
export function planSummary(me: import("./api.ts").MeResponse): string | undefined {
  const sub = me.subscription;
  if (!sub) return me.plansAvailable && !me.canStart ? `Choose a monthly plan at ${me.topUpUrl}.` : undefined;
  const rates = Object.entries(sub.creditsPerHour).map(([type, rate]) => `${type} at ${rate} credits/h`).join(", ");
  return `${PLANS[sub.plan].name} (${sub.status}). ${me.balance} left of ${sub.monthlyCredits}. Paid through ${sub.paidUntil}` +
    `${sub.cancelling ? " (renewal off)" : ""}. Up to ${sub.maxGpus} GPU(s) at once. ${rates}. ` +
    (me.canStart ? "Enough to start a GPU." : "Wait for renewal or check your plan before starting.") + ` Billing: ${me.topUpUrl}.`;
}
