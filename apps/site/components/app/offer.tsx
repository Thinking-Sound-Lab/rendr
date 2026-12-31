"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { PAGES } from "../../lib/pages.ts";
import { SKILL_OFFER, SKILL_PRICE } from "../../lib/skill-price.ts";
import { Icon } from "../icons";
import css from "./offer.module.css";

/*
 * The Christmas offer on the 3D animation skill (lib/skill-price.ts), the only thing on sale: a bar over the header of every
 * public page. The pages are built ahead of time, so the offer is in them as built, and the browser takes it out once it's
 * over, or once this visitor has closed it.
 */
const { ends, lastDay, percentOff, regular } = SKILL_OFFER;
const CLOSED = "rendr-christmas-2026-bar";

const listeners = new Set<() => void>();

/** Checks again as the offer ends, and in a tab that wakes from a sleep, which stops timers. */
function subscribe(listener: () => void) {
  const timer = window.setTimeout(listener, Math.max(0, ends - Date.now()) + 1000);
  listeners.add(listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    window.clearTimeout(timer);
    listeners.delete(listener);
    document.removeEventListener("visibilitychange", listener);
  };
}

let closed = false;
function shows(): boolean {
  if (closed || Date.now() >= ends) return false;
  // Storage throws where the visitor blocks it: the bar is then back on the next page.
  try {
    return !localStorage.getItem(CLOSED);
  } catch {
    return true;
  }
}

function close(): void {
  closed = true;
  try {
    localStorage.setItem(CLOSED, "1");
  } catch {}
  listeners.forEach(listener => listener());
}

/** The time left, as days, hours, minutes and seconds. Dashes until the browser knows the time. */
function Countdown() {
  const [left, setLeft] = useState<number>();
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.floor((ends - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const parts = left === undefined ? [] : [Math.floor(left / 86_400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  return (
    <div className={css.countdown} role="timer" aria-label={`The offer ends after ${lastDay}`}>
      {["d", "h", "m", "s"].map((unit, index) => <b key={unit} aria-hidden="true">{parts[index] === undefined ? "––" : String(parts[index]).padStart(2, "0")}</b>)}
    </div>
  );
}

export function OfferBar() {
  if (!useSyncExternalStore(subscribe, shows, () => true)) return null;
  return (
    <aside className={css.bar} aria-label="Offer">
      <Countdown />
      <span className={css.off}>{percentOff}% off</span>
      <p><Icon name="sparkle" size={15} />Christmas sale: the 3D animation skill is {SKILL_PRICE} through {lastDay}<span>, then {regular}</span></p>
      <a href={PAGES.skill.path}>See the skill<Icon name="right" size={13} /></a>
      <button type="button" aria-label="Close this offer" onClick={close}><Icon name="cross" size={15} /></button>
    </aside>
  );
}
