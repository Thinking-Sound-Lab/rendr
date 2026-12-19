import type { Metadata } from "next";

import { Block, Panel, PanelRow, Window } from "../../../components/blocks";
import { CopyButton } from "../../../components/copy-button";
import { BLENDER, IDLE_MINUTES, MAX_GPUS } from "../../../components/facts.ts";
import { GpuTable } from "../../../components/prices";
import { ProductPage } from "../../../components/product-page";
import { RenderPlayer } from "../../../components/render-player";
import { PAGES } from "../../../lib/pages.ts";
import { metadataFor } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("rendering");

const prompt = "Use Rendr to check my .blend file and estimate the cost of one preview frame. Wait for approval.";

/** What `rendr check` prints (core's formatCheck), for a scene that isn't ready. */
const checked = `$ rendr check scene.blend

Engine   Cycles, 128 samples
Frames   1–240 · 240 frames at 24 fps (0:10)
Output   1920×1080

Problems (1 must be fixed before rendering)
  ✗ Missing image "bark.png"`;

const checks = [
  ["Missing files", "Textures, fonts and other linked files that Blender can’t find."],
  ["No active camera", "A scene with nothing to render from, or an empty frame range."],
  ["Unbaked simulations", "Cloth, fluid and particles that would move differently on each machine."],
  ["Blender version", `A file saved in a newer Blender than the cloud’s ${BLENDER}.`],
  ["Sound that would be lost", "A video output with sound in the scene but no audio codec chosen."],
] as const;

const questions = [
  { q: "Is Rendr a Blender render farm?", a: `It does the same job. Frames are split between cloud GPUs, up to ${MAX_GPUS} at once on Studio, and come back to your computer. The difference is who runs it: you ask Claude or Codex, or use the rendr command, and there’s no website queue to fill in.` },
  { q: "Which render engines work?", a: "Cycles and EEVEE both render on the GPU. The scene keeps the engine, samples and output settings it was saved with." },
  { q: `Which Blender version does the cloud use?`, a: `Blender ${BLENDER}. Files from older versions open with a note that results can differ slightly. A file saved in a newer version has to be saved for ${BLENDER} first.` },
  { q: "Do my textures upload with the scene?", a: "Yes. Rendr packs linked textures and fonts into the upload, and sends image sequences, movie clips and simulation caches beside it." },
  { q: "Can one render use more than one GPU?", a: `Yes. The frames are split between machines: up to 2 at once on Pro and up to ${MAX_GPUS} on Studio. Short renders use fewer, since each machine takes a few minutes to start.` },
  { q: "Can it render Unreal Engine projects?", a: "Not yet. Rendr renders Blender scenes today, and Unreal Engine is coming soon. It isn’t part of any plan until then." },
  { q: "Do I get frames or a video?", a: "Whichever the scene is set to save. For a video, Rendr renders frames and joins them with the scene’s own encoding settings and sound." },
];

export default function Page() {
  return (
    <ProductPage page="rendering" sticker="gpu" title="Blender cloud rendering for AI agents"
      lede="Ask Claude or Codex to render your .blend file on cloud NVIDIA GPUs. It works like a render farm your agent can run: you see an estimate first, then get your frames or a video."
      actions={<><a className="btn btn-ink" href="/dashboard">Get started</a><a className="btn" href="#gpus">See GPU rates</a></>}
      visual={<RenderPlayer />}
      service="Blender cloud rendering" questions={questions}
      close={{ title: "Render your next scene in the cloud", text: "Ask your agent to check the file and time a few frames. You’ll know what the whole render should take before you approve it." }}>
      <Block id="steps" title="Check, test, then render" sticker="frames"
        lede="Ask Claude or Codex in plain language, or run the rendr command yourself. Nothing starts until you approve it."
        action={<CopyButton text="Copy a prompt" value={prompt} className="btn" />}>
        <div className="panels">
          <PanelRow>
            <Panel title="Check the scene" art={<Window title="Example check">{checked}</Window>}>
              Blender opens the file on your computer and lists what would break a cloud render. This part uses no credits.
            </Panel>
            <Panel title="See the estimate" art={<Window title="Plan only">$ rendr render scene.blend{"\n\n"}Nothing has been started. Add --yes to render.</Window>}>
              You get the frame count, the machines and a range for time and cost. Nothing starts without your yes.
            </Panel>
          </PanelRow>
          <PanelRow flip>
            <Panel title="Time four frames" art={<Window title="A short test">$ rendr render scene.blend --test --yes</Window>}>
              A test renders four frames from across the scene, which turns the estimate from a guess into a measurement.
            </Panel>
            <Panel title="Render it all" art={<Window title="The whole scene">$ rendr render scene.blend --yes</Window>}>
              Frames download as they finish, and each machine deletes itself when its share is done.
            </Panel>
          </PanelRow>
        </div>
      </Block>

      <Block id="checks" title="Problems it catches first" sticker="shield" lede="A missing texture is cheaper to find before the render than after it.">
        <ol className="points">{checks.map(([name, text]) => <li key={name}><h3>{name}</h3> <span>{text}</span></li>)}</ol>
      </Block>

      <Block id="gpus" title="Choose a GPU" sticker="gpu" lede={`Billed by the second from startup to shutdown. An idle GPU stops by itself after ${IDLE_MINUTES} minutes.`}
        action={<a className="btn btn-ink" href={PAGES.pricing.path}>Compare plans</a>}>
        <GpuTable />
      </Block>
    </ProductPage>
  );
}
