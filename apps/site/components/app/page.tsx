import type { ReactNode } from "react";

import { PAGES, PRODUCT_PAGES } from "../../lib/pages.ts";
import { CopyButton } from "../copy-button";
import { Icon } from "../icons";
import { Mark } from "../mark";
import { film as named, still } from "./films.ts";
import css from "./page.module.css";
import { ButtonLink } from "./shell";
import shell from "./shell.module.css";

/* What the product pages and the blog are built from, on top of shell.tsx's own parts. */

export type Trail = readonly { name: string; path: string }[];

/** Where the page is, above its title. The last one is the page itself. */
export function Breadcrumbs({ trail }: { trail: Trail }) {
  return (
    <nav className={css.crumbs} aria-label="Breadcrumb">
      <ol>
        <li><a href="/">Home</a></li>
        {trail.map(({ name, path }, index) => (
          <li key={path}>{index === trail.length - 1 ? <span aria-current="page">{name}</span> : <a href={path}>{name}</a>}</li>
        ))}
      </ol>
    </nav>
  );
}

/** The top of a page: where it is, its title, a line under it and the way on. */
export function PageHead({ trail, title, lede, actions }: { trail?: Trail; title: ReactNode; lede: ReactNode; actions?: ReactNode }) {
  return (
    <header className={css.head}>
      {trail && <Breadcrumbs trail={trail} />}
      <h1 id="page-title">{title}</h1>
      <p>{lede}</p>
      {actions && <div className={css.actions}>{actions}</div>}
    </header>
  );
}

/** What comes straight after a page's title, without one of its own. */
export function Visual({ children, note }: { children: ReactNode; note?: string }) {
  return <div className={css.visual}>{children}{note && <p>{note}</p>}</div>;
}

/** A frame of one of rendr's films, for a feature's picture. Those of a Short stand like a phone. */
export function Shot({ name, alt }: { name: string; alt: string }) {
  const film = named(name);
  return <img className={film.wide ? css.wide : css.tall} src={still(film)} alt={alt} width={film.wide ? 960 : 540} height={film.wide ? 540 : 960} loading="lazy" decoding="async" />;
}

/** Things rendr does, each with a picture. With `href`, the whole card leads there. */
export function Features({ items }: { items: readonly { title: string; text: ReactNode; art: ReactNode; href?: string }[] }) {
  return (
    <ul className={css.features}>
      {items.map(({ title, text, art, href }) => (
        <li key={title}>
          <div className={css.art}>{art}</div>
          <h3>{href ? <a href={href}>{title}<Icon name="right" size={15} /></a> : title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** Steps or rules, numbered, each on a line of its own. */
export function Points({ items }: { items: readonly (readonly [title: string, text: string])[] }) {
  return <ol className={css.points}>{items.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>;
}

/** Something to paste, whole, with the button that copies it. `main` makes that the page's orange one. */
export function Paste({ title, value, label = "Copy prompt", main = false, children }: { title: string; value: string; label?: string; main?: boolean; children?: ReactNode }) {
  return (
    <div className={css.paste}>
      <div><h3>{title}</h3><CopyButton value={value} text={label} className={main ? `${shell.button} ${shell.primary}` : shell.button} /></div>
      <pre tabIndex={0} aria-label={title}>{value}</pre>
      {children && <p>{children}</p>}
    </div>
  );
}

/** Prompts to try: what each is about, the idea, and a button that copies the whole prompt. */
export function Prompts({ items }: { items: readonly { name: string; idea: string; prompt: string }[] }) {
  return (
    <ul className={css.prompts}>
      {items.map(({ name, idea, prompt }) => (
        <li key={name}><h3>{name}</h3><p>{idea}</p><CopyButton value={prompt} text="Copy prompt" className={css.copy} /></li>
      ))}
    </ul>
  );
}

/** The other pages about what rendr does. `except` is the one this is on. */
export function MorePages({ except }: { except?: string }) {
  return (
    <nav className={css.more} aria-label="More of Rendr">
      {[...PRODUCT_PAGES, PAGES.pricing].filter(({ path }) => path !== except).map(({ path, name, blurb }) => (
        <a key={path} href={path}><b>{name}</b> <span>{blurb}</span></a>
      ))}
    </nav>
  );
}

/** The end of a page: the way in. `actions` replaces "Get started" and the MCP URL. */
export function Close({ origin, title = "Start your 3D channel", children, actions }: { origin: string; title?: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={css.close} aria-labelledby="close-title">
      <Mark size={46} />
      <h2 id="close-title">{title}</h2>
      <p>{children ?? "Connect Rendr to your agent, give it a topic, and read the script and the estimate before anything renders."}</p>
      <div className={css.actions}>
        {actions ?? <><ButtonLink main href="/dashboard">Get started</ButtonLink><CopyButton value={`${origin}/mcp`} text="Copy MCP URL" className={shell.button} /></>}
      </div>
    </section>
  );
}
