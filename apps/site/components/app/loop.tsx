"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { Icon } from "../icons";
import { loop, still, type Film } from "./films.ts";
import css from "./loop.module.css";

/** The loops on the page, which LoopSwitch stops and starts together. */
let mounted = 0;
let stopped = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());

const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)");

function subscribe(listener: () => void) {
  const reduce = lessMotion();
  listeners.add(listener);
  reduce.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    reduce.removeEventListener("change", listener);
  };
}

/**
 * A silent loop, playing while it's on screen. It stays its still for people who asked for less motion or less data, and
 * nothing is downloaded until it comes into view. It's decoration, unless it has a `label`: then it's named for screen
 * readers and has a video's controls.
 */
export function SilentLoop({ src, poster, width, height, className, priority = false, label }: { src: string; poster: string; width: number; height: number; className?: string; priority?: boolean; label?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = lessMotion();
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let seen = false;
    const play = () => (seen && !stopped && !reduce.matches ? void video.play().catch(() => {}) : video.pause());
    const observer = new IntersectionObserver(([entry]) => {
      seen = Boolean(entry?.isIntersecting);
      play();
    }, { threshold: 0.25 });
    observer.observe(video);
    const unsubscribe = subscribe(play);
    mounted += 1;
    changed();
    return () => {
      observer.disconnect();
      unsubscribe();
      mounted -= 1;
      changed();
    };
  }, []);
  return <video ref={ref} className={className} src={src} poster={poster} width={width} height={height} muted loop playsInline preload={priority ? "metadata" : "none"} {...(label ? { controls: true, "aria-label": label } : { tabIndex: -1, "aria-hidden": true })} />;
}

/** Whether something that slides by itself may: LoopSwitch stops it with the loops. Its styles keep it still for people who ask for less motion. */
export function useMoving(): boolean {
  useEffect(() => {
    mounted += 1;
    changed();
    return () => {
      mounted -= 1;
      changed();
    };
  }, []);
  return useSyncExternalStore(subscribe, () => !stopped, () => true);
}

/** Stops every loop on the page, and starts them again. It's in the root layout, and shows only where loops play. */
export function LoopSwitch() {
  const state = useSyncExternalStore(subscribe, () => (mounted === 0 || lessMotion().matches ? undefined : stopped ? "stopped" : "playing"), () => undefined);
  if (!state) return null;
  const label = state === "playing" ? "Pause previews" : "Play previews";
  return <button type="button" className={css.switch} aria-label={label} title={label} onClick={() => { stopped = !stopped; changed(); }}><Icon name={state === "playing" ? "pause" : "play"} size={15} /></button>;
}

/** A few seconds of a film. */
export function Loop({ film, className, priority }: { film: Film; className?: string; priority?: boolean }) {
  const [width, height] = film.wide ? [640, 360] : [432, 768];
  return <SilentLoop src={loop(film)} poster={still(film)} width={width} height={height} className={className} priority={priority} />;
}
