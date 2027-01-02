import { film, still, type Film } from "./films.ts";
import type { Skill } from "./skills.ts";

/**
 * What each skill's page shows beside its price (gallery.tsx): a silent loop first, then what the skill made. The loops and pictures
 * are 540x960, in public/renders/: `<name>-show.mp4` (its card's loop, larger) and its first frame, `<name>-show.webp`.
 */
export interface Shot {
  /** A loop plays by itself, silent. A film has sound, and plays once it's picked. */
  kind: "loop" | "film" | "picture";
  /** Under its small picture, so a word or three. */
  label: string;
  /** What it shows, for people who can't see it. */
  alt: string;
  still: string;
  video?: string;
  captions?: string;
}

const loop = (name: string, alt: string): Shot => ({ kind: "loop", label: "Preview", alt, still: `/renders/${name}-show.webp`, video: `/renders/${name}-show.mp4` });
const picture = (file: string, label: string, alt: string): Shot => ({ kind: "picture", label, alt, still: `/renders/${file}` });
const watch = (item: Film): Shot => ({ kind: "film", label: item.title, alt: item.about, still: still(item), video: item.video, captions: item.captions });

/** The films on the 3D animation page's gallery. The rest are further down it. */
export const TOP_FILMS = ["one-dollar", "coin-test", "daily-pizza", "railroad-on-fire"] as const;

export const GALLERIES: Record<Skill["page"], readonly Shot[]> = {
  skill: [
    loop("animation", "A moment from each of six 3D films: a man caught on a fence, a cook in a pocket of air, a coin inside a machine, a glowing nerve, a boy at a microphone and a flooded basement"),
    ...TOP_FILMS.map(name => watch(film(name))),
  ],
  stickman: [
    loop("stickman", "A man in a purple coat and top hat loads blocks of ice onto a ship while two people laugh at him"),
    picture("stickman-dock.webp", "The hero", "The man in the top hat points at his ship"),
    picture("stickman-island.webp", "The odd plan", "He grins beside his blocks of ice"),
    picture("stickman-crowd.jpg", "The crowd", "Two people laugh at him on the harbour while he crosses his arms"),
  ],
  cobalt: [
    loop("cobalt-reels", "A person’s silhouette talks in the lower half, with blue 3D cards above and captions on the line between"),
    picture("cobalt-reels-cards.webp", "Demo above", "Cards with scissors and a play sign slide past above a person’s silhouette, with the caption One finished reel"),
    picture("cobalt-reels-chapter.webp", "Chapter card", "A blue card with a big number 1 and the words One take"),
    picture("cobalt-reels-result.jpg", "The result", "Three phones above a person’s silhouette, with the caption What comes out"),
  ],
  crimson: [
    loop("crimson-studio-reels", "A person’s silhouette in a dark room with big white and red type, between white cards with a red number and a list"),
    picture("crimson-studio-reels.jpg", "Dark studio", "A person’s silhouette in a dark room, with the words Watch this closely"),
    picture("crimson-studio-reels-number.jpg", "Red number", "Red raised numbers on a white background: cut to 38 seconds"),
    picture("crimson-studio-reels-steps.webp", "List card", "A clipboard with three ticks over the words Just three steps"),
  ],
  cutalike: [
    loop("cutalike", "A person’s silhouette with a title over it, then an editing timeline, then the same silhouette on an old television"),
    picture("cutalike-timeline.webp", "Timeline", "An editing timeline on a screen, with clips of a silhouette"),
    picture("cutalike-tv.jpg", "Old television", "A silhouette playing on an old television"),
    picture("cutalike-reel.webp", "Titles", "A person’s silhouette with the words Now it’s a reel"),
  ],
};
