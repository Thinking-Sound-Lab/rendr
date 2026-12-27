import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Mark } from "../mark";
import type { Film } from "./films.ts";
import { Loop } from "./loop";
import css from "./demo.module.css";

/** How long each step shows, in seconds, before the next one takes its place. */
const STEP = 0.95;

/**
 * An agent's window, making a film: the request, a line saying what rendr is doing, then the film. It fades into the page
 * at the bottom. The film is real and the conversation is drawn, which its caption says on the public pages. CSS plays it
 * once (demo.module.css); give it a `key` to play again. Where motion is off, it shows the end.
 */
export function Demo({ film, title, logo, prompt, steps, done, caption = true }: {
  film: Film;
  title: string;
  logo: ReactNode;
  prompt: ReactNode;
  steps: readonly string[];
  done: string;
  caption?: boolean;
}) {
  const ready = { animationDelay: `${0.5 + steps.length * STEP}s` };
  return (
    <figure className={css.demo} data-wide={film.wide}>
      <div className={css.fade} aria-hidden="true">
        <div className={css.window}>
          <p className={css.title}>{logo}{title}</p>
          <div className={css.body}>
            <div className={css.chat}>
              <p className={css.bubble}>{prompt}</p>
              <div className={css.status}>
                <Mark size={17} />
                {steps.map((step, index) => <span key={step} className={css.step} style={{ animationDelay: `${0.5 + index * STEP}s`, animationDuration: `${STEP}s` }}>{step}</span>)}
                <span className={css.done} style={ready}>{done}<Icon name="done" size={16} /></span>
              </div>
            </div>
            <div className={css.screen}><div className={css.film} style={ready}><Loop film={film} priority /></div></div>
          </div>
        </div>
      </div>
      {caption && <figcaption>{film.title}, made with Rendr. The chat is an illustration.</figcaption>}
    </figure>
  );
}
