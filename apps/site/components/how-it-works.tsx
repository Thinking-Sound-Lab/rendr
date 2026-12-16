import { SectionHead } from "./section-head";

const steps = [
  ["Connect", "Add Rendr to Claude or Codex and sign in."],
  ["Pitch a story", "Give your agent a topic, style and runtime."],
  ["Direct the shots", "Review the script and preview the animation."],
  ["Export", "Get a vertical MP4 ready for YouTube Shorts."],
] as const;

export function HowItWorks() {
  return (
    <section className="section" id="how" aria-labelledby="how-title">
      <div className="wrap">
        <SectionHead id="how-title" sticker="steps" title="How it works" />
        <ol className="panel-row panel-row-flip steps" aria-label="Production stages">
          {steps.map(([title, description], index) => (
            <li className="panel step" key={title}>
              <div className="panel-inner">
                <div className="panel-body">
                  <p className="step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</p>
                  <h3>{title}</h3> <p className="panel-text">{description}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
