import { MACHINES, type Machine } from "@rendr/core/catalog";

/**
 * What a customer pays per hour for a machine: AWS's on-demand price times this. Billing will own the real
 * figure; until then the site shows the plan's minimum markup (AWS plus 50%).
 */
const MARKUP = 1.5;

/** The GPU a project uses unless the agent picks another. */
export const DEFAULT_GPU = MACHINES["g7e.2xlarge"];
/** The cheapest GPU, for light jobs. */
export const DRAFT_GPU = MACHINES["g6.xlarge"];

/** A machine's price per hour, rounded up to the cent so it never dips under the markup. */
export function hourly(machine: Machine): number {
  return Math.ceil(machine.onDemandUsdPerHour * MARKUP * 100) / 100;
}

export function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}

const NOTES: Record<keyof typeof MACHINES, string> = {
  "g6.xlarge": "Previews and light jobs",
  "g5.xlarge": "An older 24 GB card",
  "g6e.xlarge": "More memory for bigger jobs",
  "g7e.2xlarge": "The most memory. The default.",
};

const rows = Object.values(MACHINES).sort((a, b) => a.onDemandUsdPerHour - b.onDemandUsdPerHour);

export function Prices() {
  return (
    <section className="section" id="pricing" aria-labelledby="pricing-title">
      <div className="section-head">
        <h2 id="pricing-title">One rate per GPU.</h2>
        <p className="section-lede">The rate covers the whole machine. It comes out of your balance by the second, only while the machine is on.</p>
      </div>
      <div className="price-card">
        <table className="price-table">
          <caption className="visually-hidden">rendr's GPUs and their price per hour</caption>
          <thead>
            <tr>
              <th scope="col">GPU</th>
              <th scope="col">Memory</th>
              <th scope="col" className="col-cpus">
                CPUs
              </th>
              <th scope="col">Per hour</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((machine) => (
              <tr key={machine.instanceType} className={machine === DEFAULT_GPU ? "is-default" : undefined}>
                <th scope="row">
                  <span className="price-name">{machine.gpu}</span>
                  <span className="price-note">{NOTES[machine.instanceType]}</span>
                </th>
                <td>{machine.gpuMemoryGb} GB VRAM</td>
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
          US dollars, from a balance you top up ($10 to start). Machines run in AWS us-east-1. When one type has none free, your agent tells you which others do and what they cost.
        </p>
      </div>
    </section>
  );
}
