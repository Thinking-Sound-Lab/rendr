import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { Question } from "./seo.ts";

/**
 * The blog: one Markdown file per post in content/blog, named by its address. Each starts with its details between two
 * `---` lines, one `name: value` per line:
 *
 *   title        the post's heading, and its title in search results
 *   description  a sentence or two for search results and the blog's cards
 *   date         the day it was published, like 2026-12-19
 *   updated      the day it last changed, if it has
 *   tag          one of TAGS, which are in the order the site cares about them
 *   cover        a picture in public/blog, 1200×675, made with rendr
 *   coverAlt     what the picture shows
 *   related      the product page it belongs to, like /product/blender-mcp
 *   layout       `guide` for a step-by-step guide with its own pictures and clips, which components/app/guide.tsx lays
 *                out: it says how to write one. Without it, a post is its text beside its contents.
 *
 * Everything that lists posts (the blog, the home page, the sitemap, the feed, llms.txt) reads them from here while the
 * site is built, so publishing a post is adding its file. test/pages.test.ts checks each one.
 */
export const TAGS = ["YouTube", "Blender", "AI agents"] as const;
export type Tag = (typeof TAGS)[number];

/** Who the posts are by. */
export const AUTHOR = "Rendr Team";

export interface Post {
  slug: string;
  path: string;
  title: string;
  description: string;
  date: string;
  updated: string;
  tag: Tag;
  cover: string;
  coverAlt: string;
  related: string;
  /** Minutes to read, at 220 words a minute. */
  minutes: number;
  headings: { id: string; text: string }[];
  /** The Markdown under the details. */
  body: string;
  /** With `layout: guide`, the body in the parts it's laid out in. */
  guide?: GuideParts;
}

export interface GuideParts {
  /** The Markdown before its questions. */
  steps: string;
  /** The questions' heading, and each with its answer in plain text. */
  asked: string;
  questions: Question[];
  /** What it says under everything else. */
  smallPrint?: string;
}

/**
 * A guide ends with its questions: a ## heading with only ### questions under it, and then, if it has any, its small print
 * after a --- line.
 */
function guideParts(body: string): GuideParts | undefined {
  const parts = /^([\s\S]+?)\n## (.+)\n+(### [\s\S]+?)(?:\n---\n+([\s\S]+))?$/.exec(body);
  if (!parts) return undefined;
  const [, steps, asked, questions, smallPrint] = parts;
  return {
    steps: steps!.trim(), asked: asked!, smallPrint,
    questions: questions!.split(/^### /m).slice(1).map(each => {
      const [q, ...a] = each.split("\n");
      return { q: q!.trim(), a: a.join("\n").trim() };
    }),
  };
}

/** A heading's address on its page: "What it costs" is #what-it-costs. */
export function headingId(text: string): string {
  return text.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Reads one post. Throws, which stops the build, when a detail is missing or wrong. */
export function parsePost(slug: string, file: string): Post {
  const wrong = (what: string) => new Error(`content/blog/${slug}.md ${what}`);
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(file);
  if (!parts) throw wrong("needs its details between two --- lines at the top.");
  const details = new Map<string, string>();
  for (const line of parts[1]!.split("\n").filter(Boolean)) {
    const at = line.indexOf(":");
    if (at < 1) throw wrong(`has a detail without a name: "${line}".`);
    details.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  const detail = (name: string): string => {
    const value = details.get(name);
    if (!value) throw wrong(`needs a ${name}.`);
    return value;
  };
  const day = (value: string): string => {
    if (!/^\d{4}-\d\d-\d\d$/.test(value) || Number.isNaN(Date.parse(value))) throw wrong(`has a date that isn't like 2026-12-19: "${value}".`);
    return value;
  };
  const tag = TAGS.find(known => known === details.get("tag"));
  if (!tag) throw wrong(`needs a tag, one of ${TAGS.join(", ")}.`);
  const date = day(detail("date"));
  const body = parts[2]!.trim();
  const layout = details.get("layout");
  if (layout && layout !== "guide") throw wrong(`has a layout that isn't guide: "${layout}".`);
  const guide = layout ? guideParts(body) : undefined;
  if (layout && !guide) throw wrong("is a guide, so it needs its questions at the end: a ## heading, then each as ###.");
  return {
    slug,
    path: `/blog/${slug}`,
    title: detail("title"),
    description: detail("description"),
    date,
    updated: day(details.get("updated") ?? date),
    tag,
    cover: detail("cover"),
    coverAlt: detail("coverAlt"),
    related: detail("related"),
    minutes: Math.max(1, Math.round(wordsIn(body) / 220)),
    // Lines that start with ## outside code blocks.
    headings: [...body.replace(/^```[\s\S]*?^```/gm, "").matchAll(/^## (.+)$/gm)].map(([, text]) => ({ id: headingId(text!), text: text! })),
    body,
    guide,
  };
}

/** How many words there are to read: a picture's caption, but not its file and description, and no lines or bullets. */
function wordsIn(body: string): number {
  return body.replace(/!\[[^\]]*\]\(\S+(?: "([^"]*)")?\)/g, "$1").split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
}

/** Every post, newest first, and of one day's the faceless YouTube ones first. Run while the site is built, in apps/site. */
export function allPosts(dir = join(process.cwd(), "content/blog")): Post[] {
  return readdirSync(dir)
    .filter(name => name.endsWith(".md"))
    .map(name => parsePost(name.slice(0, -3), readFileSync(join(dir, name), "utf8")))
    .sort((a, b) => b.date.localeCompare(a.date) || TAGS.indexOf(a.tag) - TAGS.indexOf(b.tag) || a.slug.localeCompare(b.slug));
}

/** Like "December 19, 2026", or "Dec 19, 2026" with a short month. */
export function longDate(day: string, month: "long" | "short" = "long"): string {
  return new Date(day).toLocaleDateString("en-US", { year: "numeric", month, day: "numeric", timeZone: "UTC" });
}
