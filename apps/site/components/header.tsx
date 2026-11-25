"use client";

import { useRef } from "react";
import { Mark } from "./mark";

const links = [
  ["#product", "product"],
  ["#cli", "cli"],
  ["#prices", "prices"],
] as const;

export function Header() {
  const menu = useRef<HTMLDetailsElement>(null);

  return (
    <header className="header" id="top">
      <a className="brand" href="#top">
        <Mark />
        rendr
      </a>
      <div className="header-actions">
        <details className="nav-menu" ref={menu}>
          <summary className="nav-toggle">menu</summary>
          <nav className="nav" aria-label="page">
            {links.map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => {
                  if (menu.current) menu.current.open = false;
                }}
              >
                {label}
              </a>
            ))}
          </nav>
        </details>
        <a className="header-cta" href="/dashboard">
          sign in
        </a>
      </div>
    </header>
  );
}
