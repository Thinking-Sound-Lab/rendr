import { Fragment, type ReactNode } from "react";

import type { Question } from "../../lib/seo.ts";
import { PAGES, PRODUCT_PAGES } from "../../lib/pages.ts";
import { Icon, McpMark } from "../icons";
import { Mark } from "../mark";
import css from "./shell.module.css";
import { BarWays, SidebarWays } from "./ways-in";

/** What rendr is made of, in the sidebar: connecting an agent, and the GPUs. */
export type AppSection = "mcp" | "gpu";

/** Each section's public page (`href`), and where it is once signed in (`inside`). */
const SECTIONS: { id: AppSection; label: string; href: string; inside: string; icon: ReactNode }[] = [
  { id: "mcp", label: "MCP", href: "/", inside: "/dashboard", icon: <McpMark size={17} /> },
  { id: "gpu", label: "GPU", href: PAGES.rendering.path, inside: "/dashboard?tab=gpu", icon: <Icon name="gpu" size={19} /> },
];

/**
 * The frame of every page that looks like the app: a sidebar with rendr's two sections, beside one sheet that holds the page.
 * On a phone the sidebar is a bar across the top. The public pages have the prices and the ways in at its foot. A signed-in person's pages put `account` there instead, and their sections stay in the dashboard.
 * `sidebar={false}` leaves only a bar with the logo and that foot, for pages about buying.
 */
export function AppShell({ current, sidebar = true, account, jsonLd, children }: {
  current?: AppSection;
  sidebar?: boolean;
  account?: ReactNode;
  /** The page's structured data, from lib/seo.ts's jsonLd(). */
  jsonLd?: string;
  children: ReactNode;
}) {
  const brand = <a className={css.brand} href={account && sidebar ? "/dashboard" : "/"} aria-label={account && sidebar ? "rendr dashboard" : "rendr home"}><Mark size={30} />rendr</a>;
  return (
    <div className={[css.app, !sidebar && css.plain, account && css.inside].filter(Boolean).join(" ")}>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <a className="skip" href="#main">Skip to content</a>
      {sidebar ? (
        <header className={css.side}>
          {brand}
          <nav className={css.sections} aria-label="Main">
            {SECTIONS.map(({ id, label, href, inside, icon }) => (
              <a key={id} href={account ? inside : href} aria-current={current === id ? "page" : undefined}>
                <span className={css.tile} data-tile={id}>{icon}</span>
                {label}
              </a>
            ))}
          </nav>
          {account ?? <SidebarWays />}
        </header>
      ) : (
        <header className={css.bar}>{brand}<div>{account ?? <BarWays />}</div></header>
      )}
      <main id="main" tabIndex={-1} className={css.main}>{children}{account ? <ShortFooter /> : <Footer />}</main>
    </div>
  );
}

/** The release this site is, set by .github/workflows/release.yml when it deploys. */
const RELEASE = process.env.RENDR_RELEASE ? ` · rendr ${process.env.RENDR_RELEASE}` : null;

/** The site's links, at the foot of every public page. */
const FOOTER_LINKS: { title: string; links: (readonly [href: string, label: string])[] }[] = [
  { title: "Product", links: [[PAGES.product.path, "How Rendr works"], ...PRODUCT_PAGES.map(page => [page.path, page.name] as const), [PAGES.pricing.path, "Pricing"]] },
  {
    title: "Learn",
    links: [
      [PAGES.blog.path, "Blog"],
      ["/blog/how-to-start-a-faceless-youtube-channel", "Start a faceless channel"],
      ["/blog/faceless-youtube-channel-ideas", "Faceless channel ideas"],
      ["/blog/blender-cloud-rendering-guide", "Guide to cloud rendering"],
      ["/blog/blender-mcp-claude-setup", "Set up Blender MCP"],
      ["/llms.txt", "Rendr for AI agents"],
    ],
  },
  { title: "Account", links: [["/login", "Sign in"], ["/dashboard", "Dashboard"], ["/dashboard?tab=billing", "Billing"]] },
  { title: "Company", links: [["/terms", "Terms"], ["/privacy", "Privacy"], ["mailto:support@thinkingsoundlab.com", "support@thinkingsoundlab.com"]] },
];

function Footer() {
  return (
    <footer className={css.footer}>
      <div className={css.links}>
        {FOOTER_LINKS.map(({ title, links }) => (
          <nav key={title} aria-label={title}>
            <p>{title}</p>
            {/* An address too long for its column breaks after the @. */}
            {links.map(([href, label]) => <a key={href} href={href}>{label.split(/(?<=@)/).map((part, index) => <Fragment key={part}>{index > 0 && <wbr />}{part}</Fragment>)}</a>)}
          </nav>
        ))}
      </div>
      <p className={css.legal}>
        © {new Date().getFullYear()} Thinking Sound Lab{RELEASE}. Claude, ChatGPT, Cursor,
        YouTube, Blender and Unreal Engine are trademarks of their owners. rendr is not part of any of them.
      </p>
    </footer>
  );
}

/** Under a signed-in person's pages: only what they may still need. */
function ShortFooter() {
  return (
    <footer className={`${css.footer} ${css.short}`}>
      <nav aria-label="Help">
        {[[PAGES.pricing.path, "Pricing"], ["/#questions", "Questions"], ["/terms", "Terms"], ["/privacy", "Privacy"]].map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav>
      <p>© {new Date().getFullYear()} Thinking Sound Lab{RELEASE}</p>
    </footer>
  );
}

/** The top of a signed-in person's page. */
export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return <header className={css.title}><h1>{title}</h1>{children && <p>{children}</p>}</header>;
}

/** Something to know before the rest of the page. `bad` is read out by screen readers at once. */
export function Message({ tone = "info", children }: { tone?: "info" | "bad"; children: ReactNode }) {
  return <div className={css.message} data-tone={tone} role={tone === "bad" ? "alert" : "status"}><Icon name={tone === "bad" ? "alert" : "info"} size={18} /><div>{children}</div></div>;
}

/** A part of the page: a title, a line under it, and what it holds. */
export function Part({ id, title, lede, action, children }: { id: string; title: ReactNode; lede?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className={css.part} id={id} aria-labelledby={`${id}-title`}>
      <div className={css.head}>
        <div><h2 id={`${id}-title`}>{title}</h2>{lede && <p>{lede}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A link that looks like a button. `main` is the orange one: one to a page's part. */
export function ButtonLink({ href, main = false, children }: { href: string; main?: boolean; children: ReactNode }) {
  return <a className={main ? `${css.button} ${css.primary}` : css.button} href={href}>{children}</a>;
}

/** The page's questions. Give the same list to faqNode() so its structured data matches. */
export function Questions({ questions, title = "Questions" }: { questions: readonly Question[]; title?: string }) {
  return (
    <Part id="questions" title={title}>
      <div className={css.questions}>
        {questions.map(({ q, a }) => (
          <details key={q}>
            <summary><h3>{q}</h3><Icon name="down" /></summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </Part>
  );
}

/** Cards of a short title and a line, side by side: as many as fit, or in `columns` of three. */
export function Cards({ items, columns }: { items: readonly { title: ReactNode; text: ReactNode; figure?: string; code?: string }[]; columns?: 3 }) {
  return (
    <ul className={css.cards} data-columns={columns}>
      {items.map(({ title, text, figure, code }, index) => (
        <li key={index}>
          {figure && <p className={css.figure}>{figure}</p>}
          <h3>{title}</h3><p>{text}</p>
          {code && <code>{code.split(" ").map((word, at) => <span key={at}>{word} </span>)}</code>}
        </li>
      ))}
    </ul>
  );
}
