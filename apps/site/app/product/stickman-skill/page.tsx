import type { Metadata } from "next";

import { Points, Prompts } from "../../../components/app/page";
import css from "../../../components/app/mcp.module.css";
import { SilentLoop } from "../../../components/app/loop";
import { Table } from "../../../components/app/plan-cards";
import { ProductPage } from "../../../components/app/product-page";
import { ButtonLink, Part } from "../../../components/app/shell";
import { SkillLink } from "../../../components/app/skill-link";
import { PAGES } from "../../../lib/pages.ts";
import { stickmanPrompt } from "../../../lib/prompt.ts";
import { metadataFor } from "../../../lib/seo.ts";
import { SKILL_PRICE } from "../../../lib/skill-price.ts";
import { InstallSkill } from "../3d-animation-skill/install";

export const metadata: Metadata = metadataFor("stickman");

const steps = [
  ["Idea", "Your agent offers three or four ideas, each with its hidden reason, its ending and two sources. You pick one."],
  ["Script", "About 200 words for a minute, checked line by line for pace and facts. Nothing is drawn until you approve it."],
  ["Cast", "A hero, someone important who laughs at them, and a crowd, each with one loud costume. You see them side by side first."],
  ["Voice and scenes", "The narration comes from Rendr or from your own recording, and every scene starts on a word of it."],
  ["Animation", "Your agent makes a few scenes at a time and shows you a quick draft, so a wrong turn costs minutes."],
  ["Sound and final film", "A tune, effects and one-word captions go on, and you get a vertical 1080×1920 MP4."],
] as const;

const compare = [
  ["What it makes", "One format: a strange act and its hidden reason, in about a minute", "Any 3D film, from a story to a product shot"],
  ["How it looks", "Flat, ink-drawn people in a lit 3D world", "Whatever you ask for"],
  ["Where it’s drawn", "The browser on your computer", "Blender, on your computer or Rendr’s cloud GPUs"],
  ["What drawing costs", "Nothing", "Nothing on your computer, credits in the cloud"],
] as const;

const ideas = [
  ["History", "Tell the true story of a merchant who shipped ice to a hot island, and why it wasn’t as foolish as it looked."],
  ["Engineering", "Tell the true story of the engineers who poured millions of black plastic balls into a reservoir, and what the balls were for."],
  ["Science", "Tell the true story of the researchers who painted cows with zebra stripes, and what it did to the flies."],
] as const;

const questions = [
  { q: "What is the stickman skill?", a: "A set of instructions, craft guides and tools that your AI agent follows to make one kind of story Short: somebody does one strange thing, everyone laughs, and the last line gives the reason." },
  { q: "Do I need Blender?", a: "No. The film is drawn in Chrome, Edge, Brave or Chromium, unseen in the background. It also needs Python 3, FFmpeg and a few free Python packages. Your agent asks before it installs anything." },
  { q: "How long does a film take to draw?", a: "About 20 minutes for a minute of film on a laptop with an ordinary graphics chip. We measured that on an Apple M1. It can stop and carry on later." },
  { q: "Which AI agents does it work with?", a: "Claude and Codex, and other agents that load SKILL.md files and run commands on your computer. You start it by typing /stickman." },
  { q: "Is it sold on its own?", a: `It comes with our four other video skills, all five for ${SKILL_PRICE} once. Every Rendr plan includes them too, with their updates.` },
  { q: "Do I need a Rendr plan for the voice?", a: "Only for Rendr’s narrator or a score made on Rendr. You can record the voice yourself, and the skill writes its own tune for free." },
];

export default function Page() {
  return (
    <ProductPage page="stickman" title="Stickman stories, drawn by your agent"
      lede="One strange act, a crowd that laughs, and a reason nobody saw coming. Your agent writes the story, draws it in the browser on your computer and adds the sound."
      actions={<SkillLink />}
      visual={(
        <div className={`${css.shots} ${css.three}`}>
          <img src="/renders/stickman-before-still.webp" alt="A man in a purple coat and top hat grins beside his blocks of ice" width="400" height="711" />
          <SilentLoop src="/renders/stickman-loop.mp4" poster="/renders/stickman-still.webp" width={432} height={768} />
          <img src="/renders/stickman-after-still.webp" alt="Two people laugh at him on the harbour while he crosses his arms" width="400" height="711" />
        </div>
      )} note="From the example film that comes with the skill. It was drawn in a browser, without Blender."
      service="Stickman animation skill for AI agents" questions={questions}
      close={{ title: "Make your first stickman story", text: `All five skills are ${SKILL_PRICE} once, for the version on sale today, or part of any plan.`, actions: <SkillLink /> }}>
      <Part id="steps" title="How a story gets made" lede="You decide at every step that matters, and your agent does the rest.">
        <Points items={steps} />
      </Part>
      <Part id="compare" title="Which skill to use" action={<ButtonLink href={PAGES.skill.path}>See the 3D animation skill</ButtonLink>}>
        <Table label="The two animation skills compared" head={["", "Stickman stories", "3D animation"]} rows={compare} />
      </Part>
      <Part id="install" title="Install it in a minute" lede="Bought on their own, all five skills come in one zip. On a plan, the rendr command installs them for you.">
        <InstallSkill />
      </Part>
      <Part id="ideas" title="Three to start with" lede="Each one really happened, so your agent checks the facts before you approve the script.">
        <Prompts items={ideas.map(([name, idea]) => ({ name, idea, prompt: stickmanPrompt(idea) }))} />
      </Part>
    </ProductPage>
  );
}
