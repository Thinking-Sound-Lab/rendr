import type { ReactNode } from "react";

import { film } from "../../components/app/films.ts";
import { Loop } from "../../components/app/loop";
import shell from "../../components/app/shell.module.css";
import { Mark } from "../../components/mark";
import css from "./auth-shell.module.css";

/** Buttons as wide as the column. `primary` is the orange one: one to a page. */
export const PRIMARY = `${shell.button} ${shell.primary} ${css.wide}`;
export const SECONDARY = `${shell.button} ${css.wide}`;

const FILM = film("sixty-hours");

/**
 * Sign-in, the question after it and approving a sign-in: one narrow column, beside a film made on rendr (left out on
 * phones). `above` goes over the title, as onboarding's step does.
 */
export function AuthShell({ title, lede, above, children }: { title: string; lede?: ReactNode; above?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`${shell.app} ${shell.plain}`}>
      <div className={css.frame}>
        <div className={css.side}>
          <a className={shell.brand} href="/" aria-label="rendr home"><Mark size={30} />rendr</a>
          <main className={css.column}>
            {above}
            <h1>{title}</h1>
            {lede && <p className={css.lede}>{lede}</p>}
            {children && <div className={css.stack}>{children}</div>}
          </main>
        </div>
        <figure className={css.film}>
          <Loop film={FILM} priority />
          <figcaption>{FILM.title}, made with Rendr</figcaption>
        </figure>
      </div>
    </div>
  );
}

/** A box to type a code in, with its label. */
export function CodeField({ label, name }: { label: string; name: string }) {
  return (
    <label className={css.field}>
      {label}
      <input name={name} required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="BCDF-GHJK" />
    </label>
  );
}
