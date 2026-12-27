import { GPU_CREDITS, PLAN_IDS, PLANS } from "@rendr/core/account";
import { MACHINES, type Machine } from "@rendr/core/catalog";

/** What a customer pays per hour for a machine: core's catalog price, which rendr's server meters with too. */
export function hourly(machine: Machine): number {
  return machine.usdPerHour;
}

/** Every GPU, cheapest first, with its rate and the plans that can use it. */
export const GPU_RATES = Object.values(MACHINES)
  .map(machine => ({
    machine,
    credits: GPU_CREDITS[machine.instanceType],
    plans: PLAN_IDS.filter(id => (PLANS[id].machines as readonly string[]).includes(machine.instanceType)),
  }))
  .sort((a, b) => a.credits - b.credits);
