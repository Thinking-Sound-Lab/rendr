import type { Metadata } from "next";

import { FilmGrid } from "../../../components/app/film-grid";
import { FILMS } from "../../../components/app/films.ts";
import { TOP_FILMS } from "../../../components/app/galleries.ts";
import { Points, Prompts } from "../../../components/app/page";
import { Table } from "../../../components/app/plan-cards";
import { ButtonLink, Part } from "../../../components/app/shell";
import { SkillLink } from "../../../components/app/skill-link";
import { SkillPage } from "../../../components/app/skill-page";
import { PAGES, shareImage } from "../../../lib/pages.ts";
import { skillPrompt } from "../../../lib/prompt.ts";
import { metadataFor, productNode } from "../../../lib/seo.ts";
import { SKILL_CENTS, SKILL_PRICE } from "../../../lib/skill-price.ts";
import { FIRST_IDEA, InstallSkill } from "./install";

export const metadata: Metadata = metadataFor("skill");

const included = [
  ["Five skills", "3D animation, Stickman stories, and three that edit talking-head videos: Cobalt Reels, Crimson Studio Reels and Cutalike. Each has its own folder."],
  ["A director’s workflow", "Script, storyboard, art, animation, sound and edit, in order. Your agent shows you the script and previews before it renders."],
  ["Craft guides", "How to open a story, frame a shot, time a movement, source props, build people and mix sound, written for an agent to follow."],
  ["A Shorts script library", "Notes on what makes popular story and explainer Shorts work, so your agent has more to go on than a blank page."],
  ["A story Short format", "With Stickman stories, one strange act and its hidden reason, told in about a minute by flat ink-drawn people in a lit 3D world. It draws in your browser, without Blender, and comes with a kit of people, moves, props and places."],
  ["Edits of videos you film", "Cobalt Reels makes a tutorial with the demo above you, Crimson Studio Reels gives you a dark studio look, and Cutalike follows a reel you like. They need a Mac or Linux computer."],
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
  { q: "Is this a subscription?", a: `No. You pay ${SKILL_PRICE} once, plus tax where it applies, and keep the five skills. A Rendr plan is separate, and you only need one if you choose Rendr’s voiceover or cloud GPUs.` },
  { q: "Do I get updates?", a: "No. You get the skills as they are on the day you buy them, and they’re yours to keep. Updates and any new skills we add come with a Rendr plan." },
  { q: "I have a Rendr plan. Should I buy this?", a: "No. Your plan already includes all five skills, with your own Blender and voice as options, and their updates." },
  { q: "Which AI agents does it work with?", a: "Claude and Codex, and other agents that load SKILL.md files. To build on your computer, the agent must be able to run commands there, as Claude does in a terminal or its desktop app, and as Codex does. You bring your own account." },
  { q: "Does it work with ChatGPT?", a: "Yes, through Codex, which you can sign in to with your ChatGPT account. A chat in the browser can’t open Blender on your computer." },
  { q: "What do I need on my computer?", a: "Blender, Python 3 and FFmpeg. All three are free. Only 3D animation needs Blender. Stickman stories, Cobalt Reels and Cutalike use Chrome, Edge, Brave or Chromium, and the video editing skills need a Mac or Linux computer. Some use a few more free tools. Your agent checks for them before it starts and asks before it installs anything." },
  { q: "Do I need to know Blender?", a: "No. Your agent writes the Blender scripts and runs them. It helps to look closely at the previews and say what you’d change." },
  { q: "How long does a video take to render?", a: "It depends on the scene and your graphics card, from minutes to many hours. Your agent times one frame and tells you before the full render. Start with 10 to 15 seconds." },
  { q: "How do I get the file?", a: "Sign in with the Google account you used to buy the skills. Choose Download your skills to get them in one ZIP. You can also open the customer portal from your Dodo Payments receipt." },
  { q: "Can I sell the videos I make?", a: "Yes. Your videos are yours, including paid and client work. The skills’ files are for you only, so please don’t share or resell them." },
];

/** The Shorts that aren't in the gallery at the top. */
const more = FILMS.filter(({ name, wide }) => !wide && !TOP_FILMS.some(top => top === name));

export default function Page() {
  return (
    <SkillPage page="skill" use="Teach your AI agent to make 3D videos in Blender."
      about="Describe a video, and Claude or Codex writes it, builds it in Blender on your computer, animates it and edits it. You approve the script and the previews before anything renders."
      facts={[["phone", "Vertical or wide MP4"], ["laptop", "Uses your own Blender"]]} goodFor={["Story Shorts", "Explainers", "Product shots"]}
      note="Made with the same workflow, on Rendr’s cloud GPUs."
      service="3D animation skill for AI agents" questions={questions}
      nodes={origin => [productNode(origin, { name: "Rendr skills for video: 3D animation, Stickman stories, Cobalt Reels, Crimson Studio Reels and Cutalike", description: PAGES.skill.description, path: PAGES.skill.path, image: shareImage("skill"), cents: SKILL_CENTS })]}
      close={{ title: "Make your first 3D animation", text: `All five skills are ${SKILL_PRICE} once, for the version on sale today. Install them and ask for something short.`, actions: <SkillLink /> }}>
      <Part id="included" title="What’s in the zip" lede="All five of our skills. Your agent reads one before it starts, so it works like a small studio instead of guessing.">
        <Points items={included} />
      </Part>
      <Part id="films" title="More films made this way" lede="Open one to watch it with sound."><FilmGrid skill films={more} /></Part>
      <Part id="choose" title="You choose how it’s made" lede="For each video, your agent asks who provides the voiceover and where Blender runs. Mix them however you like."
        action={<ButtonLink href={PAGES.pricing.path}>See Rendr plans</ButtonLink>}>
        <Table label="Your own computer and Rendr compared" head={["", "On your own", "With Rendr"]} rows={compare} />
      </Part>
      <Part id="install" title="Install it in a minute" lede="The zip holds a folder for each skill. Let your agent put them in place, or do it yourself.">
        <InstallSkill />
      </Part>
      <Part id="ideas" title="Three to start with" lede="Keep the first one short, so you see a finished video soon.">
        <Prompts items={ideas.map(([name, idea]) => ({ name, idea, prompt: skillPrompt(idea) }))} />
      </Part>
    </SkillPage>
  );
}
