import type { Metadata } from "next";

import { FilmGrid } from "../../../components/app/film-grid";
import { FILMS } from "../../../components/app/films.ts";
import { GpuHero } from "../../../components/app/gpu-hero";
import { GpuRates } from "../../../components/app/plan-cards";
import { AppShell, ButtonLink, Cards, Part, Questions } from "../../../components/app/shell";
import { CopyButton } from "../../../components/copy-button";
import { BLENDER, IDLE_MINUTES, MAX_GPUS } from "../../../components/facts.ts";
import { PAGES } from "../../../lib/pages.ts";
import { faqNode, jsonLd, metadataFor, serviceNode } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";
import shell from "../../../components/app/shell.module.css";

/** The GPU section of the app pages. It keeps the address it had among the product pages, which search engines know. */
export const metadata: Metadata = metadataFor("rendering");

const prompt = "Use Rendr to check my .blend file and estimate the cost of one preview frame. Wait for approval.";

const steps = [
  { title: "Check the scene", code: "rendr check scene.blend", text: "Blender opens the file on your computer and lists what would break a cloud render. This part uses no credits." },
  { title: "See the estimate", code: "rendr render scene.blend", text: "You get the frame count, the machines and a range for time and cost. Nothing starts without your yes." },
  { title: "Time four frames", code: "rendr render scene.blend --test --yes", text: "A test renders four frames from across the scene, which turns the estimate from a guess into a measurement." },
  { title: "Render it all", code: "rendr render scene.blend --yes", text: "Frames download as they finish, and each machine deletes itself when its share is done." },
] as const;

const checks = [
  ["Missing files", "Textures, fonts and other linked files that Blender can’t find."],
  ["No active camera", "A scene with nothing to render from, or an empty frame range."],
  ["Unbaked simulations", "Cloth, fluid and particles that would move differently on each machine."],
  ["Blender version", `A file saved in a newer Blender than the cloud’s ${BLENDER}.`],
  ["Lost sound", "A video output with sound in the scene but no audio codec chosen."],
] as const;

const questions = [
  { q: "Is Rendr a Blender render farm?", a: `It does the same job. Frames are split between cloud GPUs, up to ${MAX_GPUS} at once on Studio, and come back to your computer. The difference is who runs it: you ask your AI agent, or use the rendr command, and there’s no website queue to fill in.` },
  { q: "Which render engines work?", a: "Cycles and EEVEE both render on the GPU. The scene keeps the engine, samples and output settings it was saved with." },
  { q: `Which Blender version does the cloud use?`, a: `Blender ${BLENDER}. Files from older versions open with a note that results can differ slightly. A file saved in a newer version has to be saved for ${BLENDER} first.` },
  { q: "Do my textures upload with the scene?", a: "Yes. Rendr packs linked textures and fonts into the upload, and sends image sequences, movie clips and simulation caches beside it." },
  { q: "Can one render use more than one GPU?", a: `Yes. The frames are split between machines: up to 2 at once on Pro and up to ${MAX_GPUS} on Studio. Short renders use fewer, since each machine takes a few minutes to start.` },
  { q: "Can it render Unreal Engine projects?", a: "Not yet. Rendr renders Blender scenes today, and Unreal Engine is coming soon. It isn’t part of any plan until then." },
  { q: "Do I get frames or a video?", a: "Whichever the scene is set to save. For a video, Rendr renders frames and joins them with the scene’s own encoding settings and sound." },
];

export default async function Page() {
  const origin = await siteOrigin();
  const page = PAGES.rendering;
  return (
    <AppShell current="gpu" jsonLd={jsonLd(origin, [
      serviceNode(origin, { name: "Blender cloud rendering", type: page.name, description: page.description, path: page.path }),
      faqNode(questions),
    ])}>
      <GpuHero actions={<><ButtonLink main href="/dashboard">Get started</ButtonLink><ButtonLink href="#gpus">See GPU rates</ButtonLink></>}>
        Ask your AI agent to render your .blend file on cloud NVIDIA GPUs. It works like a render farm your agent can
        run: you see an estimate first, then get your frames or a video.
      </GpuHero>

      <Part id="gpus" title="Choose a GPU" lede={`Billed by the second from startup to shutdown. An idle GPU stops by itself after ${IDLE_MINUTES} minutes.`}
        action={<ButtonLink href={PAGES.pricing.path}>Compare plans</ButtonLink>}>
        <GpuRates />
      </Part>
      <Part id="steps" title="Check, test, then render" lede="Ask your agent in plain language, or run the rendr command yourself. Nothing starts until you approve it."
        action={<CopyButton text="Copy a prompt" value={prompt} className={shell.button} />}>
        <Cards items={steps} />
      </Part>
      <Part id="scenes" title="Rendered on these GPUs" lede="Blender scenes rendered on Rendr. Open one to watch it in full.">
        <FilmGrid films={FILMS.filter(item => item.wide)} />
      </Part>
      <Part id="checks" title="Problems it catches first" lede="A missing texture is cheaper to find before the render than after it.">
        <Cards items={checks.map(([title, text]) => ({ title, text }))} />
      </Part>
      <Questions questions={questions} />
    </AppShell>
  );
}
