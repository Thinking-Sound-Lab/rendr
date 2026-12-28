import type { ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { headingId } from "../lib/blog.ts";
import css from "./app/reading.module.css";

/** The words in a rendered heading, for its address. */
export function words(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(words).join("");
  return node && typeof node === "object" && "props" in node ? words((node.props as { children?: ReactNode }).children) : "";
}

/** A post's body. Raw HTML in the Markdown isn't rendered. */
export function PostBody({ children }: { children: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={{
      h2: ({ children: text }) => <h2 id={headingId(words(text))}>{text}</h2>,
      // Wide tables and code scroll by themselves, with the keyboard too.
      table: ({ children: rows }) => <div className={css.scroll} tabIndex={0} role="region" aria-label="Table"><table>{rows}</table></div>,
      pre: ({ children: code }) => <pre tabIndex={0}>{code}</pre>,
    }}>{children}</Markdown>
  );
}
