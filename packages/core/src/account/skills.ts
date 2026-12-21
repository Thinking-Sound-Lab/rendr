import type { Account } from "./store.ts";
import { planStands } from "./subscriptions.ts";

/**
 * rendr's skills, bought once: every skill rendr makes (rendr-animation's films and the styles that follow it), kept
 * for good, whatever plan the account has later. US dollars everywhere, before tax. A monthly plan includes them without
 * buying. The database checks payments against the same price: apply_skills_payment in
 * supabase/migrations/*_skills.sql.
 *
 * The skills don't pay for GPU time or rendr's narrator: those take a plan's credits. With the skills alone, a film is
 * built in the person's own Blender, with their own voice.
 */
export const SKILLS = { name: "rendr skills", usd: 29, amount: 2900 } as const;

/** A paid skills checkout, as Dodo reports it, for the store to record (SupabaseAccountStore.applySkillsPayment). */
export interface SkillsPayment {
  paymentId: string;
  /** The checkout session it paid. */
  session: string;
  currency: "USD";
  /** What the person paid, tax included, in cents. */
  totalCents: number;
  /** Before tax: SKILLS.amount. */
  netCents: number;
}

/**
 * Whether the account may use rendr's skills: bought once, or a monthly plan that still stands (paid through its month,
 * or a renewal still settling), or a prepaid balance from before plans, which already paid rendr. Every account past
 * onboarding's paywall has them, so a signed-in command or connection without them is rare: a plan that ended, or a
 * prepaid balance that ran out.
 */
export function hasSkills(account: Pick<Account, "ownsSkills" | "subscription" | "balanceMicros"> | undefined, now = Date.now()): boolean {
  if (!account) return false;
  return Boolean(account.ownsSkills) || planStands(account.subscription, now) || account.balanceMicros > 0;
}

/** Where to get the skills, for a message that refuses work without them. */
export function skillsNeeded(billingUrl: string): string {
  return `rendr's animation skills need a monthly plan or the one-time skills purchase ($${SKILLS.usd}). ` +
    `Get either in Billing at ${billingUrl}.`;
}
