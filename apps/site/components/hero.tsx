import { preload } from "react-dom";
import { CopyButton } from "./copy-button";
import { CHEAPEST } from "./facts";
import { HeroVideo } from "./hero-video";
import { DEFAULT_GPU, DRAFT_GPU, hourly, usd } from "./prices";
import { HERO_VIDEO } from "./renders";

const monthly = process.env.RENDR_SUBSCRIPTIONS === "on";

export function Hero({ prompt }: { prompt: string }) {
  // The poster is the first thing drawn big: fetch it before the video player asks.
  preload(HERO_VIDEO.poster, { as: "image", fetchPriority: "high" });
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap">
        <h1 id="hero-title">
          Blender on cloud GPUs, run by your agent. <span className="spot">{monthly ? "From $19 a month." : "Paid by the second."}</span>
        </h1>
        <div className="hero-row">
          <div>
            <p className="hero-lede">
              Ask Claude, Codex or Cursor for a shot. It builds the scene in Blender on an NVIDIA GPU in the cloud, shows you previews, renders the frames and switches the GPU off. Open-source models come next.
            </p>
            <a className="arrow-link hero-how" href="#how">
              See how it works
            </a>
          </div>
          <div className="hero-actions">
            <a className="btn btn-ink" href="/dashboard">
              Get started
            </a>
            <CopyButton value={prompt} text="Copy the agent prompt" className="btn" />
          </div>
        </div>
        <ul className="works" aria-label="Works with">
          <li>Works with</li>
          <li>Claude</li>
          <li>Codex</li>
          <li>Cursor</li>
          <li>Any agent with a terminal</li>
        </ul>
        <div className="hero-stage">
          <div className="hero-frame">
            <HeroVideo />
          </div>
          <p className="narration">
            <b>{HERO_VIDEO.caption.title}</b> {HERO_VIDEO.caption.text}
          </p>
          <aside className="rate-card" aria-label="Prices">
            <p className="rate-kicker">From</p>
            <p className="rate-figure">
              <b>{monthly ? "$19" : usd(hourly(CHEAPEST))}</b> <span>{monthly ? "a month for 400 credits" : "an hour, billed by the second"}</span>
            </p>
            <dl className="rate-rows">
              <div>
                <dt>
                  Light jobs <span>{DRAFT_GPU.gpu}, {DRAFT_GPU.gpuMemoryGb} GB</span>
                </dt>{" "}
                <dd>{monthly ? "60 credits" : usd(hourly(DRAFT_GPU))}/h</dd>
              </div>
              <div>
                <dt>
                  {monthly ? "Studio" : "Heavy jobs"} <span>{DEFAULT_GPU.gpu.replace(/ Blackwell$/, "")}, {DEFAULT_GPU.gpuMemoryGb} GB</span>
                </dt>{" "}
                <dd>{monthly ? "255 credits" : usd(hourly(DEFAULT_GPU))}/h</dd>
              </div>
            </dl>
            <a className="arrow-link" href="#pricing">
              Every GPU
            </a>
          </aside>
        </div>
      </div>
    </section>
  );
}
