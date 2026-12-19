import type { ReactNode } from "react";

import type { Question } from "../lib/seo.ts";
import { Sticker, type StickerName } from "./stickers";

/* What the public pages are built from: a title, sections, comic panels and questions. */

export function PageHero({ id = "page-title", title, lede, sticker, actions, centered = false, children }: {
  id?: string;
  title: ReactNode;
  lede: ReactNode;
  sticker?: StickerName;
  actions?: ReactNode;
  centered?: boolean;
  /** Above the title: the breadcrumbs. */
  children?: ReactNode;
}) {
  return (
    <header className={centered ? "wrap page-hero page-hero-center" : "wrap page-hero"}>
      {children}
      {sticker && <Sticker name={sticker} />}
      <h1 id={id}>{title}</h1>
      <div className="page-hero-row">
        <p className="lede">{lede}</p>
        {actions && <div className="page-hero-actions">{actions}</div>}
      </div>
    </header>
  );
}

/** A section: the mascot's sticker, a tall title, a line of typewriter text, and the way on at the right. */
export function Block({ id, title, lede, sticker, action, children }: {
  id: string;
  title: ReactNode;
  lede?: ReactNode;
  sticker?: StickerName;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section" id={id} aria-labelledby={`${id}-title`}>
      <div className="wrap">
        <div className="block-head">
          {sticker && <Sticker name={sticker} />}
          <h2 id={`${id}-title`}>{title}</h2>
          {(lede || action) && (
            <div className="page-hero-row">
              {lede && <p className="lede">{lede}</p>}
              {action && <div className="page-hero-actions">{action}</div>}
            </div>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

/** A row of comic panels. Rows lean one way and then the other. */
export function PanelRow({ flip = false, children }: { flip?: boolean; children: ReactNode }) {
  return <div className={flip ? "panel-row panel-row-flip" : "panel-row"}>{children}</div>;
}

export function Panel({ art, title, children, href, link }: {
  art?: ReactNode;
  title: string;
  children: ReactNode;
  /** Where the panel leads, and what its link says. */
  href?: string;
  link?: string;
}) {
  return (
    <article className="panel">
      <div className="panel-inner">
        {art && <div className="panel-art">{art}</div>}
        <div className="panel-body">
          <h3>{title}</h3> <p className="panel-text">{children}</p>
          {href && <a className="more" href={href}>{link}</a>}
        </div>
      </div>
    </article>
  );
}

/** A still from a render, over one of the ink drawings. `tall` is for frames of a Short. */
export function Still({ src, alt, ink, tall = false }: { src: string; alt: string; ink?: string; tall?: boolean }) {
  return (
    <>
      {ink && <img className="panel-ink" src={ink} alt="" width="1600" height="900" loading="lazy" decoding="async" />}
      <span className={tall ? "panel-still panel-still-tall" : "panel-still"}>
        <img src={src} alt={alt} width={tall ? 540 : 1280} height={tall ? 960 : 720} loading="lazy" decoding="async" />
      </span>
    </>
  );
}

/** A window of text: a prompt, or what a command prints. */
export function Window({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="window">
      <p className="window-bar"><i /><i /><i /><span>{title}</span></p>
      <pre className="prompt-text" tabIndex={0} aria-label={title}>{children}</pre>
      {foot && <div className="window-foot">{foot}</div>}
    </div>
  );
}

/** The page's questions. Give the same list to faqNode() so its structured data matches. */
export function Faq({ questions, id = "questions", title = "Frequently asked questions" }: { questions: readonly Question[]; id?: string; title?: string }) {
  return (
    <Block id={id} title={title} sticker="question">
      <div className="faq">
        {questions.map(({ q, a }) => (
          <details key={q}>
            <summary><h3>{q}</h3><span className="faq-icon" aria-hidden="true" /></summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </Block>
  );
}

/** A strip of one of the ink drawings, from edge to edge. */
export function InkStrip({ src = "/art/skyline.webp", width = 1920, height = 540 }: { src?: string; width?: number; height?: number }) {
  return <div className="ink-strip" aria-hidden="true"><img src={src} alt="" width={width} height={height} loading="lazy" decoding="async" /></div>;
}
