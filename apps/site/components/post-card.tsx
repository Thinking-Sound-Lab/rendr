import { longDate, type Post } from "../lib/blog.ts";

/** A post on the blog's index, the home page and under other posts. */
export function PostCard({ post, level = 3 }: { post: Post; level?: 2 | 3 }) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <article className="post-card">
      <img src={post.cover} alt="" width="1200" height="675" loading="lazy" decoding="async" />
      <p className="post-meta"><span className="tag">{post.tag}</span> <time dateTime={post.date}>{longDate(post.date)}</time></p>
      <Heading><a href={post.path}>{post.title}</a></Heading>
      <p className="post-blurb">{post.description}</p>
    </article>
  );
}

export function PostGrid({ posts, level }: { posts: readonly Post[]; level?: 2 | 3 }) {
  return <div className="post-grid">{posts.map(post => <PostCard key={post.slug} post={post} level={level} />)}</div>;
}
