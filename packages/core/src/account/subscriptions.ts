import type { Account } from "./store.ts";
import type { MachineType } from "../cloud/catalog.ts";
import { MICROS_PER_USD } from "./money.ts";
import { SKILLS } from "./skills.ts";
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

/** Customers in India pay for plans in rupees; everyone else pays in US dollars. */
export type Currency = "USD" | "INR";

/**
 * Each plan's monthly price before tax, in the currency's smallest unit (cents, paise), and the credits it gives.
 * Rupee plans give fewer credits for less money, so they keep a margin (docs/india-pricing.md). The database checks
 * payments against the same prices: public.plan_price in supabase/migrations/*_rupee_plans.sql.
 */
export const PRICES: Record<Currency, Record<Plan, { amount: number; credits: number }>> = {
  USD: {
    creator: { amount: PLANS.creator.usd * 100, credits: PLANS.creator.credits },
    pro: { amount: PLANS.pro.usd * 100, credits: PLANS.pro.credits },
    studio: { amount: PLANS.studio.usd * 100, credits: PLANS.studio.credits },
  },
  INR: {
    creator: { amount: 849_00, credits: 300 },
    pro: { amount: 2_099_00, credits: 800 },
    studio: { amount: 4_999_00, credits: 2_000 },
  },
};

/** Like "$19" or "₹2,099": a price in the currency's smallest unit, in whole units. */
export function formatPrice(amount: number, currency: Currency = "USD"): string {
  const whole = (amount / 100).toLocaleString(currency === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: 2 });
  return (currency === "INR" ? "₹" : "$") + whole;
}

export const GPU_CREDITS: Record<MachineType, number> = {
  "g6.xlarge": 60, "g5.xlarge": 75, "g6e.xlarge": 140, "g7e.2xlarge": 255,
};

export interface Subscription {
  plan: Plan;
  /** What it's billed in. Absent means US dollars. */
  currency?: Currency;
  status: string;
  credits: number;
  until: number;
  cancelling: boolean;
  subscriptionId: string;
  customerId: string;
}

export interface PaidPeriod {
  plan: Plan;
  currency: Currency;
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

/** Statuses of a subscription that, once its paid month is over, has ended for good: a new checkout may start. */
const CLOSED = ["cancelled", "expired", "failed"];

/**
 * Whether the account's plan still stands: paid through a month that isn't over, or past it but still settling (a
 * renewal awaiting its payment, on hold). One that ended cancelled, expired or failed doesn't, and a new plan may be
 * chosen (the website's planOptions).
 */
export function planStands(sub: Subscription | undefined, now = Date.now()): boolean {
  return Boolean(sub && !(sub.until <= now && CLOSED.includes(sub.status)));
}

export function hasCredits(account: Account | undefined): boolean {
  return account?.subscription ? account.subscription.credits > 0 : (account?.balanceMicros ?? 0) > 0;
}

export function canStart(account: Account | undefined): boolean {
  return account?.subscription ? account.subscription.credits >= 1 : (account?.balanceMicros ?? 0) >= MIN_BALANCE_TO_START_MICROS;
}

/** Credits per 600 characters of narration, 5 seconds of an effect or 30 seconds of music. */
const AUDIO_CREDITS = { narration: 5, effect: 1, music: 6 } as const;

/**
 * What one credit of audio costs an account without a plan, from its prepaid dollars ($0.02): about what a credit of
 * GPU time is worth, going by the catalog's `usdPerHour` and GPU_CREDITS.
 */
const AUDIO_CREDIT_MICROS = 20_000;

export function audioCredits(kind: "narration" | "effect" | "music", text: string, seconds?: number): number {
  if (kind === "narration") return AUDIO_CREDITS.narration * Math.ceil(text.length / 600);
  return kind === "music" ? AUDIO_CREDITS.music * Math.ceil(seconds! / 30) : AUDIO_CREDITS.effect * Math.ceil(seconds! / 5);
}

/** The same clip's price from prepaid dollars, in micros. */
export function audioPriceMicros(credits: number): number {
  return credits * AUDIO_CREDIT_MICROS;
}

export interface AudioRates {
  /** What the account pays in: a plan's credits, or prepaid US dollars. */
  unit: "credits" | "USD";
  narrationPer600Characters: number;
  effectPer5Seconds: number;
  musicPer30Seconds: number;
}

/** What a new clip costs this account, in the units it pays in. Each clip rounds up. */
export function audioRates(account: Pick<Account, "subscription">): AudioRates {
  const rate = (credits: number) => (account.subscription ? credits : audioPriceMicros(credits) / MICROS_PER_USD);
  return {
    unit: account.subscription ? "credits" : "USD",
    narrationPer600Characters: rate(AUDIO_CREDITS.narration),
    effectPer5Seconds: rate(AUDIO_CREDITS.effect),
    musicPer30Seconds: rate(AUDIO_CREDITS.music),
  };
}

export function formatAudioRates(rates: AudioRates): string {
  const price = (amount: number) => (rates.unit === "USD" ? `$${amount.toFixed(2)}` : `${amount} credit${amount === 1 ? "" : "s"}`);
  return `New audio costs ${price(rates.narrationPer600Characters)} per 600 characters of narration, ` +
    `${price(rates.effectPer5Seconds)} per 5 seconds of effects and ${price(rates.musicPer30Seconds)} per 30 seconds of music.`;
}

export function publicPlan(sub: Subscription) {
  const plan = PLANS[sub.plan];
  return {
    plan: sub.plan, credits: sub.credits, monthlyCredits: PRICES[sub.currency ?? "USD"][sub.plan].credits, paidUntil: new Date(sub.until).toISOString(),
    maxGpus: plan.gpus, status: sub.status, cancelling: sub.cancelling,
    creditsPerHour: Object.fromEntries(plan.machines.map(type => [type, GPU_CREDITS[type]])),
  };
}

/** Shared by the CLI and MCP. Keep provider identifiers out of agent context. */
export function planSummary(me: import("./api.ts").MeResponse): string | undefined {
  const sub = me.subscription;
  if (!sub) {
    if (!me.plansAvailable || me.canStart) return undefined;
    // Without a plan or prepaid dollars, what the account may do turns on whether it bought the skills.
    if (me.skills === true && me.balanceMicros <= 0) {
      return `rendr's skills are on this account: films build in the user's own Blender, with their own voice. ` +
        `Cloud GPUs and rendr's narrator take a monthly plan, at ${me.topUpUrl}.`;
    }
    if (me.skills === false) {
      return `Choose a monthly plan, or buy rendr's skills once ($${SKILLS.usd}) to build films in your own Blender, at ${me.topUpUrl}.`;
    }
    return `Choose a monthly plan at ${me.topUpUrl}.`;
  }
  const rates = Object.entries(sub.creditsPerHour).map(([type, rate]) => `${type} at ${rate} credits/h`).join(", ");
  return `${PLANS[sub.plan].name} (${sub.status}). ${me.balance} left of ${sub.monthlyCredits}. Paid through ${sub.paidUntil}` +
    `${sub.cancelling ? " (renewal off)" : ""}. Up to ${sub.maxGpus} GPU(s) at once. ${rates}. ` +
    (me.canStart ? "Enough to start a GPU." : "Wait for renewal or check your plan before starting.") + ` Billing: ${me.topUpUrl}.`;
}
