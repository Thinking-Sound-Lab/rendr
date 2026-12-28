"use client";

import { PAGES } from "../../lib/pages.ts";
import { Icon } from "../icons";
import { useSignedIn } from "../use-signed-in.ts";
import { OfferBadge } from "./offer";
import css from "./shell.module.css";

/** The foot of the public pages' sidebar: the prices, and the ways in, or the way back for someone signed in. */
export function SidebarWays() {
  const signedIn = useSignedIn();
  return (
    <div className={css.ways}>
      <a className={css.pricing} href={PAGES.pricing.path}><Icon name="tag" size={18} />Pricing <OfferBadge /></a>
      {signedIn ? (
        <a className={css.start} href="/dashboard"><Icon name="board" size={18} />Dashboard</a>
      ) : (
        <>
          <a className={css.start} href="/dashboard"><Icon name="rocket" size={18} />Get started</a>
          <a className={css.signin} href="/login"><Icon name="enter" size={18} />Sign in</a>
        </>
      )}
    </div>
  );
}

/** The same, at the end of the bar on pages without the sidebar. */
export function BarWays() {
  if (useSignedIn()) return <a className={css.button} href="/dashboard">Dashboard</a>;
  return <><a className={css.quiet} href="/login">Sign in</a><a className={css.button} href="/dashboard">Get started</a></>;
}

/** On public pages the session cookie is only a hint. The signed-in page checks Dodo before offering a purchase. */
export function SkillLabel({ price }: { price?: string }) {
  if (useSignedIn()) return "Access the skill";
  return price ? `Buy the skill, ${price}` : "Buy the skill";
}
