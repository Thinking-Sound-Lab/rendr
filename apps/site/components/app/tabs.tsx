"use client";

import type { KeyboardEvent, ReactNode } from "react";

import css from "./tabs.module.css";

/** A row of choices, one picked. Arrow keys move between them, as in any tab list. `panel` is the id of what they change. `className` replaces the pill look. */
export function Tabs<Id extends string>({ label, panel, items, value, onChange, className = css.tabs }: {
  label: string;
  panel: string;
  items: readonly { id: Id; label: string; icon?: ReactNode }[];
  value: Id;
  onChange: (id: Id) => void;
  className?: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (items.findIndex(({ id }) => id === value) + step + items.length) % items.length;
    onChange(items[next]!.id);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };
  return (
    <div className={className} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map(({ id, label: text, icon }) => (
        <button key={id} type="button" role="tab" aria-selected={id === value} aria-controls={panel} tabIndex={id === value ? 0 : -1} onClick={() => onChange(id)}>{icon}{text}</button>
      ))}
    </div>
  );
}
