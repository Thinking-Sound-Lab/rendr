import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Guide } from "../../../components/app/guide";
import { Breadcrumbs, Close } from "../../../components/app/page";
import { PostGrid, PostMeta } from "../../../components/app/posts";
import css from "../../../components/app/reading.module.css";
import { AppShell, ButtonLink, Part } from "../../../components/app/shell";
import { CopyButton } from "../../../components/copy-button";
import { Icon } from "../../../components/icons";
import { PostBody } from "../../../components/markdown";
import { allPosts, AUTHOR, longDate, type Post } from "../../../lib/blog.ts";
import { PAGES, PRODUCT_PAGES, shareImage } from "../../../lib/pages.ts";
import { breadcrumbNode, faqNode, jsonLd, pageMetadata } from "../../../lib/seo.ts";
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
  const data = jsonLd(origin, [
    breadcrumbNode(origin, trail),
    {
      "@type": "BlogPosting", "@id": `${url}#post`, headline: post.title, description: post.description, url, mainEntityOfPage: url,
      image: [origin + post.cover], datePublished: post.date, dateModified: post.updated, articleSection: post.tag, inLanguage: "en",
      author: { "@type": "Organization", name: AUTHOR, url: `${origin}/` }, publisher: { "@id": `${origin}/#org` },
    },
    ...(post.guide ? [faqNode(post.guide.questions)] : []),
  ]);
  const more = <Part id="more" title="More from the blog" action={<ButtonLink href={PAGES.blog.path}>All posts</ButtonLink>}><PostGrid posts={others} /></Part>;
  // A guide has its own way on at its end.
  if (post.guide) return <AppShell current="learn" jsonLd={data}><Guide post={post} guide={post.guide} above={<Breadcrumbs trail={trail} />} />{more}</AppShell>;
  return (
    <AppShell current="learn" jsonLd={data}>
      <article className={css.page}>
        <header>
          <Breadcrumbs trail={trail} />
          <h1>{post.title}</h1>
          <p className={css.lede}>{post.description}</p>
          <PostMeta post={post}>
            <span>{AUTHOR}</span><span>{post.minutes} min read</span>
            {post.updated !== post.date && <span>Updated <time dateTime={post.updated}>{longDate(post.updated)}</time></span>}
          </PostMeta>
        </header>
        <img className={css.cover} src={post.cover} alt={post.coverAlt} width="1200" height="675" fetchPriority="high" />
        <div className={css.columns}>
          <aside className={css.aside}>
            <nav aria-label="Contents">
              <p>Contents</p>
              <ol>{post.headings.map(({ id, text }) => <li key={id}><a href={`#${id}`}>{text}</a></li>)}</ol>
            </nav>
            <div className={css.share}>
              <p>Share</p>
              <a href={`https://x.com/intent/post?${share}&text=${encodeURIComponent(post.title)}`} target="_blank" rel="noopener noreferrer">X</a>
              <a href={`https://www.linkedin.com/sharing/share-offsite/?${share}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
              <CopyButton value={url} text="Copy link" className="" />
            </div>
          </aside>
          <div className={css.text}>
            <PostBody>{post.body}</PostBody>
            {product && <a className={css.next} href={product.path}><span>{product.blurb}</span> <b>{product.name}<Icon name="right" size={16} /></b></a>}
          </div>
        </div>
      </article>
      {more}
      {post.related === PAGES.faceless.path ? <Close origin={origin} /> : (
        <Close origin={origin} title="Give your agent a cloud GPU">Connect Rendr to your agent, describe what you want to see, and review the estimate before anything renders.</Close>
      )}
    </AppShell>
  );
}
