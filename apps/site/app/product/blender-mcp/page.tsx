import type { Metadata } from "next";

import { AgentLogo } from "../../../components/app/agent-logo";
import { AddStep } from "../../../components/app/connect";
import { Demo } from "../../../components/app/demo";
import { film } from "../../../components/app/films.ts";
import css from "../../../components/app/page.module.css";
import { Table } from "../../../components/app/plan-cards";
import { ProductPage, ProductTop } from "../../../components/app/product-page";
import { ButtonLink, Cards, Part } from "../../../components/app/shell";
import shell from "../../../components/app/shell.module.css";
import { CopyButton } from "../../../components/copy-button";
import { BLENDER, IDLE_MINUTES, MEMORY } from "../../../components/facts.ts";
import { Mark } from "../../../components/mark";
import { WAYS } from "../../../lib/agents.ts";
import { metadataFor } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";

export const metadata: Metadata = metadataFor("mcp");

const tools = [
  { title: "Build scenes", text: "It writes Blender Python and runs it in your cloud project: models, materials, lights, cameras and animation." },
  { title: "Look at them", text: "It renders a preview frame, sees what’s wrong and fixes it before you spend time on a full render." },
  { title: "Render them", text: "It renders a range of frames or a video, then gives you a private link to download it." },
  { title: "Direct a film", text: "It takes a story through script, storyboard, art, animation and sound, one department at a time." },
  { title: "Add the sound", text: "It lists ElevenLabs voices and makes narration, music and effects on Rendr’s account." },
  { title: "Tidy up", text: `It stops the GPU when the work is done. If it forgets, the machine stops itself after ${IDLE_MINUTES} idle minutes.` },
];

const compare = [
  ["Where Blender runs", "On your computer, with Blender open", `On a cloud GPU, with Blender ${BLENDER} ready`],
  ["What you install", "Blender and an add-on", "Nothing. Add a URL and sign in"],
  ["Works best for", "Editing the scene you have open", "Building and rendering without using your computer"],
  ["Rendering", "Your own graphics card", `NVIDIA GPUs, from ${MEMORY.least} to ${MEMORY.most} GB of memory`],
  ["Cost", "Free, apart from your AI plan", "A monthly Rendr plan"],
] as const;

const questions = [
  { q: "What is a Blender MCP server?", a: "MCP, the Model Context Protocol, is how AI agents such as Claude and ChatGPT use outside tools. A Blender MCP server gives the agent tools for Blender, so it can build and render a scene when you ask." },
  { q: "Does Rendr’s server control the Blender on my computer?", a: "No. It works in Blender in the cloud, on a project in your Rendr account. To change a scene that’s open on your own screen, use a local Blender connector." },
  { q: "Which agents can connect?", a: "Claude, ChatGPT and Cursor, and other clients that support remote MCP servers over Streamable HTTP with browser sign-in. ChatGPT works on Business, Enterprise and Edu plans, which allow custom MCP servers." },
  { q: "Can I bring files into a cloud project?", a: "Yes. Your agent can upload small assets, up to 2 MiB each, straight into the project. For a whole .blend file with its textures, use the rendr command from your dashboard." },
  { q: "How do I disconnect an agent?", a: "Open Devices on your dashboard and sign it out. Its next request is refused." },
];

export default async function Page() {
  const url = `${await siteOrigin()}/mcp`;
  return (
    <ProductPage page="mcp" top={<ProductTop page="mcp" title="A Blender MCP server that runs in the cloud"
      lede="Connect Claude, ChatGPT or Cursor with one URL. Your agent can build scenes, look at previews and render on NVIDIA GPUs, even if Blender isn’t on your computer."
      actions={<><CopyButton value={url} text="Copy MCP URL" className={`${shell.button} ${shell.primary}`} /><ButtonLink href="#connect">How to connect</ButtonLink></>}
      visual={<Demo film={film("train")} title="Your agent" logo={<Mark size={17} />} prompt="Use Rendr to build a train platform at sunset, then send an express train through it."
        steps={["Scene built in Blender", "Preview frame checked", "Estimate approved"]} done="Your render is ready." />} />}
      service="Remote Blender MCP server" questions={questions}
      close={{ title: "Give your agent a Blender of its own", text: "Copy the URL, sign in once, and ask for a simple scene. Your agent shows you the estimate before it starts a GPU." }}>
      <Part id="connect" title="Connect your agent" lede="Add Rendr where your agent keeps its connectors. It sends you to Rendr to sign in the first time.">
        <ul className={css.agents}>
          {WAYS.map(({ id, name, logo }) => <li key={id}><h3><AgentLogo agent={logo} size={20} />{id === "terminal" ? "Claude, in a terminal" : name}</h3><AddStep way={id} url={url} /></li>)}
        </ul>
      </Part>
      <Part id="tools" title="What your agent can do" lede="You ask in plain language. The agent picks the tool, and asks you before anything that costs credits.">
        <Cards columns={3} items={tools} />
      </Part>
      <Part id="local-or-cloud" title="Local or cloud Blender MCP?" lede="Both are useful, and you can have both connected. Pick by where the scene lives and who should do the rendering."
        action={<ButtonLink href="/blog/blender-mcp-claude-setup">Read the setup guide</ButtonLink>}>
        <Table label="Local and cloud Blender MCP compared" head={["", "Local connector", "Rendr"]} rows={compare} />
      </Part>
    </ProductPage>
  );
}
