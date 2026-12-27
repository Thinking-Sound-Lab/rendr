import { SHORTS } from "../renders.ts";

/**
 * Every 3D film in the grids on the home page and the GPU page, all rendered on Rendr. A new one is an entry here plus
 * its files in public/renders/: `<name>.mp4` (540x960, H.264, sound, fast start), `<name>-loop.mp4` (about 5 s of it,
 * silent, 432x768, under 400 KB, which plays in the grid) and `<name>-still.webp` (the loop's first frame, so nothing
 * jumps when the loop starts). The prompts are examples for making a similar film.
 */
export const KINDS = ["True stories", "Fiction", "Explainers", "Scenes"] as const;
export type Kind = (typeof KINDS)[number];

export interface Film {
  name: string;
  title: string;
  kind: Kind;
  /** What happens in it. Search engines are told this too (videoNode in lib/seo.ts). */
  about: string;
  seconds: number;
  /** When its file went up. */
  uploaded: string;
  prompt: string;
  video: string;
  /** A smaller copy for phones. */
  mobile?: string;
  captions?: string;
  /** 16:9. The others are 9:16. */
  wide?: boolean;
  /** Its tile's shape where the grid crops it, so the four columns end together. */
  crop?: string;
}

export const still = (film: Pick<Film, "name">) => `/renders/${film.name}-still.webp`;
export const loop = (film: Pick<Film, "name">) => `/renders/${film.name}-loop.mp4`;

const file = (name: string) => ({ name, video: `/renders/${name}.mp4` });
const ADDED = "2026-12-27T14:00:00+05:30";
const [mirror, dollar, coin] = SHORTS;

/** In the order the grid shows them, which runs down each of its columns: three films, three, three and four. */
export const FILMS: readonly Film[] = [
  {
    ...file("daily-pizza"), title: "The Daily Pizza", kind: "True stories", seconds: 40, uploaded: ADDED,
    about: "A pizza shop notices that a daily customer hasn’t ordered in 11 days. Based on a 2016 rescue in Oregon, with fictional characters.",
    prompt: "Tell the true story of a pizza shop that saved a customer who stopped ordering.",
  },
  {
    ...file("burglars"), title: "He Helped the Burglars", kind: "Fiction", seconds: 63, uploaded: ADDED, crop: "6 / 7",
    about: "Three burglars come for a man’s gold. He holds the door, makes them tea and lets them carry out everything he owns.",
    prompt: "Tell a comedy about a man who helps three burglars empty his house, with a twist at the end.",
  },
  {
    ...file("sixty-hours"), title: "Sixty Hours Underwater", kind: "True stories", seconds: 37, uploaded: ADDED,
    about: "A tugboat cook survives on the seabed in a pocket of trapped air. Based on a 2013 rescue off Nigeria, with fictional characters.",
    prompt: "Tell the story of a tugboat cook who lived for 60 hours in an air pocket on the seabed.",
  },
  {
    ...file("dollar-test"), title: "The Dollar Test", kind: "Explainers", seconds: 30, uploaded: ADDED, crop: "6 / 7",
    about: "Why nobody can catch a falling dollar bill, with a look at the signal’s trip from the eye to the fingers.",
    prompt: "Show why nobody can catch a falling dollar bill, and follow the signal from the eye to the fingers.",
  },
  { ...mirror, name: "behind-the-mirror", kind: "Fiction" },
  {
    ...file("railroad-on-fire"), title: "The Railroad on Fire", kind: "Explainers", seconds: 60, uploaded: ADDED,
    about: "A railway worker shows a fire chief why crews set frozen tracks on fire, using a piece of chalk.",
    prompt: "Show why railway crews light fires along frozen tracks, with a fire chief who doesn’t believe it.",
  },
  {
    ...file("lights-out"), title: "Lights Out at the Station", kind: "True stories", seconds: 63, uploaded: ADDED,
    about: "A lineman gets a $7 fine, then finds the police station’s unpaid electric bill. Based on a 2019 news story, partly made up.",
    prompt: "Tell the story of a lineman who is fined $7, then finds out the police station hasn’t paid for its electricity.",
  },
  {
    ...file("nobody"), title: "Nobody Sits Next to Me", kind: "Fiction", seconds: 89, uploaded: ADDED,
    about: "Nobody at school has talked to him in years, until the new girl sits down. Then everyone asks who she’s talking to.",
    prompt: "Tell a gentle ghost story about a boy at school who only the new girl can see.",
  },
  { ...coin, name: "coin-test", kind: "Explainers", crop: "6 / 7" },
  {
    name: "canyon", title: "Canyon Megastructure", kind: "Scenes", seconds: 8, uploaded: "2026-12-16T14:24:02+05:30", wide: true,
    video: "/renders/canyon-1920.mp4", mobile: "/renders/canyon-1280.mp4",
    about: "Waves break under a bridge between two towers, in a canyon built and rendered in Blender.",
    prompt: "Build a flooded canyon with a bridge between two towers and waves breaking on the rocks below.",
  },
  {
    ...file("flooded-basement"), title: "The Flooded Basement", kind: "Explainers", seconds: 42, uploaded: ADDED,
    about: "A woman fills her own basement with water the day before a flood, and hers is the wall that stays up.",
    prompt: "Explain why someone would flood their own basement the day before a flood, with a cutaway of the walls.",
  },
  {
    name: "train", title: "Golden Hour", kind: "Scenes", seconds: 19, uploaded: "2026-12-16T14:24:02+05:30", wide: true,
    video: "/renders/train-1920.mp4", mobile: "/renders/train-1280.mp4",
    about: "A train runs through a station platform at sunset, in a scene rendered in Blender.",
    prompt: "Build a train platform at sunset, then send an express train through it without stopping.",
  },
  { ...dollar, name: "one-dollar", kind: "Fiction" },
];

export function film(name: string): Film {
  const found = FILMS.find(item => item.name === name);
  if (!found) throw new Error(`No film is called ${name}`);
  return found;
}
