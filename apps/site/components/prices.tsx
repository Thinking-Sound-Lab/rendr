import { MACHINES, SNAPSHOT_USD_PER_GB_MONTH } from "@rendr/core/catalog";

/** rendr's default GPU, the one `rendr render` and `rendr gpu start` use unless the config names another. */
export const DEFAULT_GPU = MACHINES["g7e.2xlarge"];
const OTHER_GPU = MACHINES["g6e.xlarge"];

/** A price as the catalog has it, without trailing zeros: $3.3631, $1.861, $0.05. */
export function dollars(value: number): string {
  return `$${value}`;
}

const cells = [
  { kicker: OTHER_GPU.instanceType, figure: dollars(OTHER_GPU.onDemandUsdPerHour), caption: `an hour · ${OTHER_GPU.gpu}, ${OTHER_GPU.gpuMemoryGb} GB` },
  { kicker: "default", figure: dollars(DEFAULT_GPU.onDemandUsdPerHour), caption: `an hour · ${DEFAULT_GPU.gpu}, ${DEFAULT_GPU.gpuMemoryGb} GB` },
  { kicker: "the image", figure: dollars(SNAPSHOT_USD_PER_GB_MONTH), caption: "per GB-month, kept between renders" },
];

export function Prices() {
  return (
    <section className="prices" id="prices" aria-labelledby="prices-title">
      <h2 id="prices-title">prices.</h2>
      <div className="price-grid">
        {cells.map((cell) => (
          <div className="price" key={cell.figure}>
            <p className="kicker">{cell.kicker}</p>
            <p className="figure">{cell.figure}</p>
            <p className="caption">{cell.caption}</p>
          </div>
        ))}
      </div>
      <p className="fine">
        You pay AWS on-demand in us-east-1 for the hours a machine is up. The default machine is a {DEFAULT_GPU.instanceType}. The image stays between renders and is billed for the disk it uses. A project builds, previews and renders on one GPU machine, which switches itself off after a few idle minutes and deletes itself.
      </p>
    </section>
  );
}
