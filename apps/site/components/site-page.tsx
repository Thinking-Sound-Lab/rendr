import type { ReactNode } from "react";

import { Footer } from "./footer";
import { Header, type Section } from "./header";
import "./site.css";

/** A public page: the header, with the part of the site it's in marked, its content and the footer. */
export function SitePage({ current, className, jsonLd, strip, children }: {
  current?: Section;
  className?: string;
  /** The page's structured data, from lib/seo.ts's jsonLd(). */
  jsonLd?: string;
  /** Above the header, at the very top. It scrolls away, and the header stays. */
  strip?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <a className="skip" href="#main">Skip to content</a>
      {strip}
      <Header current={current} />
      <main id="main" tabIndex={-1} className={className}>{children}</main>
      <Footer />
    </>
  );
}

/** Where the page is, above its title. The last one is the page itself. */
export function Breadcrumbs({ trail }: { trail: readonly { name: string; path: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        {trail.map(({ name, path }, index) => (
          <li key={path}>{index === trail.length - 1 ? <span aria-current="page">{name}</span> : <a href={path}>{name}</a>}</li>
        ))}
      </ol>
    </nav>
  );
}
