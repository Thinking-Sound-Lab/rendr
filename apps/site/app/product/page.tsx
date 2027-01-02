import type { Metadata } from "next";

import { Features, Points, Shot } from "../../components/app/page";
import { Table } from "../../components/app/plan-cards";
import { ProductPage, ProductTop } from "../../components/app/product-page";
import { ButtonLink, Cards, Part } from "../../components/app/shell";
import { IDLE_MINUTES, MAX_HOURS } from "../../components/facts.ts";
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
  ["Your agent", "Writes, plans the shots and builds the scenes in Blender with Python. It runs on your own Claude, ChatGPT or Cursor account."],
  ["Rendr", "Supplies the Blender workspace, the NVIDIA GPUs, ElevenLabs audio and the production workflow the agent follows."],
] as const;

const questions = [
  { q: "What is Rendr?", a: "Rendr is a library of skills for your AI agent: stickman stories, 3D films and video editing. For 3D, it gives Claude, ChatGPT or Cursor Blender, NVIDIA GPUs, a narrator, music and a film workflow, so you can ask for a finished video in plain language. It also renders .blend files you already have." },
  { q: "Is this AI video generation?", a: "No. Your agent builds an actual 3D scene in Blender and renders it frame by frame. Characters and sets stay the same from shot to shot, and you can change one thing without starting again." },
  { q: "Does Rendr work with Unreal Engine?", a: "Not yet. Rendr runs Blender today, and Unreal Engine is coming soon. It isn’t part of any plan until then." },
  { q: "What do I need to start?", a: "An account with Claude, ChatGPT or Cursor, a Rendr plan and an idea. Blender is only needed on your computer if you want to render .blend files you already have there." },
  { q: "Who owns the films I make?", a: "Your work stays yours. The terms of service cover how Rendr stores and processes it." },
];

/** How rendr keeps spending in hand. */
const budget = [
  { title: "It asks before it spends", text: "Rendr tells your agent to show you the estimate and wait for your yes before it starts a GPU or makes paid audio." },
  { title: "It switches itself off", text: `A GPU stops after ${IDLE_MINUTES} minutes with nothing to do, and after ${MAX_HOURS} hours at most.` },
  { title: "It can’t overspend", text: "There are no automatic overages. Machines switch off when your monthly credits run out." },
  { title: "Your files stay yours", text: "Each account’s files live in their own folder, and a machine can reach only its own account’s." },
];

export default function Page() {
  return (
    <ProductPage page="product" service="Rendr, an AI 3D animation studio" questions={questions}
      close={{ title: "Put your agent to work", text: "Connect Rendr to your agent, sign in, and ask it to plan your first video. Planning starts no GPU." }}
      top={<ProductTop page="product" title="A 3D animation studio your agent runs"
        lede="Rendr gives Claude, ChatGPT or Cursor a Blender to work in, a narrator, music and GPUs to render on. You bring a topic for your channel, and it brings back a finished 3D video."
        actions={<><ButtonLink main href="/dashboard">Get started</ButtonLink><ButtonLink href={PAGES.pricing.path}>See pricing</ButtonLink></>}
        visual={<>
        <h2 className="visually-hidden">What Rendr does</h2>
        <Features items={[
          { title: PAGES.skill.name, href: PAGES.skill.path, art: <Shot name="coin-test" alt="A coin rolling through a vending machine, from The Coin Test" />, text: "No plan? Teach your agent to make 3D videos with the Blender on your own computer." },
          { title: PAGES.faceless.name, href: PAGES.faceless.path, art: <Shot name="daily-pizza" alt="A man at a red door with a stack of pizza boxes, from The Daily Pizza" />, text: "From a topic to a finished 3D video with narration, music and captions." },
          { title: PAGES.rendering.name, href: PAGES.rendering.path, art: <Shot name="canyon" alt="A canyon megastructure rendered in Blender" />, text: "Send a .blend file, see the estimate, and get frames or a video back." },
          { title: PAGES.mcp.name, href: PAGES.mcp.path, art: <Shot name="train" alt="A train platform at sunset rendered in Blender" />, text: "One URL gives your agent a Blender workspace it can build in from anywhere." },
        ]} />
      </>} />}>
      <Part id="workflow" title="From a topic to a finished video" lede="Your agent works through the same departments a small studio would, in order, and stops for your notes.">
        <Points items={stages} />
      </Part>
      <Part id="roles" title="Who does what"><Table label="Who does what" rows={roles} /></Part>
      <Part id="budget" title="You control the budget"><Cards items={budget} /></Part>
    </ProductPage>
  );
}
