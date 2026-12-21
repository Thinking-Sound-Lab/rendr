import { formatUsd, MIN_BALANCE_TO_START_MICROS, skillsNeeded } from "@rendr/core/account";
import { CloudError } from "@rendr/core/account";

/** What customers are told, in one place, so the CLI, MCP tools and app all show the same words. */

/**
 * rendr's own refusal of a key or a machine token, which the customer's command acts on (a revoked key is forgotten).
 * Unlike a "sign-in" or "permission" CloudError from AWS, which is about rendr's own login and never the customer's.
 */
export class Refusal extends CloudError {}

export function topUpUrl(siteUrl: string): string {
  return `${siteUrl}/dashboard`;
}

/** Starting a machine (or getting ready to) with less than $10. */
export function tooLowToStart(balanceMicros: number, siteUrl: string): CloudError {
  return new CloudError(
    "balance",
    `Your rendr balance is ${formatUsd(balanceMicros)}. Prepaid GPU starts require ${formatUsd(MIN_BALANCE_TO_START_MICROS)} or more. ` +
      `Open Billing at ${topUpUrl(siteUrl)}?tab=billing to choose a plan or see available funding options. Nothing was started.`,
  );
}

/** Storing more with nothing left in the balance. */
export function nothingLeft(balanceMicros: number, siteUrl: string): CloudError {
  return new CloudError("balance", `Your rendr balance is ${formatUsd(balanceMicros)}, so rendr can't store more for you. Open Billing at ${topUpUrl(siteUrl)}?tab=billing to choose a plan or see available funding options.`);
}

/** Recording a film's production without rendr's skills: a plan that ended, or a prepaid balance that ran out. */
export function needsSkills(siteUrl: string): CloudError {
  return new CloudError("balance", `${skillsNeeded(`${topUpUrl(siteUrl)}?tab=billing`)} Nothing was recorded.`);
}

/** The admin is making rendr's image, or it's missing: customers can't do anything about that but wait. */
export { GPUS_UPDATING } from "@rendr/core";
