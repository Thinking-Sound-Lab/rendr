"use client";

import { useRef, useState, type ReactNode } from "react";

import { scenePrompt, shortPrompt, skillPrompt } from "../../lib/prompt.ts";
import { CopyButton } from "../copy-button";
import { Icon } from "../icons";
import { still, type Film } from "./films.ts";
import css from "./film-viewer.module.css";
import shell from "./shell.module.css";

/** A window that plays a film with sound, beside a prompt for one like it, or for the `skill` sold on its own. Gives the window, and what opens it. */
export function useFilmViewer(skill = false): { viewer: ReactNode; open: (film: Film) => void } {
  const [film, setFilm] = useState<Film>();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const viewer = (
    <dialog className={css.viewer} ref={dialog} aria-labelledby="film-title" data-wide={film?.wide} onClose={() => setFilm(undefined)}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      {film && (
        <div>
          <video key={film.name} controls autoPlay playsInline poster={still(film)} width={film.wide ? 1920 : 540} height={film.wide ? 1080 : 960} aria-label={film.title}>
            <source src={film.video} type="video/mp4" {...(film.mobile && { media: "(min-width: 761px)" })} />
            {film.mobile && <source src={film.mobile} type="video/mp4" />}
            {film.captions && <track kind="captions" src={film.captions} srcLang="en" label="English" />}
          </video>
          <div className={css.about}>
            <p>{film.kind} · {film.seconds} seconds</p>
            <h2 id="film-title">{film.title}</h2>
            <p>{film.about}</p>
            <div>
              <h3>Ask for one like it</h3>
              <p>{film.prompt}</p>
              <CopyButton value={(skill ? skillPrompt : film.wide ? scenePrompt : shortPrompt)(film.prompt)} text="Copy prompt" className={`${shell.button} ${shell.primary}`} />
            </div>
          </div>
          <button type="button" className={css.close} aria-label="Close" onClick={close}>
            <Icon name="cross" />
          </button>
        </div>
      )}
    </dialog>
  );
  return { viewer, open: next => { setFilm(next); dialog.current?.showModal(); } };
}
