"use client";

import { useEffect, useState } from "react";

import { SKILL_LINKS, SKILL_THANKS, type SkillAction } from "../../lib/skill-links.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import { useSignedIn } from "../use-signed-in.ts";
import css from "./shell.module.css";

function isSkillAction(value: unknown): value is SkillAction {
  return typeof value === "string" && Object.hasOwn(SKILL_LINKS, value);
}

// Both buttons on the product page can share a request. Never cache the result across visits.
let pending: Promise<SkillAction> | undefined;
async function checkSkill(): Promise<SkillAction> {
  try {
    const response = await fetch("/api/skill", { cache: "no-store" });
    if (!response.ok) return "unavailable";
    const { action } = await response.json();
    return isSkillAction(action) ? action : "unavailable";
  } catch {
    return "unavailable";
  } finally {
    pending = undefined;
  }
}

/** A cookie only tells us to ask. The server checks the account before we offer its download or plan. */
export function SkillLink({ cardClass, recovery = false }: { cardClass?: string; recovery?: boolean }) {
  const signedIn = useSignedIn();
  const [checked, setChecked] = useState<SkillAction>();
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    const refresh = () => {
      if (document.hidden) return;
      pending ??= checkSkill();
      void pending.then(action => { if (active) setChecked(action); });
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [signedIn]);

  const action = signedIn ? checked : "buy";
  const className = cardClass ?? `${css.button} ${css.primary}`;
  if (!action) return <span className={className} aria-busy="true">Checking access…</span>;
  const { label, href } = SKILL_LINKS[action];
  return (
    <>
      <a className={className} href={href}>{action === "buy" && !cardClass ? `${label}, ${SKILL_PRICE}` : label}</a>
      {recovery && action === "buy" && <a className={css.button} href={SKILL_THANKS}>Already bought it?</a>}
      {recovery && action === "download" && <a className={css.button} href={`${SKILL_THANKS}#install`}>Installation instructions</a>}
    </>
  );
}
