import { Mark } from "./mark";

const columns = [
  { title: "Product", links: [["#how", "How it works"], ["#pricing", "Pricing"], ["#safety", "Safety"], ["#questions", "Questions"], ["/llms.txt", "rendr for AI agents"]] },
  { title: "Account", links: [["/login", "Sign in"], ["/dashboard", "Dashboard"]] },
] as const;

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <a className="brand" href="#top">
            <Mark size={30} tone="dark" />
            rendr
          </a>
          <p>© {new Date().getFullYear()} rendr</p>
        </div>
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
      </div>
      <p className="wrap legal">Blender is a trademark of the Blender Foundation. rendr is not part of it.</p>
    </footer>
  );
}
