import type { AgentId } from "../../lib/agents.ts";
import { PAGES, type PageKey } from "../../lib/pages.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import type { IconName } from "../icons.tsx";
import { FILMS, KINDS, LOOKS, shots, type Film } from "./films.ts";

/*
 * The library: rendr's skills and the films made with rendr, which the home page and the dashboard show by category
 * (library.tsx). A new skill is an entry in SKILLS plus its page in lib/pages.ts. Only list a skill people can use today.
 */

/** What people come to make, in the library's order. `id` is its part's address on the home page, `text` says what's in it, in /llms.txt too, and `note` is about its cards. */
export const CATEGORIES = [
  { id: "stickman", name: "Stickman", icon: "person", text: "Story Shorts with flat, ink-drawn people.", note: "The skill draws them in your browser. The films here were made in Blender." },
  { id: "3d", name: "3D", icon: "cube", text: "Narrated films and product shots made in Blender.", note: undefined },
  { id: "video-editor", name: "Video editor", icon: "scissors", text: "Edits of a talking-head video you film yourself.", note: "The silhouette on these cards is a stand-in for you." },
] as const satisfies readonly { id: string; name: string; icon: IconName; text: string; note?: string }[];
export type Category = (typeof CATEGORIES)[number]["name"];

export interface Skill {
  /** Its page in lib/pages.ts. */
  page: Extract<PageKey, "skill" | "stickman" | "rendering" | "cobalt" | "crimson" | "cutalike">;
  name: string;
  category: Category;
  /** What it does, in a line. */
  promise: string;
  /** How people get it. */
  price: string;
  agents: readonly { id: AgentId; name: string }[];
  /** Whether it runs on the person's own computer, so it comes with the rendr command and not over the MCP connection. */
  local?: boolean;
  /**
   * Its card's pictures: one wide loop, or a tall one between two stills. `width` and `height` are the loop's. The 3D animation
   * skill's loop is a moment from each of six films. A video editing skill's is an edit it made of a stand-in: a drawn silhouette.
   */
  cover: { loop: string; still: string; sides?: readonly [string, string]; width: number; height: number };
}

/** Any agent that adds Rendr's MCP server, and those that run commands on the person's computer. */
const CONNECTED = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "ChatGPT" }, { id: "cursor", name: "Cursor" }] as const;
const ON_COMPUTER = [{ id: "claude", name: "Claude" }, { id: "chatgpt", name: "Codex" }] as const;

const short = (name: string) => ({ loop: `/renders/${name}-loop.mp4`, still: `/renders/${name}-still.webp`, sides: shots(name), width: 432, height: 768 });

export const SKILLS: readonly Skill[] = [
  {
    page: "stickman", name: "Stickman stories", category: "Stickman",
    promise: "One strange act and its hidden reason, told by ink-drawn people.",
    price: `${SKILL_PRICE} once, or any plan`, agents: ON_COMPUTER, local: true,
    cover: short("stickman"),
  },
  {
    page: "skill", name: "3D animation", category: "3D",
    promise: "From a topic to a finished 3D film, one approved step at a time.",
    price: `${SKILL_PRICE} once, or any plan`, agents: CONNECTED,
    cover: short("animation"),
  },
  {
    page: "rendering", name: "Blender cloud rendering", category: "3D",
    promise: "Your .blend file, checked, estimated and rendered on cloud GPUs.",
    price: "Any plan", agents: CONNECTED,
    cover: { loop: "/art/gpu-rtx-pro-6000.mp4", still: "/art/gpu-rtx-pro-6000.webp", width: 720, height: 480 },
  },
  {
    page: "cobalt", name: "Cobalt Reels", category: "Video editor",
    promise: "A tutorial reel, with the demo above you and captions on your words.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: short("cobalt-reels"),
  },
  {
    page: "crimson", name: "Crimson Studio Reels", category: "Video editor",
    promise: "A dark studio look with a fast opening, big type and red numbers.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: short("crimson-studio-reels"),
  },
  {
    page: "cutalike", name: "Cutalike", category: "Video editor",
    promise: "Your footage, cut in the style of a reel you like.",
    price: "Any plan", agents: ON_COMPUTER, local: true,
    cover: short("cutalike"),
  },
];

export const skillHref = ({ page }: Skill): string => PAGES[page].path;

/** One card of the library. */
export type Item = { id: string; category: Category } & ({ skill: Skill; film?: undefined } | { film: Film; skill?: undefined });

export const ITEMS: readonly Item[] = [
  ...SKILLS.map(skill => ({ id: `skill-${skill.page}`, category: skill.category, skill })),
  ...FILMS.map(film => ({ id: film.name, category: film.look === "Stick figures" ? "Stickman" : "3D", film }) as const),
];

/** The tabs over the cards. */
export const SHOWS = ["All", ...CATEGORIES.map(({ name }) => name)] as const;
export type Show = "All" | Category;

const SHORT_FILM = 40;
/** The filters beside the cards: what each group reads from one. A skill has no story, look, shape or length. */
export const FILTERS = [
  { id: "type", label: "By type", options: ["Skills", "Films"], of: ({ skill }: Item): string => skill ? "Skills" : "Films" },
  { id: "story", label: "By story", options: KINDS, of: ({ film }: Item) => film?.kind },
  { id: "look", label: "By look", options: LOOKS, of: ({ film }: Item) => film?.look },
  { id: "shape", label: "By shape", options: ["Vertical Short", "Widescreen"], of: ({ film }: Item) => film && (film.wide ? "Widescreen" : "Vertical Short") },
  { id: "length", label: "By length", options: ["Under 40 seconds", "40 seconds and up"], of: ({ film }: Item) => film && (film.seconds < SHORT_FILM ? "Under 40 seconds" : "40 seconds and up") },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];
export type Picked = Readonly<Partial<Record<FilterId, readonly string[]>>>;

/** Everything a search looks through on a card. */
function words({ category, skill, film }: Item): string {
  return [category, skill && [skill.name, skill.promise, CATEGORIES.find(({ name }) => name === category)!.text, "skill", ...skill.agents.map(({ name }) => name)], film && [film.title, film.kind, film.look, film.about, film.prompt]]
    .flat().filter(Boolean).join(" ").toLowerCase().replace(/’/g, "'");
}

/** The cards that match: the category, any of the options picked in a group, all of the groups, and every word of the search. */
export function search({ show = "All", picked = {}, query = "" }: { show?: Show; picked?: Picked; query?: string }): readonly Item[] {
  const terms = query.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean);
  return ITEMS.filter(item => {
    if (show !== "All" && show !== item.category) return false;
    if (FILTERS.some(({ id, of }) => picked[id]?.length && !picked[id].includes(of(item) ?? ""))) return false;
    const text = words(item);
    return terms.every(term => text.includes(term));
  });
}

/** How many cards an option covers, in the category that's showing. */
export function countOf(id: FilterId, option: string, show: Show = "All"): number {
  return search({ show, picked: { [id]: [option] } }).length;
}

/** The cards by category, with at most `most` from each. A category's skills come first. */
export function byCategory(items: readonly Item[], most = Infinity) {
  return CATEGORIES.map(category => {
    const all = items.filter(item => item.category === category.name);
    return { ...category, all, items: all.slice(0, most) };
  }).filter(({ all }) => all.length > 0);
}
