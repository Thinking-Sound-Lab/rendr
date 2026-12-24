import type { ReactNode } from "react";

import { allPosts } from "../lib/blog.ts";
import { PAGES, PRODUCT_PAGES, type PageKey } from "../lib/pages.ts";
import { breadcrumbNode, faqNode, jsonLd, serviceNode, type Question } from "../lib/seo.ts";
import { siteOrigin } from "../lib/site.ts";
import { Block, Faq, PageHero } from "./blocks";
import { Close } from "./close";
import { PostGrid } from "./post-card";
import { Breadcrumbs, SitePage } from "./site-page";
import type { StickerName } from "./stickers";

/**
 * A page about one thing rendr does: its title and picture, its sections, its own questions, the posts that belong to
 * it, and links to the others.
 */
export async function ProductPage({ page: key, sticker, title, lede, actions, visual, service, nodes, questions, close, children }: {
  page: Extract<PageKey, "product" | "rendering" | "faceless" | "mcp" | "skill">;
  sticker: StickerName;
  title: string;
  lede: string;
  actions: ReactNode;
  visual?: ReactNode;
  /** What this page sells, for its structured data. */
  service: string;
  nodes?: (origin: string) => Record<string, unknown>[];
  questions: readonly Question[];
  close: { title: string; text: string; actions?: ReactNode };
  children: ReactNode;
}) {
  const page = PAGES[key];
  const origin = await siteOrigin();
  const trail = page === PAGES.product ? [page] : [PAGES.product, page];
  // This page's own posts first.
  const posts = allPosts().sort((a, b) => Number(b.related === page.path) - Number(a.related === page.path)).slice(0, 3);
  const others = PRODUCT_PAGES.filter(other => other !== page);
  return (
    <SitePage current="product" jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trail),
      serviceNode(origin, { name: service, type: page.name, description: page.description, path: page.path }),
      ...(nodes?.(origin) ?? []),
      faqNode(questions),
    ])}>
      <PageHero sticker={sticker} title={title} lede={lede} actions={actions}><Breadcrumbs trail={trail} /></PageHero>
      {visual && <div className="wrap page-visual">{visual}</div>}
      {children}
      {page !== PAGES.product && (
        <nav className="wrap also" aria-label="More of Rendr">
          {others.map(other => <a key={other.path} href={other.path}><b>{other.name}</b> <span>{other.blurb}</span></a>)}
          <a href={PAGES.pricing.path}><b>{PAGES.pricing.name}</b> <span>{PAGES.pricing.blurb}</span></a>
        </nav>
      )}
      {posts.length > 0 && <Block id="guides" title="Read the guides" sticker="book" action={<a className="btn" href={PAGES.blog.path}>All posts</a>}><PostGrid posts={posts} /></Block>}
      <Faq questions={questions} />
      <Close origin={origin} title={close.title} actions={close.actions}>{close.text}</Close>
    </SitePage>
  );
}
