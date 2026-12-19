"use client";

import { useEffect, useRef, useState } from "react";

import { PAGES, PRODUCT_PAGES } from "../lib/pages.ts";
import { Mark } from "./mark";

/** The parts of the site the menu names, for marking the one a page is in. */
export type Section = "product" | "game" | "pricing" | "blog";

export function Header({ current }: { current?: Section }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const group = useRef<HTMLDivElement>(null);
  // Escape puts the Product menu away, if it's showing, until the pointer or focus leaves it.
  const [dismissed, dismiss] = useState(false);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  // The phone menu closes on Escape and on a tap anywhere outside it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (group.current?.matches(":hover, :focus-within")) dismiss(true);
      if (menu.current?.open) {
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

  const link = (page: (typeof PAGES)[Section], section: Section) => (
    <a href={page.path} data-current={current === section || undefined}>{page.name}</a>
  );
  return (
    <header className="site-header" id="top">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="rendr home">
          <Mark size={40} tone="dark" />
          rendr
        </a>
        <nav className="nav" aria-label="Main">
          <div className="nav-group" ref={group} data-dismissed={dismissed || undefined} onPointerLeave={() => dismiss(false)}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(false); }}>
            {link(PAGES.product, "product")}
            <svg className="nav-caret" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
            <div className="nav-drop">
              {[...PRODUCT_PAGES, PAGES.product].map(page => (
                <a key={page.path} href={page.path}>
                  <b>{page === PAGES.product ? "Overview" : page.name}</b> <span>{page.blurb}</span>
                </a>
              ))}
            </div>
          </div>
          {link(PAGES.game, "game")}
          {link(PAGES.pricing, "pricing")}
          {link(PAGES.blog, "blog")}
        </nav>
        <div className="header-actions">
          <a className="header-login" href="/login">Sign in</a>
          <a className="btn btn-small btn-mark" href="/dashboard">Get started</a>
          <details className="nav-menu" ref={menu}>
            <summary className="nav-toggle" aria-label="Menu">
              <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
                <path d="M2 5h12M2 11h12" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </summary>
            <nav className="nav-sheet" aria-label="Menu">
              <a href={PAGES.product.path} onClick={close}>{PAGES.product.name}</a>
              {PRODUCT_PAGES.map(page => <a className="nav-sub" key={page.path} href={page.path} onClick={close}>{page.name}</a>)}
              <a href={PAGES.game.path} onClick={close}>{PAGES.game.name}</a>
              <a href={PAGES.pricing.path} onClick={close}>{PAGES.pricing.name}</a>
              <a href={PAGES.blog.path} onClick={close}>{PAGES.blog.name}</a>
              <a href="/login" onClick={close}>Sign in</a>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
