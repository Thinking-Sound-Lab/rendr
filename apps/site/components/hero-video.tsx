"use client";

import { useEffect, useRef, useState } from "react";
import { HERO_VIDEO } from "./renders";

/**
 * The hero's render, looping without sound. It starts from here rather than with `autoplay`: after the page has
 * loaded, so the video doesn't hold up what's drawn first, and not at all for anyone whose system asks for less
 * motion or to save data. The button follows what the video is actually doing.
 */
export function HeroVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    // React doesn't always set `muted` on the element itself, and browsers only autoplay muted video.
    element.muted = true;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    element.addEventListener("play", onPlay);
    element.addEventListener("pause", onPause);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const apply = () => {
      if (reduce.matches || saveData) element.pause();
      else void element.play().catch(() => {});
    };
    const start = () => apply();
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    reduce.addEventListener("change", apply);
    return () => {
      element.removeEventListener("play", onPlay);
      element.removeEventListener("pause", onPause);
      window.removeEventListener("load", start);
      reduce.removeEventListener("change", apply);
    };
  }, []);

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };

  return (
    <>
      <div className="hero-art" aria-hidden="true">
        <video ref={video} muted loop playsInline preload="metadata" poster={HERO_VIDEO.poster}>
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
