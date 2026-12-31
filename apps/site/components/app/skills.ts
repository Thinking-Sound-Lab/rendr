import type { AgentId } from "../../lib/agents.ts";
import { PAGES, type PageKey } from "../../lib/pages.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import type { IconName } from "../icons.tsx";
import { shots } from "./films.ts";

/*
 * The library: rendr's skills, on the landing page (landing.tsx), at /skills and in the dashboard (library.tsx). A new skill is an
 * entry in SKILLS plus its page in lib/pages.ts. Only list a skill people can use today, and nothing that isn't a skill.
 */

/** What the skills make, in the order the library lists them: its one filter. `id` is what an address asks for, like /skills?output=video. */
export const OUTPUTS = [
  { id: "3d-animation", name: "3D animation", icon: "cube" },
  { id: "stickman", name: "Stickman", icon: "person" },
  { id: "video", name: "Video", icon: "video" },
] as const satisfies readonly { id: string; name: string; icon: IconName }[];
export type Output = (typeof OUTPUTS)[number]["name"];

export interface Skill {
  /** Its page in lib/pages.ts. */
  page: Extract<PageKey, "skill" | "stickman" | "cobalt" | "crimson" | "cutalike">;
  name: string;
  output: Output;
  /** What it does, in a line. */
  promise: string;
  /** How people get it. */
  price: string;
  /** Whether its card says it's new. */
  isNew?: boolean;
  agents: readonly { id: AgentId; name: string }[];
  /** Whether it runs on the person's own computer, so it comes with the rendr command and not over the MCP connection. */
  local?: boolean;
  /**
   * Its card's pictures: a tall loop between two stills. The 3D animation skill's loop is a moment from each of six films. A video
   * skill edits a person talking, so its pictures are an edit it made of a stand-in, a drawn silhouette, and never an animated film.
   */
  cover: { loop: string; still: string; sides?: readonly [string, string]; width: number; height: number };
}

/** Any agent that adds Rendr's MCP server, and those that run commands on the person's computer. */
const CONNECTED = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "ChatGPT" }, { id: "cursor", name: "Cursor" }] as const;
const ON_COMPUTER = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "Codex" }] as const;

const cover = (name: string) => ({ loop: `/renders/${name}-loop.mp4`, still: `/renders/${name}-still.webp`, sides: shots(name), width: 432, height: 768 });

export const SKILLS: readonly Skill[] = [
  {
    page: "skill", name: "3D animation", output: "3D animation",
    promise: "From a topic to a finished 3D film, one approved step at a time.",
    price: `${SKILL_PRICE} once, or any plan`, agents: CONNECTED,
    cover: cover("animation"),
  },
  {
    page: "stickman", name: "Stickman stories", output: "Stickman",
    promise: "One strange act and its hidden reason, told by ink-drawn people.",
    price: `${SKILL_PRICE} once, or any plan`, agents: ON_COMPUTER, local: true,
    cover: cover("stickman"),
  },
  {
    page: "cobalt", name: "Cobalt Reels", output: "Video", isNew: true,
    promise: "Your talking-head video as a tutorial, with the demo above you.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: cover("cobalt-reels"),
  },
  {
    page: "crimson", name: "Crimson Studio Reels", output: "Video", isNew: true,
    promise: "Your talking-head video in a dark studio, with big type.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: cover("crimson-studio-reels"),
  },
  {
    page: "cutalike", name: "Cutalike", output: "Video", isNew: true,
    promise: "Your talking-head video, cut in the style of a reel you like.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: cover("cutalike"),
  },
];

export const skillHref = ({ page }: Skill): string => PAGES[page].path;

/** Each output with its skills. */
export const byOutput = OUTPUTS.map(output => ({ ...output, skills: SKILLS.filter(skill => skill.output === output.name) }));

/** "1 skill", "3 skills" */
export const countSkills = (count: number): string => `${count} skill${count === 1 ? "" : "s"}`;

const plain = (text: string) => text.toLowerCase().replace(/’/g, "'");

/** The skills that make any of the picked outputs, or all of them with none picked, and whose words include every word of the search. */
export function search({ outputs = [], query = "" }: { outputs?: readonly Output[]; query?: string }): readonly Skill[] {
  const terms = plain(query).split(/\s+/).filter(Boolean);
  return SKILLS.filter(({ name, output, promise, agents, page }) => {
    if (outputs.length > 0 && !outputs.includes(output)) return false;
    const text = plain([name, output, promise, PAGES[page].blurb, PAGES[page].description, "skill", ...agents.map(agent => agent.name)].join(" "));
    return terms.every(term => text.includes(term));
  });
}

/** The outputs an address picked, like ?output=video. */
export function pickedIn(address: string): readonly Output[] {
  const asked = new URLSearchParams(address).getAll("output");
  return OUTPUTS.filter(({ id }) => asked.includes(id)).map(({ name }) => name);
}
