"use client";

import { useActionState } from "react";

import { buySkill } from "./actions.ts";

/** The way to Dodo's checkout. The page stays built ahead of time, so a problem is said here rather than in its address. */
export function BuySkill({ children, className = "btn btn-ink" }: { children: string; className?: string }) {
  const [problem, buy, pending] = useActionState(buySkill, "");
  return (
    <form action={buy} className="buy-skill">
      <button type="submit" className={className} disabled={pending}>{pending ? "Opening checkout…" : children}</button>
      {problem && <p role="alert">{problem}</p>}
    </form>
  );
}
