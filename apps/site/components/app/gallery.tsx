"use client";

import { useState } from "react";

import { Icon } from "../icons";
import type { Shot } from "./galleries.ts";
import css from "./gallery.module.css";
import { SilentLoop } from "./loop";

/** What a skill makes: one picture, large, on a blurred copy of itself, over the small ones that change it. */
export function Gallery({ name, shots, note }: { name: string; shots: readonly Shot[]; note: string }) {
  const [at, setAt] = useState<number>();
  const shown = shots[at ?? 0]!;
  return (
    <section className={css.gallery} aria-label={`Made with ${name}`}>
      <div className={css.stage}>
        <img className={css.blur} src={shown.still} alt="" />
        <Large key={shown.still} shot={shown} picked={at !== undefined} />
      </div>
      <ul className={css.small}>
        {shots.map(({ kind, label, still }, index) => (
          <li key={still}>
            <button type="button" aria-current={index === (at ?? 0) || undefined} onClick={() => setAt(index)}>
              <span><img className={css.blur} src={still} alt="" /><img src={still} alt="" width="540" height="960" decoding="async" />{kind !== "picture" && <i><Icon name="play" size={11} /></i>}</span>
              <b>{kind === "film" && <span className="visually-hidden">Watch </span>}{label}</b>
            </button>
          </li>
        ))}
      </ul>
      <p>{note}</p>
    </section>
  );
}

function Large({ shot: { kind, alt, still, video, captions }, picked }: { shot: Shot; picked: boolean }) {
  if (kind === "picture") return <img src={still} alt={alt} width="540" height="960" />;
  if (kind === "film") {
    return (
      <video src={video} poster={still} width="540" height="960" controls autoPlay playsInline aria-label={alt}>
        {captions && <track kind="captions" src={captions} srcLang="en" label="English" />}
      </video>
    );
  }
  // Picking the loop gives it a video's controls, so people who asked for less motion can still play it.
  return <><SilentLoop src={video!} poster={still} width={540} height={960} priority label={picked ? alt : undefined} />{!picked && <p className="visually-hidden">{alt}</p>}</>;
}
