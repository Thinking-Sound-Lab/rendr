"use client";

import { useEffect, useRef, useState } from "react";
import { HERO_VIDEO } from "./renders";

/**
 * The hero's render, looping without sound. It starts from here rather than with `autoplay`, so it can stay on its
 * first frame for anyone whose system asks for less motion; it has a pause button for everyone else.
 */
export function HeroVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    // React doesn't always set `muted` on the element itself, and browsers only autoplay muted video.
    element.muted = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (reduce.matches) {
        element.pause();
        setPlaying(false);
      } else {
        void element.play().then(
          () => setPlaying(true),
          () => setPlaying(false),
        );
      }
    };
    apply();
    reduce.addEventListener("change", apply);
    return () => reduce.removeEventListener("change", apply);
  }, []);

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      void element.play().then(() => setPlaying(true), () => setPlaying(false));
    } else {
      element.pause();
      setPlaying(false);
    }
  };

  return (
    <>
      <div className="hero-art" aria-hidden="true">
        <video ref={video} muted loop playsInline preload="auto" poster={HERO_VIDEO.poster}>
          {HERO_VIDEO.sources.map((source) => (
            <source key={source.src} src={source.src} type="video/mp4" {...("media" in source ? { media: source.media } : {})} />
          ))}
        </video>
      </div>
      <button type="button" className="video-toggle" onClick={toggle} aria-label={playing ? "Pause the video" : "Play the video"}>
        {playing ? (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <rect x="3.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" />
            <rect x="9.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5Z" fill="currentColor" />
          </svg>
        )}
      </button>
    </>
  );
}
