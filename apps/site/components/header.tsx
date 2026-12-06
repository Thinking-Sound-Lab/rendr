"use client";

import { useRef } from "react";
import { Mark } from "./mark";

const links = [
  ["#product", "Product"],
  ["#pricing", "Pricing"],
  ["#questions", "Questions"],
] as const;

export function Header() {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  return (
    <header className="header site-header" id="top">
      <div className="header-inner">
        <a className="brand" href="#top">
          <Mark size={18} />
          rendr
        </a>
        <nav className="nav" aria-label="page">
          {links.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          <a className="header-link" href="/login">
            Sign in
          </a>
          <a className="pill pill-accent pill-small" href="/dashboard">
            Get started
          </a>
          <details className="nav-menu" ref={menu}>
            <summary className="nav-toggle" aria-label="Menu">
              <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
                <path d="M2 5h12M2 11h12" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </summary>
            <nav className="nav-sheet" aria-label="page">
              {links.map(([href, label]) => (
                <a key={href} href={href} onClick={close}>
                  {label}
                </a>
              ))}
              <a href="/login" onClick={close}>
                Sign in
              </a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
