import type { ReactNode } from "react";

import css from "./app/reading.module.css";
import { AppShell } from "./app/shell";

/** Who runs rendr, and where to write: the legal pages name both. */
export const OPERATOR = "Thinking Sound Lab";
export const CONTACT = "support@thinkingsoundlab.com";

export function Contact() {
  return <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
}

/** One numbered section of a legal page; its id is what the contents link to. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

/** A legal page: its title, the date it changed, a plain summary, contents, then the sections. */
export function LegalPage({ title, updated, summary, contents, children }: {
  title: string;
  updated: string;
  summary: ReactNode;
  contents: { id: string; title: string }[];
  children: ReactNode;
}) {
  return (
    <AppShell>
      <article className={css.page}>
        <header>
          <h1>{title}</h1>
          <p className={css.lede}>Last updated {updated}</p>
          <div className={css.summary}>{summary}</div>
        </header>
        <div className={css.columns}>
          <nav className={css.aside} aria-label="On this page">
            <p>On this page</p>
            <ol>{contents.map(({ id, title: text }) => <li key={id}><a href={`#${id}`}>{text}</a></li>)}</ol>
          </nav>
          <div className={css.text}>{children}</div>
        </div>
      </article>
    </AppShell>
  );
}
