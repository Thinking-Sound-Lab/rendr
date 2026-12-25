import type { Metadata } from "next";

import { Block } from "../../../components/blocks";
import { CopyButton } from "../../../components/copy-button";
import { FilmReel } from "../../../components/film";
import { ProductPage } from "../../../components/product-page";
import { BUY_SKILL } from "../../../lib/onboarding.ts";
import { PAGES, shareImage } from "../../../lib/pages.ts";
import { skillPrompt } from "../../../lib/prompt.ts";
import { metadataFor, productNode } from "../../../lib/seo.ts";
import { SKILL_CENTS, SKILL_PRICE } from "../../../lib/skill-price.ts";
import { FIRST_IDEA, InstallSkill } from "./install";

export const metadata: Metadata = metadataFor("skill");

const included = [
  ["Two skills", "rendr-3d-animation makes any 3D animation, from a story to a product shot. stickman makes one kind of Short, and you start it by typing /stickman."],
  ["A director’s workflow", "Script, storyboard, art, animation, sound and edit, in order. Your agent shows you the script and previews before it renders."],
  ["Craft guides", "How to open a story, frame a shot, time a movement, source props, build people and mix sound, written for an agent to follow."],
  ["A Shorts script library", "Notes on what makes popular story and explainer Shorts work, so your agent has more to go on than a blank page."],
  ["A story Short format", "With stickman, one strange act and its hidden reason, told in about a minute by flat ink-drawn people in a lit 3D world. It comes with the character kit, scene timer and checks."],
  ["Blender and video scripts", "Tools that build and render the scene, make camera moves, time your voice recording to the picture and check the final file."],
] as const;

const compare = [
  ["Voiceover", "You record it", "Rendr generates it"],
  ["Building and rendering", "Blender on your computer", "NVIDIA GPUs in the cloud"],
  ["Music and sound effects", "Your own files", "Rendr generates them"],
  ["While it renders", "Your computer is busy", "Your computer is free"],
  ["Updates and new skills", "None. You keep the version you buy", "Included while you have a plan"],
  ["Cost", `Nothing after the ${SKILL_PRICE}`, "A monthly Rendr plan"],
] as const;

const ideas = [
  ["Christmas", FIRST_IDEA],
  ["Explainer", "Show how a music box plays its tune, from inside the box, in 20 seconds."],
  ["Product", "Make a 10-second product shot of a ceramic mug, with steam and soft morning light."],
] as const;

const questions = [
  { q: "Is this a subscription?", a: `No. You pay ${SKILL_PRICE} once, plus tax where it applies, and keep the skill. A Rendr plan is separate, and you only need one if you choose Rendr’s voiceover or cloud GPUs.` },
  { q: "Do I get updates?", a: "No. You get the skill as it is on the day you buy it, and it’s yours to keep. Updates and any new skills we add come with a Rendr plan." },
  { q: "I have a Rendr plan. Should I buy this?", a: "No. Your plan already includes both skills, with your own Blender and voice as options, and their updates." },
  { q: "Which AI agents does it work with?", a: "Claude and Codex, and other agents that load SKILL.md files. To build on your computer, the agent must be able to run commands there, as Claude does in a terminal or its desktop app, and as Codex does. You bring your own account." },
  { q: "Does it work with ChatGPT?", a: "Yes, through Codex, which you can sign in to with your ChatGPT account. A chat in the browser can’t open Blender on your computer." },
  { q: "What do I need on my computer?", a: "Blender, Python 3 and FFmpeg. All three are free. The stickman skill needs Blender 5 or newer and a few free Python packages. Your agent checks for them before it starts and asks before it installs anything." },
  { q: "Do I need to know Blender?", a: "No. Your agent writes the Blender scripts and runs them. It helps to look closely at the previews and say what you’d change." },
  { q: "How long does a video take to render?", a: "It depends on the scene and your graphics card, from minutes to many hours. Your agent times one frame and tells you before the full render. Start with 10 to 15 seconds." },
  { q: "How do I get the file?", a: "Sign in with Google, choose the skill beside the monthly plans and pay. Dodo Payments, who take the payment, then email a download link to the address you signed in with. It’s one zip file with both skills." },
  { q: "Can I sell the videos I make?", a: "Yes. Your videos are yours, including paid and client work. The skill’s files are for you only, so please don’t share or resell them." },
];

export default function Page() {
  return (
    <ProductPage page="skill" sticker="pencil" title="Teach your AI agent 3D animation"
      lede={`Two skills for Claude or Codex. Describe a video, and your agent writes it, builds it in Blender on your computer, animates it and edits it. ${SKILL_PRICE}, once.`}
      actions={<><a className="btn btn-ink" href={BUY_SKILL}>{`Buy the skill, ${SKILL_PRICE}`}</a><a className="btn" href="#included">See what’s inside</a></>}
      visual={<><FilmReel skill /><p className="reel-note">Made with the same workflow, on Rendr’s cloud GPUs.</p></>}
      service="3D animation skill for AI agents" questions={questions}
      nodes={origin => [productNode(origin, { name: "Rendr 3D Animation skill", description: PAGES.skill.description, path: PAGES.skill.path, image: shareImage("skill"), cents: SKILL_CENTS })]}
      close={{ title: "Make your first 3D animation", text: `${SKILL_PRICE} once, for the version on sale today. Install it and ask for something short.`, actions: <a className="btn btn-mark" href={BUY_SKILL}>{`Buy the skill, ${SKILL_PRICE}`}</a> }}>
      <Block id="included" title="What’s in the zip" sticker="book" lede="Two skills your agent reads before it touches Blender, so it works like a small studio instead of guessing.">
        <ol className="points">{included.map(([name, text]) => <li key={name}><h3>{name}</h3> <span>{text}</span></li>)}</ol>
      </Block>

      <Block id="choose" title="You choose how it’s made" sticker="gpu"
        lede="For each video, your agent asks who provides the voiceover and where Blender runs. Mix them however you like."
        action={<a className="btn" href={PAGES.pricing.path}>See Rendr plans</a>}>
        <div className="price-panel table-scroll" tabIndex={0} role="region" aria-label="Your own computer and Rendr compared">
          <table className="price-table compare-table">
            <thead><tr><th scope="col"><span className="visually-hidden">Compare</span></th><th scope="col">On your own</th><th scope="col">With Rendr</th></tr></thead>
            <tbody>{compare.map(([label, own, rendr]) => <tr key={label}><th scope="row">{label}</th><td>{own}</td><td>{rendr}</td></tr>)}</tbody>
          </table>
        </div>
      </Block>

      <Block id="install" title="Install it in a minute" sticker="plug" lede="The zip holds a folder for each skill. Let your agent put them in place, or do it yourself.">
        <InstallSkill />
      </Block>

      <Block id="ideas" title="Three to start with" sticker="film" lede="Keep the first one short, so you see a finished video soon.">
        <div className="prompt-grid">
          {ideas.map(([name, idea]) => (
            <div className="sample-line" key={name}>
              <div className="sample-top"><h3>{name}</h3><CopyButton text="Copy prompt" value={skillPrompt(idea)} className="sample-copy" /></div>
              <p>{idea}</p>
            </div>
          ))}
        </div>
      </Block>
    </ProductPage>
  );
}
