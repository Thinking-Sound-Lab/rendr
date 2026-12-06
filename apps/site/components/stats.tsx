import { DEFAULT_GPU, hourly } from "./prices";

/** Defaults from @rendr/core's config: a machine with nothing to do switches off, and none runs past its max hours. */
const IDLE_MINUTES = 15;
const MAX_HOURS = 6;

/** One build step and one preview on a project machine that was already on, measured on AWS on 2026-11-24. */
const MEASURED = { buildSeconds: 13, previewSeconds: 29, firstStartMinutes: 4 };

const stats = [
  { figure: "1 s", title: "Billed by the second", text: "Only while a machine is on." },
  { figure: `${IDLE_MINUTES} min`, title: "Idle machines switch off", text: "Billing stops, and the machine deletes itself." },
  { figure: `${MAX_HOURS} h`, title: "A hard stop", text: "No machine runs longer than that, whatever your agent does." },
  { figure: "Farm", title: "One render, many GPUs", text: "Frames split across the machines AWS has free." },
];

export function Stats() {
  const seconds = MEASURED.buildSeconds + MEASURED.previewSeconds;
  const cost = (seconds / 3600) * hourly(DEFAULT_GPU);
  return (
    <section className="section" aria-labelledby="stats-title">
      <div className="section-head">
        <h2 id="stats-title">Pay while it works.</h2>
      </div>
      <div className="stats">
        {stats.map((stat) => (
          <div className="stat" key={stat.title}>
            <p className="stat-figure">{stat.figure}</p>
            <h3>{stat.title}</h3>
            <p>{stat.text}</p>
          </div>
        ))}
      </div>
      <div className="measured">
        <div className="measured-copy">
          <p className="eyebrow">Measured November 24, 2026</p>
          <h3>One build and one look.</h3>
          <p>
            A Blender Python step, then an EEVEE preview, on a project machine that was already on: an {DEFAULT_GPU.gpu} in AWS us-east-1. A machine&apos;s first start takes about {MEASURED.firstStartMinutes} minutes.
          </p>
        </div>
        <div className="measured-figures">
          <p>
            <b>
              {MEASURED.buildSeconds}
              <small>s</small>
            </b>
            <span>Build step</span>
          </p>
          <p>
            <b>
              {MEASURED.previewSeconds}
              <small>s</small>
            </b>
            <span>Preview</span>
          </p>
          <p className="measured-cost">
            <b>{cost < 0.1 ? `$${cost.toFixed(2)}` : `$${cost.toFixed(1)}`}</b>
            <span>GPU time for both</span>
          </p>
        </div>
      </div>
    </section>
  );
}
