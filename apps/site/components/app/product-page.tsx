import type { ReactNode } from "react";

import { allPosts } from "../../lib/blog.ts";
import { PAGES } from "../../lib/pages.ts";
import { breadcrumbNode, faqNode, jsonLd, serviceNode, type Question } from "../../lib/seo.ts";
import { siteOrigin } from "../../lib/site.ts";
import { Close, MorePages, PageHead, Visual, type Trail } from "./page";
import { PostGrid } from "./posts";
import { AppShell, ButtonLink, Part, Questions } from "./shell";
import { OUTPUTS, SKILLS } from "./skills.ts";

type Key = "product" | "faceless" | "mcp" | (typeof SKILLS)[number]["page"];

/** Where a page is: a skill is in the library, under what it makes, and the others are under "Product". */
export function trailOf(key: Key): Trail {
  const skill = SKILLS.find(({ page }) => page === key);
  if (!skill) return key === "product" ? [PAGES.product] : [PAGES.product, PAGES[key]];
  const { id, name } = OUTPUTS.find(({ name }) => name === skill.output)!;
  return [PAGES.skills, { name, path: `${PAGES.skills.path}?output=${id}` }, PAGES[key]];
}

/** The top of a page that isn't a skill's: its title, the ways on and its picture, with a `note` under that. */
export function ProductTop({ page, title, lede, actions, visual, note }: { page: Key; title: string; lede: string; actions: ReactNode; visual: ReactNode; note?: string }) {
  return <><PageHead trail={trailOf(page)} title={title} lede={lede} actions={actions} /><Visual note={note}>{visual}</Visual></>;
}

/**
 * A page about one thing rendr does: its `top` (ProductTop here, or skill-page.tsx's own), its parts, its own questions, the posts
 * that belong to it, and links to the others.
 */
export async function ProductPage({ page: key, top, wide, service, nodes, questions, guides = true, close, children }: {
  page: Key;
  top: ReactNode;
  wide?: boolean;
  /** What this page sells, for its structured data. */
  service: string;
  nodes?: (origin: string) => Record<string, unknown>[];
  questions: readonly Question[];
  /** Whether the blog's posts belong on it. They're about 3D and Blender. */
  guides?: boolean;
  close: { title: string; text: string; actions?: ReactNode };
  children: ReactNode;
}) {
  const page = PAGES[key];
  const origin = await siteOrigin();
  // This page's own posts first.
  const posts = allPosts().sort((a, b) => Number(b.related === page.path) - Number(a.related === page.path)).slice(0, 3);
  return (
    <AppShell current={SKILLS.some(skill => skill.page === key) ? "skills" : undefined} wide={wide} jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trailOf(key)),
      serviceNode(origin, { name: service, type: page.name, description: page.description, path: page.path }),
      ...(nodes?.(origin) ?? []),
      faqNode(questions),
    ])}>
      {top}
      {children}
      <Questions questions={questions} />
      {guides && <Part id="guides" title="Read the guides" action={<ButtonLink href={PAGES.blog.path}>All posts</ButtonLink>}><PostGrid posts={posts} /></Part>}
      {page !== PAGES.product && <Part id="more" title="More of Rendr"><MorePages except={page.path} /></Part>}
      <Close origin={origin} title={close.title} actions={close.actions}>{close.text}</Close>
    </AppShell>
  );
}
