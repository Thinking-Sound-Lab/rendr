"use client";

import { useEffect, useRef, useState } from "react";

import { PAGES } from "../../lib/pages.ts";
import { SKILL_OFFER, SKILL_PRICE } from "../../lib/skill-price.ts";
import { Icon } from "../icons";
import css from "./offer.module.css";

/*
 * The Christmas offer on the 3D animation skill (lib/skill-price.ts), the only thing on sale: a tag on the sidebar's
 * Pricing, a popup over the home page and the banner on /pricing. The pages are built ahead of time, so the offer is in
 * them as built, and the browser takes it out once it's over.
 */
const { ends, lastDay, percentOff, regular } = SKILL_OFFER;
const SEEN = "rendr-christmas-2026";

/** Whether the offer is over, also in a tab that's open as it ends or that wakes from a sleep, which stops timers. */
function useOver(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const check = () => setOver(Date.now() >= ends);
    check();
    const timer = window.setTimeout(check, Math.max(0, ends - Date.now()) + 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return over;
}

export function OfferBadge() {
  return useOver() ? null : <span className={css.badge}>Skill {percentOff}% off</span>;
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
      {["days", "hours", "min", "sec"].map((unit, index) => (
        <div key={unit} aria-hidden="true"><b>{parts[index] === undefined ? "––" : String(parts[index]).padStart(2, "0")}</b><span>{unit}</span></div>
      ))}
    </div>
  );
}

/** The top of /pricing while the offer runs. */
export function OfferBanner() {
  if (useOver()) return null;
  return (
    <aside className={css.banner} aria-labelledby="offer-title">
      <div className={css.snow} aria-hidden="true" />
      <p className={css.season}>Christmas sale</p>
      <h2 id="offer-title">3D animation skill <em>{percentOff}% off</em></h2>
      <p>{SKILL_PRICE} once through {lastDay}, then {regular}. For your AI agent, with Blender on your own computer.</p>
      <Countdown />
      <a href={PAGES.skill.path}>See the skill</a>
    </aside>
  );
}

/** The offer over the home page. Closing it, or following it, puts it away in this browser for good. */
export function OfferPopup() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Storage throws where the visitor blocks it: the offer then shows on each visit.
    try {
      if (localStorage.getItem(SEEN)) return;
    } catch {}
    if (Date.now() >= ends) return;
    // Not over a film someone has opened, which is a dialog too.
    const timer = window.setTimeout(() => { if (!document.querySelector("dialog[open]")) dialog.current?.showModal(); }, 900);
    return () => window.clearTimeout(timer);
  }, []);
  const seen = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
  };
  const close = () => dialog.current?.close();
  return (
    <dialog className={css.popup} ref={dialog} aria-labelledby="popup-title" onClose={seen} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div>
        <div className={css.snow} aria-hidden="true" />
        <button type="button" className={css.close} aria-label="Close" onClick={close}>
          <Icon name="cross" />
        </button>
        <p className={css.season}>Christmas offer</p>
        <h2 id="popup-title">3D animation skill</h2>
        <p className={css.price}><s>{regular}</s> <strong>{SKILL_PRICE}</strong> once</p>
        <p>It teaches your AI agent to make 3D videos with Blender on your own computer. {SKILL_PRICE} through {lastDay}, then {regular}.</p>
        <div className={css.actions}>
          <a href={PAGES.skill.path} onClick={seen}>Get the skill</a>
          <button type="button" onClick={close}>No thanks</button>
        </div>
      </div>
    </dialog>
  );
}
