import type { Currency } from "@rendr/core/account";
import { MACHINES, type Machine } from "@rendr/core/catalog";
import { Plans } from "./plans";
import { SectionHead } from "./section-head";

/** The GPU a project uses unless the agent picks another. */
export const DEFAULT_GPU = MACHINES["g7e.2xlarge"];
/** The cheapest GPU, for light jobs. */
export const DRAFT_GPU = MACHINES["g6.xlarge"];

/** What a customer pays per hour for a machine: core's catalog price, which rendr's server meters with too. */
export function hourly(machine: Machine): number {
  return machine.usdPerHour;
}

/** The home page's pricing: rendr's monthly plans. */
export function Prices({ currency = "USD" }: { currency?: Currency }) {
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <SectionHead id="pricing-title" sticker="price" title="Monthly plans"
          lede="Use your credits for GPU rendering, voiceover, music and sound effects." />
        <Plans currency={currency} />
      </div>
    </section>
  );
}
