import type { Metadata } from "next";

import { Block, PageHero } from "../../components/blocks";
import { Close } from "../../components/close";
import { PostGrid } from "../../components/post-card";
import { Breadcrumbs, SitePage } from "../../components/site-page";
import { allPosts, longDate } from "../../lib/blog.ts";
import { PAGES, PRODUCT_PAGES } from "../../lib/pages.ts";
import { breadcrumbNode, jsonLd, metadataFor } from "../../lib/seo.ts";
import { siteOrigin } from "../../lib/site.ts";

export const metadata: Metadata = metadataFor("blog");

export default async function Page() {
  const origin = await siteOrigin();
  const posts = allPosts();
  const [latest, ...rest] = posts;
  const trail = [PAGES.blog];
  return (
    <SitePage current="blog" jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trail),
      {
        "@type": "Blog", "@id": `${origin}/blog#blog`, name: "Rendr blog", description: PAGES.blog.description, url: `${origin}/blog`,
        publisher: { "@id": `${origin}/#org` },
        blogPost: posts.map(post => ({ "@type": "BlogPosting", headline: post.title, url: origin + post.path, datePublished: post.date })),
      },
    ])}>
      <PageHero sticker="book" title="Notes from the render room"
        lede="Practical guides to running a faceless YouTube channel in 3D, making videos with AI agents and rendering in Blender."
        actions={<a className="btn" href="/feed.xml">Subscribe by RSS</a>}>
        <Breadcrumbs trail={trail} />
      </PageHero>
      {latest && (
        <article className="wrap featured">
          <img src={latest.cover} alt="" width="1200" height="675" fetchPriority="high" />
          <div>
            <p className="post-meta"><span className="tag">{latest.tag}</span> <time dateTime={latest.date}>{longDate(latest.date)}</time></p>
            <h2><a href={latest.path}>{latest.title}</a></h2>
            <p>{latest.description}</p>
          </div>
        </article>
      )}
      {rest.length > 0 && <section className="wrap post-list" aria-label="More posts"><PostGrid posts={rest} level={2} /></section>}
      <Block id="topics" title="See what Rendr does" sticker="film">
        <nav className="also" aria-label="Product">
          {PRODUCT_PAGES.map(page => <a key={page.path} href={page.path}><b>{page.name}</b> <span>{page.blurb}</span></a>)}
        </nav>
      </Block>
      <Close origin={origin} />
    </SitePage>
  );
}
