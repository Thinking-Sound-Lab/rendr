import type { ReactNode } from "react";
import { CLOUD_BLENDER } from "@rendr/core/catalog";
import { STILLS } from "./renders";

export const BLENDER = Object.keys(CLOUD_BLENDER).at(-1) ?? "5.2";

function Card({
  kicker,
  title,
  children,
  image,
  wide = false,
  soon = false,
  className,
}: {
  kicker: string;
  title: string;
  children?: ReactNode;
  /** A still from a render made on rendr, behind the card's top. */
  image?: { src: string; label: string };
  wide?: boolean;
  soon?: boolean;
  className?: string;
}) {
  return (
    <article className={["card", wide ? "card-wide" : "", className ?? ""].filter(Boolean).join(" ")}>
      {image ? (
        <div className="card-art">
          <img src={image.src} alt="" loading="lazy" decoding="async" />
          <span className="card-art-label">{image.label}</span>
        </div>
      ) : null}
      <div className="card-body">
        <p className="eyebrow">
          {kicker}
          {soon ? <span className="soon">Coming soon</span> : null}
        </p>
        <h3>{title}</h3>
        {children}
      </div>
    </article>
  );
}

/** What open-source model work will look like once the image has PyTorch (see GPU_TASKS_ON_IMAGE in @rendr/core). */
const modelKinds = ["Image generation", "Video generation", "Speech to text", "Language models", "LoRA training"];

export function Features() {
  return (
    <section className="section" id="product" aria-labelledby="product-title">
      <div className="section-head">
        <h2 id="product-title">An NVIDIA GPU, set up and waiting.</h2>
        <p className="section-lede">Every machine starts from rendr&apos;s image with the NVIDIA driver and CUDA installed, runs your agent&apos;s work, and switches off when it&apos;s done.</p>
      </div>
      <div className="card-grid">
        <Card wide kicker="Blender" title="Build, preview and render scenes." image={{ src: STILLS.passing, label: "Rendered on rendr" }}>
          <p className="card-text">Your agent writes the scene as Blender Python, checks GPU previews in Cycles or EEVEE, and renders the frames. Ready today.</p>
        </Card>
        <Card wide soon kicker="Open-source models" title="Run models on the same GPUs." className="card-models">
          <ul className="model-kinds" aria-label="Planned">
            {modelKinds.map((kind) => (
              <li key={kind}>{kind}</li>
            ))}
          </ul>
          <p className="card-text">PyTorch on CUDA, for models from Hugging Face and LoRAs of your own style. Not on the machines yet.</p>
        </Card>
        <Card kicker="Many GPUs" title="Split a job across machines.">
          <p className="card-text">A render starts as many machines as AWS has free and shares the frames among them.</p>
        </Card>
        <Card kicker="On every machine" title="Installed and ready.">
          <ul className="chips" aria-label="Installed">
            <li className="chip">NVIDIA driver</li>
            <li className="chip">CUDA</li>
            <li className="chip">Python</li>
            <li className="chip">Blender {BLENDER}</li>
            <li className="chip chip-soon">PyTorch, soon</li>
          </ul>
        </Card>
        <Card kicker="Your files" title="Send files up, get results back.">
          <p className="card-text">Upload what a job needs, like a .blend and its textures. Frames and videos download when they&apos;re done.</p>
        </Card>
      </div>
    </section>
  );
}
