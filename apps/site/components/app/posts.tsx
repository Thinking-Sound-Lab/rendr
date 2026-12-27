import type { ReactNode } from "react";

import { longDate, type Post } from "../../lib/blog.ts";
import css from "./reading.module.css";

/** What a post is about and when it went up. */
export function PostMeta({ post, children }: { post: Post; children?: ReactNode }) {
  return <p className={css.meta}><span>{post.tag}</span> <time dateTime={post.date}>{longDate(post.date)}</time>{children}</p>;
}

/** Posts side by side, on the blog's index, the product pages and under other posts. `level` is their titles' heading. */
export function PostGrid({ posts, level = 3 }: { posts: readonly Post[]; level?: 2 | 3 }) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className={css.posts}>
      {posts.map(post => (
        <article key={post.slug}>
          <img src={post.cover} alt="" width="1200" height="675" loading="lazy" decoding="async" />
          <PostMeta post={post} />
          <Heading><a href={post.path}>{post.title}</a></Heading>
          <p>{post.description}</p>
        </article>
      ))}
    </div>
  );
}
