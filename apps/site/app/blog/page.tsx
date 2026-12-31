import type { Metadata } from "next";

import { Close, MorePages, PageHead, Visual } from "../../components/app/page";
import { PostGrid, PostMeta } from "../../components/app/posts";
import css from "../../components/app/reading.module.css";
import { AppShell, ButtonLink, Part } from "../../components/app/shell";
import { allPosts } from "../../lib/blog.ts";
import { PAGES } from "../../lib/pages.ts";
import { breadcrumbNode, jsonLd, metadataFor } from "../../lib/seo.ts";
import { siteOrigin } from "../../lib/site.ts";

export const metadata: Metadata = metadataFor("blog");

export default async function Page() {
  const origin = await siteOrigin();
  const posts = allPosts();
  const [latest, ...rest] = posts;
  const trail = [PAGES.blog];
  return (
    <AppShell current="learn" jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trail),
      {
        "@type": "Blog", "@id": `${origin}/blog#blog`, name: "Rendr blog", description: PAGES.blog.description, url: `${origin}/blog`,
        publisher: { "@id": `${origin}/#org` },
        blogPost: posts.map(post => ({ "@type": "BlogPosting", headline: post.title, url: origin + post.path, datePublished: post.date })),
      },
    ])}>
      <PageHead trail={trail} title="Notes from the render room"
        lede="Practical guides to running a faceless YouTube channel in 3D, making videos with AI agents and rendering in Blender."
        actions={<ButtonLink href="/feed.xml">Subscribe by RSS</ButtonLink>} />
      <Visual>
        {latest && (
          <article className={css.latest}>
            <img src={latest.cover} alt="" width="1200" height="675" fetchPriority="high" />
            <div>
              <PostMeta post={latest} />
              <h2><a href={latest.path}>{latest.title}</a></h2>
              <p>{latest.description}</p>
            </div>
          </article>
        )}
        {rest.length > 0 && <section className={css.list} aria-label="More posts"><PostGrid posts={rest} level={2} /></section>}
      </Visual>
      <Part id="topics" title="See what Rendr does"><MorePages /></Part>
      <Close origin={origin} />
    </AppShell>
  );
}
