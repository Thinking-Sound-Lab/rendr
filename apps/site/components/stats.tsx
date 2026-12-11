import { CHEAPEST, IDLE_MINUTES, MAX_GPUS, MAX_HOURS, MEASURED, sessionUsd } from "./facts";
import { DEFAULT_GPU, hourly } from "./prices";
import { SectionHead } from "./section-head";

const stats = [
  { figure: "$0", title: "When it's off", text: "Billed by the second while a machine is on. Nothing after." },
  { figure: `${IDLE_MINUTES} min`, title: "Idle machines switch off", text: "Billing stops, and the machine deletes itself." },
  { figure: `${MAX_HOURS} h`, title: "A hard stop", text: `rendr switches off any machine after ${MAX_HOURS} hours, whatever your agent does.` },
  { figure: `×${MAX_GPUS}`, title: "GPUs per render", text: `A render splits its frames across up to ${MAX_GPUS} GPUs.` },
];

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function Stats() {
  const seconds = MEASURED.buildSeconds + MEASURED.previewSeconds;
  const work = (seconds / 3600) * hourly(DEFAULT_GPU);
  const big = DEFAULT_GPU.gpu.replace(/ Blackwell$/, "");
  return (
    <section className="section" aria-labelledby="stats-title">
      <div className="wrap">
        <SectionHead id="stats-title" sticker="clock" title="Pay only while it's on." />
        <div className="panel-row">
          {stats.map((stat) => (
            <article className="panel stat" key={stat.title}>
              <div className="panel-inner">
                <div className="panel-body">
                  <p className="stat-figure">{stat.figure}</p> <h3>{stat.title}</h3> <p className="panel-text">{stat.text}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="measured">
          <div className="measured-copy">
            <p className="kicker">Measured November 24, 2026</p>
            <h3>One build and one look.</h3>
            <p>
              A Blender Python step, then an EEVEE preview, on a project machine that was already on: an {DEFAULT_GPU.gpu} in AWS us-east-1. A machine&apos;s first start takes about {MEASURED.firstStartMinutes} minutes, and that&apos;s billed too.
            </p>
            <p className="measured-session">
              Started, used and stopped: about {money(sessionUsd(DEFAULT_GPU, { idle: false }))} on the {big}, {money(sessionUsd(CHEAPEST, { idle: false }))} on an {CHEAPEST.gpu}. Left to switch itself off after {IDLE_MINUTES} idle minutes:{" "}
              {money(sessionUsd(DEFAULT_GPU, { idle: true }))} and {money(sessionUsd(CHEAPEST, { idle: true }))}.
            </p>
          </div>
          <div className="measured-figures">
            <p>
              <b>
                {MEASURED.buildSeconds}
                <small>s</small>
              </b>{" "}
              <span>Build step</span>
            </p>
            <p>
              <b>
                {MEASURED.previewSeconds}
                <small>s</small>
              </b>{" "}
              <span>Preview</span>
            </p>
            <p className="measured-cost">
              <b>{work < 0.1 ? money(work) : `$${work.toFixed(1)}`}</b> <span>GPU time for the two steps</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
