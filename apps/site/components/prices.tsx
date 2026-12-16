import { MACHINES, type Machine } from "@rendr/core/catalog";
import { BY_PRICE, IDLE_MINUTES, MEASURED } from "./facts";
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

export function Prices() {
  if (monthly) return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <SectionHead id="pricing-title" sticker="price" title="Choose your monthly plan."
          lede="Build a single Blender scene or take a short from script to final render." />
        <Plans />
      </div>
    </section>
  );
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <SectionHead
          id="pricing-title"
          sticker="price"
          title="GPU prices, billed by the second."
          lede={`One hourly rate per GPU covers the whole machine, from the moment it starts (a first start takes about ${MEASURED.firstStartMinutes} minutes) until it switches off, idle minutes included. Your agent can switch it off as soon as it's done; otherwise it switches itself off after ${IDLE_MINUTES} idle minutes.`}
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
                <tr key={machine.instanceType} className={machine === DEFAULT_GPU ? "is-default" : undefined}>
                  <th scope="row">
                    <span className="price-name">
                      NVIDIA {machine.gpu}{" "}
                      {machine === DEFAULT_GPU ? <span className="default-badge">Default</span> : null}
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
            US dollars, from a prepaid balance: top up $10 to $1,000 at a time, with tax added at checkout. A machine needs $10 in your balance to start, and switches off if your balance runs out. Machines run in AWS us-east-1; when one GPU type has none free, your agent tells you which others do and what they cost.
          </p>
        </div>
      </div>
    </section>
  );
}
