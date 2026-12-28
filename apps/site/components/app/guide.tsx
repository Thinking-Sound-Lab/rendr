import { Children, type CSSProperties, type ReactNode } from "react";
import Markdown, { type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";

import { headingId, longDate, type GuideParts, type Post } from "../../lib/blog.ts";
import { pictureSize } from "../../lib/pictures.ts";
import { CopyButton } from "../copy-button";
import { words } from "../markdown";
import css from "./guide.module.css";
import { SilentLoop } from "./loop";

/*
 * A step-by-step guide (`layout: guide` in lib/blog.ts): one column with its title over it, prompts to copy, and what each
 * step made. It's written in Markdown like any other post, where these mean something of their own:
 *
 *   ```prompt               a prompt with a button that copies it. Words after `prompt` replace its title.
 *   ![alt](file "caption")  on lines of their own: a figure. Several pictures stand side by side.
 *   ![alt](file) text       a small picture beside the text
 *   *a whole paragraph*     a note, smaller and softer
 *   > Text [Link](/)        the way on, as an orange strip with a button
 *
 * A guide's files are in public/blog/<its address>/, and the Markdown names them without the folder. `x.mp4` has controls
 * and sound, `x-loop.mp4` is silent and plays by itself, and both need their still, `x.jpg`. A picture taller than it's wide
 * stands like a phone, and a PNG is a drawing on white, so it gets a frame.
 */

type Element = NonNullable<ExtraProps["node"]>;
const isElement = (node: Element["children"][number], tag: string): node is Element => node.type === "element" && node.tagName === tag;
const isSpace = (node: Element["children"][number]) => node.type === "text" && !node.value.trim();

/** One of the guide's files: a picture, a clip or a recording. */
function Media({ src, alt, first }: { src: string; alt: string; first: boolean }) {
  if (src.endsWith(".mp3")) return <audio controls preload="none" src={src} aria-label={alt} />;
  const clip = src.endsWith(".mp4");
  const poster = src.replace(/\.mp4$/, ".jpg");
  const size = pictureSize(poster);
  const className = size.height > size.width ? css.tall : src.endsWith(".png") ? css.sheet : undefined;
  if (src.endsWith("-loop.mp4")) return <SilentLoop src={src} poster={poster} {...size} className={className} label={alt} />;
  if (clip) return <video controls playsInline preload="metadata" src={src} poster={poster} {...size} className={className} aria-label={alt} />;
  return <img src={src} alt={alt} {...size} className={className} {...(first ? { fetchPriority: "high" } : { loading: "lazy", decoding: "async" })} />;
}

/** A paragraph, which may be a figure, a picture beside its text, or a note. */
function Paragraph({ node, children }: { node: Element; children?: ReactNode }) {
  const parts = node.children.filter(part => !isSpace(part));
  const media = parts.filter(part => isElement(part, "img"));
  if (media.length === 0) return <p className={parts.length === 1 && isElement(parts[0]!, "em") ? css.note : undefined}>{children}</p>;
  if (media.length < parts.length) {
    const [picture, ...text] = Children.toArray(children);
    return <div className={css.beat}>{picture}<p>{text}</p></div>;
  }
  const files = media.map(({ properties }) => String(properties.src));
  const caption = media.at(-1)!.properties.title;
  const row = files.length > 1 && files.every(file => /\.(jpg|png)$/.test(file));
  return (
    <figure>
      {row ? <div className={css.row} style={{ "--n": files.length } as CSSProperties}>{children}</div> : children}
      {caption && <figcaption>{String(caption)}</figcaption>}
    </figure>
  );
}

/** What a step says to paste, as it's copied. Other code is only code. */
function Code({ node, children }: { node: Element; children?: ReactNode }) {
  const code = node.children.find(part => isElement(part, "code"));
  const names = code?.properties.className;
  if (!code || !Array.isArray(names) || !names.includes("language-prompt")) return <pre className={css.code} tabIndex={0}>{children}</pre>;
  const prompt = code.children.map(part => (part.type === "text" ? part.value : "")).join("").trimEnd();
  const title = (code.data as { meta?: string | null } | undefined)?.meta || "Prompt";
  return (
    <div className={css.prompt}>
      <div><span>{title}</span><CopyButton value={prompt} text="Copy" className="" /></div>
      <pre>{prompt}</pre>
    </div>
  );
}

/** Each row's first cell is what the row is about, for screen readers. */
function rowHeadings() {
  return (tree: { children: unknown[] }) => {
    const all = (nodes: unknown[], tag: string) => (nodes as Element[]).filter(node => isElement(node, tag));
    for (const row of all(tree.children, "table").flatMap(table => all(table.children, "tbody")).flatMap(body => all(body.children, "tr"))) {
      const cell = all(row.children, "td")[0];
      if (cell) Object.assign(cell, { tagName: "th", properties: { ...cell.properties, scope: "row" } });
    }
  };
}

export function Guide({ post, guide, above }: { post: Post; guide: GuideParts; above?: ReactNode }) {
  return (
    <article className={css.guide}>
      {above}
      <p className={css.date}>
        <time dateTime={post.date}>{longDate(post.date, "short")}</time> · {post.minutes} min read
        {post.updated !== post.date && <> · Updated <time dateTime={post.updated}>{longDate(post.updated, "short")}</time></>}
      </p>
      <h1>{post.title}</h1>
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rowHeadings]}
        components={{
          h2: ({ children }) => <h2 id={headingId(words(children))}>{children}</h2>,
          h3: ({ children }) => <h3 id={headingId(words(children))}>{children}</h3>,
          p: ({ node, children }) => <Paragraph node={node!}>{children}</Paragraph>,
          img: ({ node, src, alt = "" }) => <Media src={`${post.path}/${String(src)}`} alt={alt} first={node?.position?.start.offset === 0} />,
          pre: ({ node, children }) => <Code node={node!}>{children}</Code>,
          table: ({ children }) => <div className={css.table} tabIndex={0} role="region" aria-label="Table"><table>{children}</table></div>,
          blockquote: ({ children }) => <aside className={css.cta}>{children}</aside>,
        }}
      >{guide.steps}</Markdown>
      <section className={css.faq} aria-labelledby={headingId(guide.asked)}>
        <h2 id={headingId(guide.asked)}>{guide.asked}</h2>
        {guide.questions.map(({ q, a }) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>
      {guide.smallPrint && <p className={css.small}>{guide.smallPrint}</p>}
    </article>
  );
}
