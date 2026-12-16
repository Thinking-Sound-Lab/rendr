"use client";

import { useEffect, useRef } from "react";
import { CopyButton } from "./copy-button";
import { Mark } from "./mark";

const links = [
  ["/#how", "How it works"],
  ["/#product", "Rendr GPU"],
  ["/#pricing", "Pricing"],
  ["/#questions", "Questions"],
  ["/login", "Sign in"],
] as const;

export function Header({ mcpUrl }: { mcpUrl?: string }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  // The phone menu closes on Escape and on a tap anywhere outside it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  return (
    <header className="site-header" id="top">
      <div className="header-inner">
        <a className="brand" href="/#top" aria-label="rendr home">
          <Mark size={40} tone="dark" />
          rendr
        </a>
        <nav className="nav" aria-label="Main">
          {links.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="header-actions">
          {mcpUrl ? (
            <CopyButton value={mcpUrl} text="Copy MCP URL" className="btn btn-small btn-light header-mcp" />
          ) : (
            <a className="btn btn-small btn-light" href="/dashboard">Get started</a>
          )}
          <details className="nav-menu" ref={menu}>
            <summary className="nav-toggle" aria-label="Menu">
              <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
                <path d="M2 5h12M2 11h12" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </summary>
            <nav className="nav-sheet" aria-label="Menu">
              {links.map(([href, label]) => (
                <a key={href} href={href} onClick={close}>
                  {label}
                </a>
              ))}
              <a href="/dashboard" onClick={close}>
                Get started
              </a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
