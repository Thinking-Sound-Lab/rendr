import { formatPrice, GPU_CREDITS, PLAN_IDS, PLANS, PRICES, type Currency } from "@rendr/core/account";
import { MACHINES, type Machine } from "@rendr/core/catalog";

/** The GPU a project uses unless the agent picks another. */
export const DEFAULT_GPU = MACHINES["g7e.2xlarge"];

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

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** The GPUs and their rates. */
export function GpuTable() {
  return (
    <div className="price-panel table-scroll" tabIndex={0} role="region" aria-label="GPU rates">
      <table className="price-table rate-table">
        <thead><tr><th scope="col">GPU</th><th scope="col">Memory</th><th scope="col" className="rate-plans">Plans</th><th scope="col">Credits an hour</th></tr></thead>
        <tbody>
          {GPU_RATES.map(({ machine, credits, plans }) => (
            <tr key={machine.instanceType}>
              <th scope="row">NVIDIA {machine.gpu}</th>
              <td>{machine.gpuMemoryGb} GB</td>
              <td className="rate-plans">{plans.length === PLAN_IDS.length ? "Every plan" : list.format(plans.map(id => PLANS[id].name))}</td>
              <td className="price-rate"><b>{credits}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The plans side by side. */
export function ComparePlans({ currency }: { currency: Currency }) {
  const whole = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const rows: [label: string, value: (id: (typeof PLAN_IDS)[number]) => string][] = [
    ["Price a month", id => formatPrice(PRICES[currency][id].amount, currency)],
    ["Credits a month", id => whole(PRICES[currency][id].credits)],
    ["Finished Shorts, about", id => whole(PRICES[currency][id].credits / 100)],
    ["Or hours on an L4, about", id => whole(Math.floor(PRICES[currency][id].credits / GPU_CREDITS["g6.xlarge"]))],
    ["GPUs at once", id => String(PLANS[id].gpus)],
    ["GPU types", id => GPU_RATES.filter(rate => rate.plans.includes(id)).map(rate => rate.machine.gpu.replace(" Blackwell", "")).join(", ")],
    ["Narration, music and effects", () => "Included"],
    ["Animation skills, updates and new skills", () => "Included"],
    ["Claude, Codex and the rendr command", () => "Included"],
  ];
  return (
    <div className="price-panel table-scroll" tabIndex={0} role="region" aria-label="Plans compared">
      <table className="price-table compare-table">
        <thead><tr><th scope="col"><span className="visually-hidden">What you get</span></th>{PLAN_IDS.map(id => <th scope="col" key={id}>{PLANS[id].name}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{PLAN_IDS.map(id => <td key={id}>{value(id)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The home page's pricing: each plan in a line, and every GPU's rate, which the Terms say the home page shows. The plans
 * in full are on /pricing.
 */
export function PriceSummary({ currency }: { currency: Currency }) {
  return (
    <div className="price-summary">
      <ul>
        {PLAN_IDS.map(id => (
          <li key={id}>
            <h3>{PLANS[id].name}</h3> <p className="price-figure"><b>{formatPrice(PRICES[currency][id].amount, currency)}</b> a month</p>
            <p><b>About {PRICES[currency][id].credits / 100} finished Shorts</b></p>
            <p>{PRICES[currency][id].credits.toLocaleString("en-US")} credits, {PLANS[id].gpus === 1 ? "1 GPU at a time" : `up to ${PLANS[id].gpus} GPUs at once`}</p>
          </li>
        ))}
      </ul>
      <p className="price-rates">
        <b>GPU credits an hour</b>
        {GPU_RATES.map(({ machine, credits }) => <span key={machine.instanceType}>{machine.gpu} {credits}</span>)}
      </p>
    </div>
  );
}
