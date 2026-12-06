import { CopyButton } from "./copy-button";
import { DRAFT_GPU, hourly, usd } from "./prices";
import { STILLS } from "./renders";

export function Close({ prompt }: { prompt: string }) {
  return (
    <section className="close" aria-labelledby="close-title">
      <div className="close-art" aria-hidden="true">
        <img src={STILLS.tracks} alt="" loading="lazy" decoding="async" />
      </div>
      <div className="close-shade" aria-hidden="true" />
      <div className="wrap close-copy">
        <h2 id="close-title">
          Cloud GPUs your agent can run.
          <span className="glow-text"> Paid by the second.</span>
        </h2>
        <p>From {usd(hourly(DRAFT_GPU))} an hour. The NVIDIA driver, CUDA and Blender are already installed.</p>
        <div className="hero-actions">
          <a className="pill pill-light" href="/dashboard">
            Get started
          </a>
          <CopyButton value={prompt} text="Copy the agent prompt" className="pill pill-ghost" />
        </div>
      </div>
    </section>
  );
}
