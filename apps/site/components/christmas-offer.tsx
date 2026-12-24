"use client";

import { useEffect, useRef } from "react";

import { Sticker } from "./stickers";

const SEEN = "rendr-christmas-2026";

/**
 * The Christmas offer on the 3D animation skill, over the home page until `ends`. Closing it, or following it, puts it
 * away in this browser for good. The page is built ahead of time, so the browser decides whether it's still on.
 */
export function ChristmasOffer({ price, regular, ends, lastDay, href }: {
  price: string;
  /** The price once the offer ends. */
  regular: string;
  /** When it ends, ms since the epoch. */
  ends: number;
  lastDay: string;
  href: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Storage throws where the visitor blocks it: the offer then shows on each visit.
    try {
      if (localStorage.getItem(SEEN)) return;
    } catch {}
    if (Date.now() >= ends) return;
    const timer = window.setTimeout(() => dialog.current?.showModal(), 900);
    return () => window.clearTimeout(timer);
  }, [ends]);
  const seen = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
  };
  return (
    <dialog className="offer" ref={dialog} aria-labelledby="offer-title" onClose={seen}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="offer-body">
        <button type="button" className="offer-close" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
        <Sticker name="gift" />
        <h2 id="offer-title">Christmas offer</h2>
        <p className="offer-price"><s>{regular}</s> <strong>{price}</strong> <span>once</span></p>
        <p>The 3D animation skill teaches Claude or Codex to make 3D videos with Blender on your own computer.</p>
        <p className="offer-ends">{price} through {lastDay}, then {regular}.</p>
        <div className="offer-actions">
          <a className="btn btn-ink" href={href} onClick={seen}>Get the skill</a>
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>No thanks</button>
        </div>
      </div>
    </dialog>
  );
}
