import type { Currency, Plan } from "@rendr/core/account";
import type { ReactNode } from "react";

import { PAGES } from "../lib/pages.ts";
import { planPoints } from "../lib/plan-options.ts";
import "./plans.css";

/** One line of what a plan or the skill gives, ticked, or crossed and greyed when it's missing. */
function Point({ missing = false, children }: { missing?: boolean; children: ReactNode }) {
  return (
    <li data-missing={missing || undefined}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={missing ? "m4 4 8 8M12 4l-8 8" : "m2.5 8.5 3.5 3.5 7.5-8"} />
      </svg>
      <span>{missing && <span className="visually-hidden">Not included: </span>}{children}</span>
    </li>
  );
}

/** What a plan gives, on the home page, the pricing page and Billing. */
export function PlanGives({ id, currency }: { id: Plan; currency: Currency }) {
  const [first, ...rest] = planPoints(id, currency);
  return (
    <ul className="plan-gives">
      <Point><b>{first}</b></Point>
      {rest.map(point => <Point key={point}>{point}</Point>)}
    </ul>
  );
}

/** What the 3D animation skill gives, and what only a plan does. */
export function SkillGives() {
  return (
    <ul className="plan-gives">
      <Point><a href={PAGES.skill.path}><b>Two skills for Claude or Codex</b></a></Point>
      <Point>Your own computer and voice</Point>
      <Point missing>Credits and cloud GPUs</Point>
      <Point missing>AI voiceover</Point>
      <Point missing>Updates and new skills</Point>
    </ul>
  );
}
