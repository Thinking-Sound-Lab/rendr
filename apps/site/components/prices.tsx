import type { Currency } from "@rendr/core/account";
import { MACHINES, type Machine } from "@rendr/core/catalog";
import { BY_PRICE, IDLE_MINUTES } from "./facts";
import { Plans } from "./plans";
import { SectionHead } from "./section-head";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

/** The GPU a project uses unless the agent picks another. */
export const DEFAULT_GPU = MACHINES["g7e.2xlarge"];
/** The cheapest GPU, for light jobs. */
export const DRAFT_GPU = MACHINES["g6.xlarge"];

/** What a customer pays per hour for a machine: core's catalog price, which rendr's server meters with too. */
export function hourly(machine: Machine): number {
  return machine.usdPerHour;
}

export function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}

const NOTES: Record<keyof typeof MACHINES, string> = {
  "g6.xlarge": "Previews and light jobs",
  "g5.xlarge": "An older 24 GB card",
  "g6e.xlarge": "More memory for bigger jobs",
  "g7e.2xlarge": "The most memory",
};

export function Prices({ currency = "USD" }: { currency?: Currency }) {
  if (monthly) return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <SectionHead id="pricing-title" sticker="price" title="Monthly plans"
          lede="Use your credits for GPU rendering, voiceover, music and sound effects." />
        <Plans currency={currency} />
      </div>
    </section>
  );
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <SectionHead
          id="pricing-title"
          sticker="price"
          title="Cloud GPU pricing"
          lede={`Pay by the second, including startup and idle time. GPUs shut down after ${IDLE_MINUTES} idle minutes.`}
        />
        <div className="price-panel">
          <table className="price-table">
            <caption className="visually-hidden">rendr&apos;s GPUs and their price per hour</caption>
            <thead>
              <tr>
                <th scope="col">GPU</th>
                <th scope="col" className="col-mem">
                  Memory
                </th>
                <th scope="col" className="col-cpus">
                  CPUs
                </th>
                <th scope="col">Per hour</th>
              </tr>
            </thead>
            <tbody>
              {BY_PRICE.map((machine) => (
                <tr key={machine.instanceType}>
                  <th scope="row">
                    <span className="price-name">
                      NVIDIA {machine.gpu}
                    </span>{" "}
                    <span className="price-note">
                      <span className="mem-inline">{machine.gpuMemoryGb} GB · </span>
                      {NOTES[machine.instanceType]}
                    </span>
                  </th>
                  <td className="col-mem">{machine.gpuMemoryGb} GB VRAM</td>
                  <td className="col-cpus">{machine.vcpus} CPUs</td>
                  <td className="price-rate">
                    <b>{usd(hourly(machine))}</b>
                    <span>/h</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="price-fine">
            Prepay $10–$1,000 USD plus tax. You need $10 to start a GPU. It stops when your balance runs out.
          </p>
        </div>
      </div>
    </section>
  );
}
