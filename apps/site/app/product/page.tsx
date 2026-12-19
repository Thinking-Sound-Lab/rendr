import type { Metadata } from "next";

import { Block, Panel, PanelRow, Still } from "../../components/blocks";
import { ProductPage } from "../../components/product-page";
import { GPU_RENDERS, SHORTS } from "../../components/renders.ts";
import { Safety } from "../../components/safety";
import { PAGES } from "../../lib/pages.ts";
import { metadataFor } from "../../lib/seo.ts";

export const metadata: Metadata = metadataFor("product");

const stages = [
  ["Script", "Your agent turns the idea into a script with a running time, and you edit it like any other text."],
  ["Storyboard", "Each shot gets a plan: what’s in frame, how the camera moves and what the narrator is saying."],
  ["Art", "Sets, props and characters are built as a real Blender scene, so every shot uses the same world."],
  ["Animation and camera", "Shots are animated and previewed one at a time. You see test frames before the full render."],
  ["Post-production", "Narration, music, effects and captions go on, and you get one finished MP4."],
] as const;

const roles = [
  ["You", "Choose the topic, read the script, look at previews, approve the spending and upload the video."],
  ["Your agent", "Writes, plans the shots and builds the scenes in Blender with Python. It runs on your own Claude or Codex account."],
  ["Rendr", "Supplies the Blender workspace, the NVIDIA GPUs, ElevenLabs audio and the production workflow the agent follows."],
] as const;

const questions = [
  { q: "What is Rendr?", a: "Rendr is a 3D animation studio that your AI agent runs, made for faceless YouTube channels. It gives Claude or Codex Blender, NVIDIA GPUs, a narrator, music and a film workflow, so you can ask for a finished video in plain language. It also renders .blend files you already have." },
  { q: "Is this AI video generation?", a: "No. Your agent builds an actual 3D scene in Blender and renders it frame by frame. Characters and sets stay the same from shot to shot, and you can change one thing without starting again." },
  { q: "Does Rendr work with Unreal Engine?", a: "Not yet. Rendr runs Blender today, and Unreal Engine is coming soon. It isn’t part of any plan until then." },
  { q: "What do I need to start?", a: "A Claude or Codex account, a Rendr plan and an idea. Blender is only needed on your computer if you want to render .blend files you already have there." },
  { q: "Who owns the films I make?", a: "Your work stays yours. The terms of service cover how Rendr stores and processes it." },
];

export default function Page() {
  return (
    <ProductPage page="product" sticker="board" title="A 3D animation studio your agent runs"
      lede="Rendr gives Claude or Codex Blender, a narrator, music and GPUs to render on. You bring a topic for your channel, and it brings back a finished 3D video."
      actions={<><a className="btn btn-ink" href="/dashboard">Get started</a><a className="btn" href={PAGES.pricing.path}>See pricing</a></>}
      service="Rendr, an AI 3D animation studio" questions={questions}
      close={{ title: "Put your agent to work", text: "Copy the MCP URL into Claude or Codex, sign in, and ask it to plan your first video. Planning starts no GPU." }}>
      <section className="wrap page-visual" aria-labelledby="uses">
        <h2 className="visually-hidden" id="uses">What Rendr does</h2>
        <div className="panels">
          <PanelRow>
            <Panel art={<Still tall src={SHORTS[2].poster} alt="A coin at the slot of a red vending machine, from The Coin Test" ink="/art/burst.svg" />} title={PAGES.faceless.name}
              href={PAGES.faceless.path} link="Make faceless videos in 3D">
              From a topic to a finished 3D video with narration, music and captions.
            </Panel>
            <Panel art={<Still src={GPU_RENDERS[0].poster} alt="A canyon megastructure rendered in Blender" ink="/art/canyon.webp" />} title={PAGES.rendering.name}
              href={PAGES.rendering.path} link="Render Blender scenes in the cloud">
              Send a .blend file, see the estimate, and get frames or a video back.
            </Panel>
          </PanelRow>
          <PanelRow flip>
            <Panel art={<Still src={GPU_RENDERS[1].poster} alt="A train platform at sunset rendered in Blender" ink="/art/station.webp" />} title={PAGES.mcp.name}
              href={PAGES.mcp.path} link="Connect the Blender MCP server">
              One URL gives your agent a Blender workspace it can build in from anywhere.
            </Panel>
            <Panel art={<p className="panel-figure">Coming<br />soon</p>} title="Unreal Engine">
              The same check, estimate and render, for Unreal Engine projects. It isn’t part of any plan yet.
            </Panel>
          </PanelRow>
        </div>
      </section>

      <Block id="workflow" title="From a topic to a finished video" sticker="film"
        lede="Your agent works through the same departments a small studio would, in order, and stops for your notes.">
        <ol className="points">
          {stages.map(([name, text]) => <li key={name}><h3>{name}</h3> <span>{text}</span></li>)}
        </ol>
      </Block>

      <Block id="roles" title="Who does what" sticker="pencil">
        <div className="price-panel">
          <table className="price-table roles-table">
            <tbody>{roles.map(([who, what]) => <tr key={who}><th scope="row">{who}</th><td>{what}</td></tr>)}</tbody>
          </table>
        </div>
      </Block>

      <Safety />
    </ProductPage>
  );
}
