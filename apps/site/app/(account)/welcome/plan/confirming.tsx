"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import css from "../welcome.module.css";

const EVERY_MS = 3_000;
const FOR_MS = 120_000;

/**
 * Back from Dodo's checkout, before its webhook has added the plan: asks the server again every few seconds, and the page
 * moves on (to the dashboard, or the sign-in being approved: `then` says which) once the plan is there. Stops after two
 * minutes and says so, with a link to look again (`again`).
 */
export function Confirming({ again, then }: { again: string; then: string }) {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started < FOR_MS) return router.refresh();
      clearInterval(timer);
      setGaveUp(true);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);

  return gaveUp ? (
    <p className={css.gone} role="status">
      Your payment is taking longer than usual to confirm. <a href={again}>Check again</a>, or look for
      Dodo&apos;s email receipt before paying twice.
    </p>
  ) : (
    <p role="status">
      <span className={css.spinner} aria-hidden="true" />
      <span>Confirming your payment. {then} as soon as it&apos;s done.</span>
    </p>
  );
}
