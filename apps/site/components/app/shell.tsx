import { Fragment, type ReactNode } from "react";

import type { Question } from "../../lib/seo.ts";
import { PAGES } from "../../lib/pages.ts";
import { Icon } from "../icons";
import { Mark } from "../mark";
import { Drop } from "./drop";
import { OfferBar } from "./offer";
import { SearchBox } from "./search-box";
import css from "./shell.module.css";
import { CATEGORIES, SKILLS, skillHref } from "./skills.ts";
import { WaysIn } from "./ways-in";

/** The header's entries, each a link or, with `links`, a menu. `id` is what a page gives as `current`. */
type Section = "skills" | "gpu" | "pricing" | "learn" | "connect" | "billing" | "devices";
type Link = { href: string; label: string; text: string };
/** `groups` are columns of links, each under a title that's a link too. */
interface Entry { id: Section; label: string; href: string; links?: readonly Link[]; groups?: readonly { title: string; href: string; links: readonly Link[] }[] }

const page = ({ path, name, blurb }: { path: string; name: string; blurb: string }) => ({ href: path, label: name, text: blurb });

const PUBLIC: readonly Entry[] = [
  {
    id: "skills", label: "Skills", href: "/",
    groups: CATEGORIES.map(({ id, name }) => ({ title: name, href: `/#${id}`, links: SKILLS.filter(skill => skill.category === name).map(skill => ({ ...page(PAGES[skill.page]), label: skill.name })) })),
  },
  { id: "gpu", label: "Cloud GPUs", href: PAGES.rendering.path },
  { id: "pricing", label: "Pricing", href: PAGES.pricing.path },
  {
    id: "learn", label: "Learn", href: PAGES.blog.path, links: [
      { href: PAGES.product.path, label: "How 3D films get made", text: "From a topic to a finished film" },
      page(PAGES.mcp),
      page(PAGES.faceless),
      page(PAGES.blog),
      { href: "/blog/how-to-start-a-faceless-youtube-channel", label: "Start a faceless channel", text: "A guide to the first videos" },
    ],
  },
];

const SIGNED_IN: readonly Entry[] = [
  { id: "skills", label: "Skills", href: "/dashboard" },
  { id: "connect", label: "Connect", href: "/dashboard?tab=mcp" },
  { id: "gpu", label: "Cloud GPUs", href: "/dashboard?tab=gpu" },
  { id: "billing", label: "Billing", href: "/dashboard?tab=billing" },
  { id: "devices", label: "Devices", href: "/dashboard?tab=devices" },
];

/**
 * The frame of every page: a bar across the top with the logo, the menus and a search, over the page itself. The public pages
 * have the skill's offer above it while that runs, and the ways in at its end. A signed-in person's pages put `account` there
 * instead, and their menus stay in the dashboard. `bare` leaves only the logo and `account`, for the paywall.
 */
export function AppShell({ current, bare = false, account, jsonLd, children }: {
  current?: Section;
  bare?: boolean;
  account?: ReactNode;
  /** The page's structured data, from lib/seo.ts's jsonLd(). */
  jsonLd?: string;
  children: ReactNode;
}) {
  const home = account && !bare ? "/dashboard" : "/";
  const entries = account ? SIGNED_IN : PUBLIC;
  return (
    <div className={account ? `${css.app} ${css.inside}` : css.app}>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <a className="skip" href="#main">Skip to content</a>
      {!account && <OfferBar />}
      <header className={css.top}>
        <a className={css.brand} href={home} aria-label={home === "/" ? "rendr home" : "rendr dashboard"}><Mark size={32} />rendr</a>
        {!bare && (
          <>
            <nav className={css.nav} aria-label="Main">
              {entries.map(({ id, label, href, links, groups }) => groups ? (
                <Drop key={id} className={css.drop} label={label} current={current === id}>
                  <div className={`${css.menu} ${css.groups}`}>
                    {groups.map(({ title, href, links }) => (
                      <div key={title}><p><a href={href}>{title}<Icon name="right" size={12} /></a></p>{links.map(link => <MenuLink key={link.href} {...link} />)}</div>
                    ))}
                  </div>
                </Drop>
              ) : links ? (
                <Drop key={id} className={css.drop} label={label} current={current === id}>
                  <div className={css.menu}>{links.map(link => <MenuLink key={link.href} {...link} />)}</div>
                </Drop>
              ) : <a key={id} href={href} aria-current={current === id ? "page" : undefined}>{label}</a>)}
            </nav>
            <SearchBox action={home} className={css.search} />
          </>
        )}
        <div className={css.ways}>
          {account ?? <WaysIn />}
          {!bare && (
            <Drop className={css.phone} label={<><Icon name="menu" size={20} /><span className="visually-hidden">Menu</span></>}>
              <nav className={css.sheet} aria-label="Menu">
                {entries.map(({ id, label, href, links, groups }) => groups
                  ? <div key={id}>{groups.map(({ title, links }) => <div key={title}><p>{title}</p>{links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</div>)}</div>
                  : links ? <div key={id}><p>{label}</p>{links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</div>
                  : <a key={id} href={href} aria-current={current === id ? "page" : undefined}>{label}</a>)}
                {!account && <a href="/login">Sign in</a>}
              </nav>
            </Drop>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className={css.main}>{children}{account ? <ShortFooter /> : <Footer />}</main>
    </div>
  );
}

function MenuLink({ href, label, text }: Link) {
  return <a href={href}><b>{label}</b><span>{text}</span></a>;
}

/** The release this site is, set by .github/workflows/release.yml when it deploys. */
const RELEASE = process.env.RENDR_RELEASE ? ` · rendr ${process.env.RENDR_RELEASE}` : null;

/** The site's links, at the foot of every public page. */
const FOOTER_LINKS: { title: string; links: (readonly [href: string, label: string])[] }[] = [
  { title: "Skills", links: [["/", "The whole library"], ...SKILLS.map(skill => [skillHref(skill), skill.name] as const), [PAGES.pricing.path, "Pricing"]] },
  {
    title: "Learn",
    links: [
      [PAGES.product.path, "How 3D films get made"],
      [PAGES.faceless.path, PAGES.faceless.name],
      [PAGES.mcp.path, PAGES.mcp.name],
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
