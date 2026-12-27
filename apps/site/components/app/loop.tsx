"use client";

import { useEffect, useRef } from "react";

import { loop, still, type Film } from "./films.ts";

/**
 * A silent loop, playing while it's on screen. It stays its still for people who asked for less motion or less data, and
 * nothing is downloaded until it comes into view.
 */
export function SilentLoop({ src, poster, width, height, className, priority = false }: { src: string; poster: string; width: number; height: number; className?: string; priority?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let seen = false;
    const play = () => (seen && !reduce.matches ? void video.play().catch(() => {}) : video.pause());
    const observer = new IntersectionObserver(([entry]) => {
      seen = Boolean(entry?.isIntersecting);
      play();
    }, { threshold: 0.25 });
    observer.observe(video);
    reduce.addEventListener("change", play);
    return () => {
      observer.disconnect();
      reduce.removeEventListener("change", play);
    };
  }, []);
  return <video ref={ref} className={className} src={src} poster={poster} width={width} height={height} muted loop playsInline preload={priority ? "metadata" : "none"} tabIndex={-1} aria-hidden="true" />;
}

/** A few seconds of a film. */
export function Loop({ film, className, priority }: { film: Film; className?: string; priority?: boolean }) {
  const [width, height] = film.wide ? [640, 360] : [432, 768];
  return <SilentLoop src={loop(film)} poster={still(film)} width={width} height={height} className={className} priority={priority} />;
}
