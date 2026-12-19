import type { Metadata } from "next";

import { Block, Panel, PanelRow, Window } from "../../../components/blocks";
import { CopyButton } from "../../../components/copy-button";
import { BLENDER, IDLE_MINUTES } from "../../../components/facts.ts";
import { ProductPage } from "../../../components/product-page";
import { metadataFor } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";

export const metadata: Metadata = metadataFor("mcp");

const compare = [
  ["Where Blender runs", "On your computer, with Blender open", `On a cloud GPU, with Blender ${BLENDER} ready`],
  ["What you install", "Blender and an add-on", "Nothing. Add a URL and sign in"],
  ["Works best for", "Editing the scene you have open", "Building and rendering without using your computer"],
  ["Rendering", "Your own graphics card", "NVIDIA GPUs, from 24 to 96 GB of memory"],
  ["Cost", "Free, apart from your AI plan", "A monthly Rendr plan"],
] as const;

const questions = [
  { q: "What is a Blender MCP server?", a: "MCP, the Model Context Protocol, is how AI agents such as Claude and Codex use outside tools. A Blender MCP server gives the agent tools for Blender, so it can build and render a scene when you ask." },
  { q: "Does Rendr’s server control the Blender on my computer?", a: "No. It works in Blender in the cloud, on a project in your Rendr account. To change a scene that’s open on your own screen, use a local Blender connector." },
  { q: "Which agents can connect?", a: "Claude and Codex, and other clients that support remote MCP servers over Streamable HTTP with browser sign-in." },
  { q: "Can I bring files into a cloud project?", a: "Yes. Your agent can upload small assets, up to 2 MiB each, straight into the project. For a whole .blend file with its textures, use the rendr command from your dashboard." },
  { q: "How do I disconnect an agent?", a: "Open Devices on your dashboard and sign it out. Its next request is refused." },
];

export default async function Page() {
  const url = `${await siteOrigin()}/mcp`;
  const claude = `claude mcp add --transport http rendr ${url}`;
  const codex = `codex mcp add rendr --url ${url}\ncodex mcp login rendr`;
  return (
    <ProductPage page="mcp" sticker="plug" title="A Blender MCP server that runs in the cloud"
      lede="Connect Claude or Codex with one URL. Your agent can build scenes, look at previews and render on NVIDIA GPUs, even if Blender isn’t on your computer."
      actions={<><CopyButton value={url} text="Copy MCP URL" className="btn btn-ink" /><a className="btn" href="#connect">How to connect</a></>}
      visual={<div className="setup-grid" id="connect">
        <Window title="Claude, in a terminal" foot={<CopyButton value={claude} text="Copy command" className="btn btn-small" />}>{claude}{"\n\n"}<i>Then type /mcp in Claude and sign in.</i></Window>
        <Window title="Codex, in a terminal" foot={<CopyButton value={codex} text="Copy commands" className="btn btn-small" />}>{codex}</Window>
      </div>}
      service="Remote Blender MCP server" questions={questions}
      close={{ title: "Give your agent a Blender of its own", text: "Copy the URL, sign in once, and ask for a simple scene. Your agent shows you the estimate before it starts a GPU." }}>
      <Block id="tools" title="What your agent can do" sticker="pencil" lede="You ask in plain language. The agent picks the tool, and asks you before anything that costs credits.">
        <div className="panels">
          <PanelRow>
            <Panel title="Build scenes">It writes Blender Python and runs it in your cloud project: models, materials, lights, cameras and animation.</Panel>
            <Panel title="Look at them">It renders a preview frame, sees what’s wrong and fixes it before you spend time on a full render.</Panel>
            <Panel title="Render them">It renders a range of frames or a video, then gives you a private link to download it.</Panel>
          </PanelRow>
          <PanelRow flip>
            <Panel title="Direct a film">It takes a story through script, storyboard, art, animation and sound, one department at a time.</Panel>
            <Panel title="Add the sound">It lists ElevenLabs voices and makes narration, music and effects on Rendr’s account.</Panel>
            <Panel title="Tidy up">It stops the GPU when the work is done. If it forgets, the machine stops itself after {IDLE_MINUTES} idle minutes.</Panel>
          </PanelRow>
        </div>
      </Block>

      <Block id="local-or-cloud" title="Local or cloud Blender MCP?" sticker="gpu"
        lede="Both are useful, and you can have both connected. Pick by where the scene lives and who should do the rendering."
        action={<a className="btn" href="/blog/blender-mcp-claude-setup">Read the setup guide</a>}>
        <div className="price-panel table-scroll" tabIndex={0} role="region" aria-label="Local and cloud Blender MCP compared">
          <table className="price-table compare-table">
            <thead><tr><th scope="col"><span className="visually-hidden">Compare</span></th><th scope="col">Local connector</th><th scope="col">Rendr</th></tr></thead>
            <tbody>{compare.map(([label, local, cloud]) => <tr key={label}><th scope="row">{label}</th><td>{local}</td><td>{cloud}</td></tr>)}</tbody>
          </table>
        </div>
      </Block>
    </ProductPage>
  );
}
