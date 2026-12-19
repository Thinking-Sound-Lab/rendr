import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Block } from "../../../components/blocks";
import { Close } from "../../../components/close";
import { CopyButton } from "../../../components/copy-button";
import { PostBody } from "../../../components/markdown";
import { PostGrid } from "../../../components/post-card";
import { Breadcrumbs, SitePage } from "../../../components/site-page";
import { allPosts, AUTHOR, longDate, type Post } from "../../../lib/blog.ts";
import { PAGES, PRODUCT_PAGES, shareImage } from "../../../lib/pages.ts";
import { breadcrumbNode, jsonLd, pageMetadata } from "../../../lib/seo.ts";
import { siteOrigin } from "../../../lib/site.ts";

/** Every post is built with the site; any other address is a 404. */
export const dynamicParams = false;
export function generateStaticParams() {
  return allPosts().map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

async function find(params: Props["params"]): Promise<{ post: Post; posts: Post[] }> {
  const { slug } = await params;
  const posts = allPosts();
  const post = posts.find(each => each.slug === slug);
  if (!post) notFound();
  return { post, posts };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { post } = await find(params);
  return pageMetadata({
    path: post.path, title: `${post.title} | Rendr`, description: post.description, image: shareImage(`blog-${post.slug}`), imageAlt: post.title,
    article: { published: post.date, updated: post.updated, section: post.tag, author: AUTHOR },
  });
}

export default async function Page({ params }: Props) {
  const { post, posts } = await find(params);
  const origin = await siteOrigin();
  const url = origin + post.path;
  const trail = [PAGES.blog, { name: post.title, path: post.path }];
  const product = PRODUCT_PAGES.find(page => page.path === post.related);
  // Posts about the same part of rendr first.
  const others = posts.filter(each => each !== post).sort((a, b) => Number(b.related === post.related) - Number(a.related === post.related)).slice(0, 3);
  const share = `url=${encodeURIComponent(url)}`;
  return (
    <SitePage current="blog" jsonLd={jsonLd(origin, [
      breadcrumbNode(origin, trail),
      {
        "@type": "BlogPosting", "@id": `${url}#post`, headline: post.title, description: post.description, url, mainEntityOfPage: url,
        image: [origin + post.cover], datePublished: post.date, dateModified: post.updated, articleSection: post.tag, inLanguage: "en",
        author: { "@type": "Organization", name: AUTHOR, url: `${origin}/` }, publisher: { "@id": `${origin}/#org` },
      },
    ])}>
      <article className="wrap post">
        <header className="post-head">
          <Breadcrumbs trail={trail} />
          <h1>{post.title}</h1>
          <p className="lede">{post.description}</p>
          <p className="post-meta">
            <span className="tag">{post.tag}</span> <span>{AUTHOR}</span> <time dateTime={post.date}>{longDate(post.date)}</time> <span>{post.minutes} min read</span>
            {post.updated !== post.date && <span>Updated <time dateTime={post.updated}>{longDate(post.updated)}</time></span>}
          </p>
        </header>
        <img className="post-cover" src={post.cover} alt={post.coverAlt} width="1200" height="675" fetchPriority="high" />
        <aside className="post-side">
          <nav aria-label="Contents">
            <p>Contents</p>
            <ol>{post.headings.map(({ id, text }) => <li key={id}><a href={`#${id}`}>{text}</a></li>)}</ol>
          </nav>
          <p className="post-share">
            <b>Share</b>
            <a href={`https://x.com/intent/post?${share}&text=${encodeURIComponent(post.title)}`} target="_blank" rel="noopener noreferrer">X</a>
            <a href={`https://www.linkedin.com/sharing/share-offsite/?${share}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
            <CopyButton value={url} text="Copy link" className="sample-copy" />
          </p>
        </aside>
        <div className="post-body">
          <PostBody>{post.body}</PostBody>
          {product && (
            <a className="post-next" href={product.path}><span>{product.blurb}</span> <b>{product.name}</b></a>
          )}
        </div>
      </article>
      <Block id="more" title="More from the blog" sticker="book" action={<a className="btn" href={PAGES.blog.path}>All posts</a>}><PostGrid posts={others} /></Block>
      {post.related === PAGES.faceless.path ? <Close origin={origin} /> : (
        <Close origin={origin} title="Give your agent a cloud GPU">Connect Rendr to Claude or Codex, describe what you want to see, and review the estimate before anything renders.</Close>
      )}
    </SitePage>
  );
}
