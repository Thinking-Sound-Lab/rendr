import { PAGES } from "../../lib/pages.ts";
import { localSkillPrompt } from "../../lib/prompt.ts";
import type { Question } from "../../lib/seo.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import css from "./mcp.module.css";
import { SilentLoop } from "./loop";
import { Points, Prompts } from "./page";
import { Table } from "./plan-cards";
import { ProductPage } from "./product-page";
import { ButtonLink, Part } from "./shell";
import { SkillLink } from "./skill-link";
import { SKILLS } from "./skills.ts";

const compare = [
  ["Best for", "Tutorials, with something to show", "Tips, opinions and stories told to camera", "Matching a reel you already like"],
  ["How it looks", "You below, the demo above, captions on the line between", "A dark room, big white and script type, red numbers", "Like the reel you give it"],
  ["What you bring", "Your take, screen recordings and a closing word", "Your take, and screenshots if you have them", "Your take, the reel, and screen recordings if you have them"],
  ["What you get", "A vertical 1080×1920 MP4", "A vertical 1080×1920 MP4", "A vertical MP4 and a square one"],
] as const;

/**
 * A skill that edits a talking-head video the person filmed, with what's true of all three. Its pictures are an edit made with
 * the skill's own tools, of a drawn silhouette: never show a film's character as the presenter, since these skills aren't for animation.
 */
export function VideoSkillPage({ page, folder, title, lede, alts, steps, ideas, needs, questions, service, close }: {
  page: "cobalt" | "crimson" | "cutalike";
  /** The skill's name for agents. */
  folder: string;
  title: string;
  lede: string;
  /** What the stills either side of the loop show. */
  alts: readonly [before: string, after: string];
  steps: readonly (readonly [title: string, text: string])[];
  ideas: readonly (readonly [name: string, idea: string])[];
  /** What it runs on, for "What does my computer need?". */
  needs: string;
  questions: readonly Question[];
  service: string;
  close: string;
}) {
  const { cover } = SKILLS.find(skill => skill.page === page)!;
  const asked = [
    ...questions,
    { q: "Can it make a video without me on camera?", a: "No. It starts from a recording of someone talking. For videos nobody appears in, use Stickman stories or 3D animation." },
    { q: "What does my computer need?", a: `A Mac or Linux computer with ${needs}. The rest is free, and your agent asks before it installs anything.` },
    { q: "Does my footage leave my computer?", a: "The edit is made on your computer, and Rendr never gets your video. Your agent does look at some frames and read your words to check its work, so the company that runs it sees those." },
    { q: "Does it use my credits?", a: "No. It needs no cloud GPU. On a plan, your credits stay for voiceover, music and 3D rendering." },
    { q: "Can I buy it without a plan?", a: `Yes, with our four other video skills: all five for ${SKILL_PRICE}, once. You keep the version you buy. A monthly plan adds updates, new skills and credits.` },
  ];
  return (
    <ProductPage page={page} title={title} lede={lede}
      actions={<><SkillLink /><ButtonLink href="#install">How to install it</ButtonLink></>}
      visual={(
        <div className={`${css.shots} ${css.three}`}>
          <img src={cover.sides![0]} alt={alts[0]} width="400" height="711" />
          <SilentLoop src={cover.loop} poster={cover.still} width={cover.width} height={cover.height} />
          <img src={cover.sides![1]} alt={alts[1]} width="400" height="711" />
        </div>
      )} note="Made with the skill’s own tools. The silhouette is a stand-in for you: your edit uses the video you filmed."
      service={service} questions={asked} guides={false}
      close={{ title: "Edit your next video with your agent", text: close, actions: <><SkillLink /><ButtonLink href={PAGES.pricing.path}>See plans</ButtonLink></> }}>
      <Part id="steps" title="How your edit gets made" lede="You bring the recording. Your agent makes the cuts and shows you the result.">
        <Points items={steps} />
      </Part>
      <Part id="compare" title="Which editing skill to use">
        <Table label="The three video editing skills compared" head={["", PAGES.cobalt.name, PAGES.crimson.name, PAGES.cutalike.name]} rows={compare} />
      </Part>
      <Part id="install" title="Install it in a minute" lede={`Buy all five skills for ${SKILL_PRICE} once, or get them with any plan.`}>
        <Points items={[
          ["Bought on their own", "Download the zip and ask Claude or Codex to install the skills in it."],
          ["On a plan", "Copy the setup prompt from Connect on your dashboard into Claude or Codex. It installs the rendr command and every skill. Later, rendr update brings their new versions."],
          ["Then give it your video", `Type /${folder} in Claude, or ask Codex for ${PAGES[page].name}, and say where your recording is.`],
        ]} />
      </Part>
      <Part id="ideas" title="Three ways to start" lede="Change the file names to yours.">
        <Prompts items={ideas.map(([name, idea]) => ({ name, idea, prompt: localSkillPrompt(folder, idea) }))} />
      </Part>
    </ProductPage>
  );
}
