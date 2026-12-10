import type { CSSProperties, ReactNode } from "react";
import { BLENDER, MAX_GPUS } from "./facts";
import { STILLS } from "./renders";
import { SectionHead } from "./section-head";

/** A comic panel: art on top (a render made on rendr, or a piece of the product), a title and words below. */
function Panel({ title, art, soon = false, children }: { title: string; art: ReactNode; soon?: boolean; children: ReactNode }) {
  return (
    <article className="panel">
      <div className="panel-inner">
        <div className="panel-art">{art}</div>
        <div className="panel-body">
          <h3>
            {title}
            {soon ? (
              <>
                {" "}
                <span className="soon">Coming soon</span>
              </>
            ) : null}
          </h3>{" "}
          <p className="panel-text">{children}</p>
        </div>
      </div>
    </article>
  );
}

/** What open-source model work will look like once the image has PyTorch (see GPU_TASKS_ON_IMAGE in @rendr/core). */
const modelKinds = ["Image generation", "Video generation", "Speech to text", "Language models", "LoRA training"];

/** How a render shares its frames among the machines it got: an illustration, not a measurement. */
const machines = [
  { name: "L40S · 1", frames: "1–80", fill: "100%" },
  { name: "L40S · 2", frames: "81–160", fill: "82%" },
  { name: "L40S · 3", frames: "161–240", fill: "64%" },
];

export function Features() {
  return (
    <section className="section" id="product" aria-labelledby="product-title">
      <div className="wrap">
        <SectionHead
          id="product-title"
          sticker="gpu"
          title="Blender on an NVIDIA GPU, set up and waiting."
          lede={`Every machine starts from rendr's image with Blender ${BLENDER}, the NVIDIA driver and CUDA installed, runs your agent's work, and switches off when it's done.`}
          action={
            <a className="btn btn-ink" href="/dashboard">
              Get started
            </a>
          }
        />
        <div className="panels">
          <div className="panel-row panel-row-wide">
            <Panel
              title="Build, preview and render"
              art={
                <>
                  <img
                    src={STILLS.passing}
                    alt="A commuter train speeding past a Japanese station platform at sunset, rendered in Blender on rendr"
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="tag">Rendered on rendr</span>
                </>
              }
            >
              Your agent writes the scene as Blender Python, checks GPU previews in Cycles or EEVEE, and renders the frames. Ready today.
            </Panel>
            <Panel
              soon
              title="Run open-source models"
              art={
                <div className="mock">
                  <p className="mock-title">
                    Models <span>on the same GPUs</span>
                  </p>
                  <ul className="mock-list" aria-label="Planned">
                    {modelKinds.map((kind) => (
                      <li key={kind}>
                        {kind} <span className="badge">Soon</span>
                      </li>
                    ))}
                  </ul>
                </div>
              }
            >
              PyTorch on CUDA, for models from Hugging Face and LoRAs of your own style. Not on the machines yet.
            </Panel>
          </div>
          <div className="panel-row panel-row-flip">
            <Panel
              title="Split a job"
              art={
                <div className="mock" aria-hidden="true">
                  <p className="mock-title">
                    Render <span>240 frames</span>
                  </p>
                  <ul className="mock-list mock-bars">
                    {machines.map((machine) => (
                      <li key={machine.name}>
                        {machine.name}
                        <i style={{ "--fill": machine.fill } as CSSProperties} />
                        <em>{machine.frames}</em>
                      </li>
                    ))}
                  </ul>
                </div>
              }
            >
              {`A render starts as many machines as AWS has free, up to ${MAX_GPUS} GPUs at once, and shares the frames among them.`}
            </Panel>
            <Panel
              title="Installed and ready"
              art={
                <ul className="chips" aria-label="Installed">
                  <li className="chip">NVIDIA driver</li>
                  <li className="chip">CUDA</li>
                  <li className="chip">Python</li>
                  <li className="chip">Blender {BLENDER}</li>
                  <li className="chip chip-soon">PyTorch, soon</li>
                </ul>
              }
            >
              Every machine starts from the same image, so nothing installs while you pay.
            </Panel>
            <Panel
              title="Files up, results back"
              art={
                <div className="mock" aria-hidden="true">
                  <ul className="mock-list mock-files">
                    <li>
                      <span>
                        <i className="arrow-up">↑</i>scene.blend
                      </span>
                      <em>uploaded</em>
                    </li>
                    <li>
                      <span>
                        <i className="arrow-up">↑</i>textures/
                      </span>
                      <em>uploaded</em>
                    </li>
                    <li>
                      <span>
                        <i className="arrow-down">↓</i>frames/
                      </span>
                      <em>downloaded</em>
                    </li>
                    <li>
                      <span>
                        <i className="arrow-down">↓</i>station.mp4
                      </span>
                      <em>downloaded</em>
                    </li>
                  </ul>
                </div>
              }
            >
              Upload what a job needs, like a .blend and its textures. Frames and videos download when they&apos;re done.
            </Panel>
          </div>
        </div>
      </div>
    </section>
  );
}
