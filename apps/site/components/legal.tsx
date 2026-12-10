import type { ReactNode } from "react";

import { Footer } from "./footer";
import { Header } from "./header";

/** Who runs rendr, and where to write: the legal pages name both. */
export const OPERATOR = "Thinking Sound Lab";
export const CONTACT = "support@thinkingsoundlab.com";
/** When the Terms and Privacy Policy last changed. Change it with them. */
export const LEGAL_UPDATED = "December 10, 2026";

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

/** A legal page in the site's look: a tall title, the date it changed, a plain summary, contents, then the sections. */
export function LegalPage({
  title,
  summary,
  contents,
  children,
}: {
  title: string;
  summary: ReactNode;
  contents: { id: string; title: string }[];
  children: ReactNode;
}) {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" tabIndex={-1} className="legal-page">
        <div className="wrap legal-grid">
          <div className="legal-head">
            <h1>{title}</h1>
            <p className="legal-updated">Last updated {LEGAL_UPDATED}</p>
            <div className="legal-summary">{summary}</div>
          </div>
          <nav className="legal-contents" aria-label="On this page">
            <p>On this page</p>
            <ol>
              {contents.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>{item.title}</a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="legal-body">{children}</div>
        </div>
      </main>
      <Footer />
    </>
  );
}
