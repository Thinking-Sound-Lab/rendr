"use client";

import { useRef, useState, type CSSProperties } from "react";

import { scenePrompt, shortPrompt, skillPrompt } from "../../lib/prompt.ts";
import { CopyButton } from "../copy-button";
import { Icon } from "../icons";
import { KINDS, still, type Film, type Kind } from "./films.ts";
import css from "./film-grid.module.css";
import { Loop } from "./loop";
import shell from "./shell.module.css";

/** Films as a wall of moving tiles. Clicking one opens it with sound, beside a prompt for one like it, or for the `skill` sold on its own. */
export function FilmGrid({ films, filter = false, skill = false }: { films: readonly Film[]; filter?: boolean; skill?: boolean }) {
  const [kind, choose] = useState<Kind>();
  const [open, setOpen] = useState<Film>();
  const dialog = useRef<HTMLDialogElement>(null);
  const shown = kind ? films.filter(film => film.kind === kind) : films;
  const close = () => dialog.current?.close();
  return (
    <>
      {filter && (
        <div className={css.kinds} role="group" aria-label="Show">
          {[undefined, ...KINDS].map(item => <button key={item ?? "All"} type="button" aria-pressed={item === kind} onClick={() => choose(item)}>{item ?? "All"}</button>)}
        </div>
      )}
      <ul className={css.wall} data-few={shown.length < 5 || undefined}>
        {shown.map(film => (
          <li key={film.name} data-wide={film.wide || undefined} style={{ "--crop": film.crop } as CSSProperties}>
            <button type="button" aria-label={`Watch ${film.title}`}
              onClick={() => { setOpen(film); dialog.current?.showModal(); }}>
              <Loop film={film} />
              <span><b>{film.title}</b>{film.kind}</span>
            </button>
          </li>
        ))}
      </ul>
      <dialog className={css.viewer} ref={dialog} aria-labelledby="film-title" data-wide={open?.wide} onClose={() => setOpen(undefined)}
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
        {open && (
          <div>
            <video key={open.name} controls autoPlay playsInline poster={still(open)} width={open.wide ? 1920 : 540} height={open.wide ? 1080 : 960} aria-label={open.title}>
              <source src={open.video} type="video/mp4" {...(open.mobile && { media: "(min-width: 761px)" })} />
              {open.mobile && <source src={open.mobile} type="video/mp4" />}
              {open.captions && <track kind="captions" src={open.captions} srcLang="en" label="English" />}
            </video>
            <div className={css.about}>
              <p>{open.kind} · {open.seconds} seconds</p>
              <h2 id="film-title">{open.title}</h2>
              <p>{open.about}</p>
              <div>
                <h3>Ask for one like it</h3>
                <p>{open.prompt}</p>
                <CopyButton value={(skill ? skillPrompt : open.wide ? scenePrompt : shortPrompt)(open.prompt)} text="Copy prompt" className={`${shell.button} ${shell.primary}`} />
              </div>
            </div>
            <button type="button" className={css.close} aria-label="Close" onClick={close}>
              <Icon name="cross" />
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
