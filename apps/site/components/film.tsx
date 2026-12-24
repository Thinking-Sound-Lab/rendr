"use client";

import { useEffect, useRef, useState } from "react";
import { shortPrompt, skillPrompt } from "../lib/prompt.ts";
import { CopyButton } from "./copy-button";
import { SHORTS } from "./renders.ts";

/** One Short, muted and playing while it's on screen, for people who haven't asked for less motion or data. */
export function Player({ film }: { film: (typeof SHORTS)[number] }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const pause = () => video.pause();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) pause();
      else if (!save && !reduce.matches && video.muted && !video.currentTime) void video.play().catch(() => {});
    });
    observer.observe(video);
    reduce.addEventListener("change", pause);
    return () => {
      observer.disconnect();
      reduce.removeEventListener("change", pause);
      pause();
    };
  }, []);
  return (
    <div className="film-player">
      <video ref={ref} controls muted playsInline preload="none" width="540" height="960" src={film.video}
        poster={film.poster} aria-label={`${film.title}, a 3D Short with narration and captions`}
        onVolumeChange={event => setMuted(event.currentTarget.muted)}
        onEnded={event => { event.currentTarget.muted = true; }}>
        {"captions" in film && <track kind="captions" src={film.captions} srcLang="en" label="English" />}
      </video>
      {muted && (
        <button type="button" className="hear-film" onClick={() => {
          const video = ref.current;
          if (!video) return;
          video.currentTime = 0;
          video.muted = false;
          void video.play().catch(() => { video.muted = true; });
        }}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M2 7h3l5-4v14l-5-4H2zM13 7q3 3 0 6m2-9q6 6 0 12" />
          </svg>
          Play with sound
        </button>
      )}
    </div>
  );
}

/** The Shorts as a reel to flick through, with the prompt to make one like it on Rendr, or with the `skill` sold on its own. */
export function FilmReel({ skill = false }: { skill?: boolean }) {
  const [index, select] = useState(0);
  const film = SHORTS[index]!;
  const adjacent = (direction: number) => (index + direction + SHORTS.length) % SHORTS.length;
  return (
    <div className="showcase">
      <div className="reel" role="group" aria-label="Shorts made with Rendr">
        <div className="reel-stack">
          {[-1, 1].map(direction => {
            const other = SHORTS[adjacent(direction)]!;
            return (
              <button key={direction} type="button" className={direction < 0 ? "still left" : "still right"}
                onClick={() => select(adjacent(direction))} aria-label={`Show ${other.title}`}>
                <img src={other.poster} alt="" width="540" height="960" />
              </button>
            );
          })}
          <Player key={film.video} film={film} />
        </div>
        <div className="reel-controls">
          <button type="button" aria-label="Previous short" onClick={() => select(adjacent(-1))}>←</button>
          <div aria-live="polite" aria-atomic="true"><b>{film.title}</b><span>Made with Rendr · {index+1}/{SHORTS.length}</span></div>
          <button type="button" aria-label="Next short" onClick={() => select(adjacent(1))}>→</button>
        </div>
      </div>
      <div className="sample-line">
        <div className="sample-top">
          <strong>Example prompt</strong>
          <CopyButton key={film.video} text="Copy prompt" value={(skill ? skillPrompt : shortPrompt)(film.prompt)} className="sample-copy" />
        </div>
        <p>{film.prompt}</p>
      </div>
    </div>
  );
}
