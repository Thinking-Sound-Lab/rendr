import type { AgentId } from "../../lib/agents.ts";
import { PAGES, type PageKey } from "../../lib/pages.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import { FILMS, KINDS, LOOKS, shots, type Film } from "./films.ts";

/*
 * The library: rendr's skills, then the films made with rendr, which the home page and the dashboard show as one grid with
 * filters (library.tsx). A new skill is an entry in SKILLS plus its page in lib/pages.ts. Only list a skill people can use today.
 */

/** What kind of work a skill does. Video editing has no skill yet, so its filter says so (SOON). */
export const CATEGORIES = ["3D animation", "Blender rendering", "Video editing"] as const;
export type Category = (typeof CATEGORIES)[number];
export const SOON: readonly Category[] = ["Video editing"];

export interface Skill {
  /** Its page in lib/pages.ts. */
  page: Extract<PageKey, "skill" | "stickman" | "rendering">;
  name: string;
  category: Category;
  /** What it does, in a line. */
  promise: string;
  /** How people get it. */
  price: string;
  agents: readonly { id: AgentId; name: string }[];
  /**
   * Its card's pictures: one wide loop, or a tall one between two stills. `width` and `height` are the loop's. The 3D animation
   * skill's loop is a moment from each of six films.
   */
  cover: { loop: string; still: string; sides?: readonly [string, string]; width: number; height: number };
}

/** Any agent that adds Rendr's MCP server, and those that run commands on the person's computer. */
const CONNECTED = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "ChatGPT" }, { id: "cursor", name: "Cursor" }] as const;
const ON_COMPUTER = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "Codex" }] as const;

const short = (name: string) => ({ loop: `/renders/${name}-loop.mp4`, still: `/renders/${name}-still.webp`, sides: shots(name), width: 432, height: 768 });

export const SKILLS: readonly Skill[] = [
  {
    page: "skill", name: "3D animation", category: "3D animation",
    promise: "From a topic to a finished 3D film, one approved step at a time.",
    price: `${SKILL_PRICE} once, or any plan`, agents: CONNECTED,
    cover: short("animation"),
  },
  {
    page: "stickman", name: "Stickman stories", category: "3D animation",
    promise: "One strange act and its hidden reason, told by ink-drawn people.",
    price: `${SKILL_PRICE} once, or any plan`, agents: ON_COMPUTER,
    cover: short("stickman"),
  },
  {
    page: "rendering", name: "Blender cloud rendering", category: "Blender rendering",
    promise: "Your .blend file, checked, estimated and rendered on cloud GPUs.",
    price: "Any plan", agents: CONNECTED,
    cover: { loop: "/art/gpu-rtx-pro-6000.mp4", still: "/art/gpu-rtx-pro-6000.webp", width: 720, height: 480 },
  },
];

export const skillHref = ({ page }: Skill): string => PAGES[page].path;

/** One card of the library. */
export type Item = { id: string; category: Category } & ({ skill: Skill; film?: undefined } | { film: Film; skill?: undefined });

export const ITEMS: readonly Item[] = [
  ...SKILLS.map(skill => ({ id: `skill-${skill.page}`, category: skill.category, skill })),
  ...FILMS.map(film => ({ id: film.name, category: film.wide ? "Blender rendering" : "3D animation", film }) as const),
];

/** The tabs over the grid. */
export const SHOWS = ["All", "Skills", "Films"] as const;
export type Show = (typeof SHOWS)[number];

const SHORT_FILM = 40;
/** The filters beside the grid: what each group reads from a card. A skill has no story, look, shape or length. */
export const FILTERS = [
  { id: "category", label: "By category", options: CATEGORIES, of: (item: Item): string => item.category },
  { id: "story", label: "By story", options: KINDS, of: ({ film }: Item) => film?.kind },
  { id: "look", label: "By look", options: LOOKS, of: ({ film }: Item) => film?.look },
  { id: "shape", label: "By shape", options: ["Vertical Short", "Widescreen"], of: ({ film }: Item) => film && (film.wide ? "Widescreen" : "Vertical Short") },
  { id: "length", label: "By length", options: ["Under 40 seconds", "40 seconds and up"], of: ({ film }: Item) => film && (film.seconds < SHORT_FILM ? "Under 40 seconds" : "40 seconds and up") },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];
export type Picked = Readonly<Partial<Record<FilterId, readonly string[]>>>;

/** How many cards of the whole library an option covers. */
export function countOf(id: FilterId, option: string): number {
  const { of } = FILTERS.find(filter => filter.id === id)!;
  return ITEMS.filter(item => of(item) === option).length;
}

/** Everything a search looks through on a card. */
function words({ category, skill, film }: Item): string {
  return [category, skill && [skill.name, skill.promise, "skill", ...skill.agents.map(({ name }) => name)], film && [film.title, film.kind, film.look, film.about, film.prompt]]
    .flat().filter(Boolean).join(" ").toLowerCase().replace(/’/g, "'");
}

/** The cards that match: any of the options picked in a group, all of the groups, and every word of the search. */
export function search({ show = "All", picked = {}, query = "" }: { show?: Show; picked?: Picked; query?: string }): readonly Item[] {
  const terms = query.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean);
  return ITEMS.filter(item => {
    if (show !== "All" && (show === "Skills") !== Boolean(item.skill)) return false;
    if (FILTERS.some(({ id, of }) => picked[id]?.length && !picked[id].includes(of(item) ?? ""))) return false;
    const text = words(item);
    return terms.every(term => text.includes(term));
  });
}
