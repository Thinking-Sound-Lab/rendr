import { CopyButton } from "./copy-button";
import { HeroVideo } from "./hero-video";
import { DEFAULT_GPU, DRAFT_GPU, hourly, usd } from "./prices";
import { HERO_VIDEO } from "./renders";

export function Hero({ prompt }: { prompt: string }) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <HeroVideo />
      <div className="hero-shade" aria-hidden="true" />
      <div className="wrap">
        <p className="eyebrow">Cloud GPUs</p>
        <h1 id="hero-title">
          Cloud GPUs your agent can run.
          <span className="glow-text"> Paid by the second.</span>
        </h1>
      </div>
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="hero-lede">Your agent starts an NVIDIA GPU in the cloud, does the work there, and switches it off. Blender is ready on every machine today. Open-source models come next.</p>
          <div className="hero-actions">
            <a className="pill pill-light" href="/dashboard">
              Get started
            </a>
            <CopyButton value={prompt} text="Copy the agent prompt" className="pill pill-ghost" />
          </div>
          <p className="hero-works">
            <span>Works with</span>
            <span className="chip">Claude</span>
            <span className="chip">Codex</span>
            <span className="chip">Cursor</span>
            <span className="chip">any agent with a terminal</span>
          </p>
        </div>
        <div className="hero-side">
          <aside className="rate-card" aria-label="Prices">
            <p className="rate-kicker">From</p>
            <p className="rate-figure">
              <b>{usd(hourly(DRAFT_GPU))}</b>
              <span>an hour, billed by the second</span>
            </p>
            <dl className="rate-rows">
              <div>
                <dt>
                  Light jobs <span>{DRAFT_GPU.gpu}, {DRAFT_GPU.gpuMemoryGb} GB</span>
                </dt>
                <dd>{usd(hourly(DRAFT_GPU))}/h</dd>
              </div>
              <div>
                <dt>
                  Heavy jobs <span>{DEFAULT_GPU.gpu}, {DEFAULT_GPU.gpuMemoryGb} GB</span>
                </dt>
                <dd>{usd(hourly(DEFAULT_GPU))}/h</dd>
              </div>
            </dl>
            <a className="arrow-link" href="#pricing">
              Every GPU
            </a>
          </aside>
          <p className="hero-caption">
            <b>{HERO_VIDEO.caption.title}</b> {HERO_VIDEO.caption.text}
          </p>
        </div>
      </div>
    </section>
  );
}
