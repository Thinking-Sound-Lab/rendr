import { PAGES, PRODUCT_PAGES } from "../lib/pages.ts";
import { Mark } from "./mark";

const columns: { title: string; links: (readonly [href: string, label: string])[] }[] = [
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

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        {columns.map((column) => (
          <nav className="footer-col" key={column.title} aria-label={column.title}>
            <p>{column.title}</p>
            {column.links.map(([href, label]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        ))}
        <div className="footer-brand">
          <a className="brand" href="/" aria-label="rendr home">
            <Mark size={54} tone="dark" />
            rendr
          </a>
        </div>
      </div>
      <div className="wrap legal">
        <p>
          © {new Date().getFullYear()} Thinking Sound Lab
          {/* The release this site is, set by .github/workflows/release.yml when it deploys. */}
          {process.env.RENDR_RELEASE ? ` · rendr ${process.env.RENDR_RELEASE}` : null}
        </p>
        <p>YouTube is a trademark of Google LLC, Blender of the Blender Foundation, and Unreal Engine of Epic Games, Inc. rendr is not part of any of them.</p>
      </div>
    </footer>
  );
}
