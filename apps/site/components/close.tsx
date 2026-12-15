import { CopyButton } from "./copy-button";
import { CHEAPEST } from "./facts";
import { hourly, usd } from "./prices";
import { STILLS } from "./renders";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

export function Close({ prompt }: { prompt: string }) {
  return (
    <section className="close" aria-labelledby="close-title">
      <div className="wrap close-grid">
        <div className="close-copy">
          <h2 id="close-title">
            Your next shot, <span className="spot">rendered in the cloud.</span>
          </h2>
          <p>{monthly ? "Monthly plans from $19." : `From ${usd(hourly(CHEAPEST))} an hour, billed by the second.`} Blender, the NVIDIA driver and CUDA are already installed, and your agent does the rest.</p>
          <div className="hero-actions">
            <a className="btn btn-light" href="/dashboard">
              Get started
            </a>
            <CopyButton value={prompt} text="Copy the agent prompt" className="btn btn-light" />
          </div>
        </div>
        <div className="close-art" aria-hidden="true">
          <img src={STILLS.tracksSmall} alt="" loading="lazy" decoding="async" />
        </div>
      </div>
    </section>
  );
}
