"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { Icon } from "../icons";

/** Something in the header that opens under it: a menu, the account, or every link on a phone. It works before its script loads, which closes it when people click or move elsewhere, or press Escape. */
export function Drop({ className, label, current = false, arrow = typeof label === "string", children }: {
  className?: string;
  label: ReactNode;
  /** Whether the page is one of its links. */
  current?: boolean;
  arrow?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const elsewhere = ({ target }: Event) => {
      if (ref.current?.open && !ref.current.contains(target as Node)) ref.current.open = false;
    };
    const escape = ({ key }: KeyboardEvent) => {
      if (key !== "Escape" || !ref.current?.open) return;
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", elsewhere);
    document.addEventListener("focusin", elsewhere);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", elsewhere);
      document.removeEventListener("focusin", elsewhere);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <details ref={ref} className={className} onClick={({ target }) => { if ((target as Element).closest("a")) ref.current!.open = false; }}>
      <summary data-current={current || undefined}>{label}{arrow && <Icon name="down" size={12} />}</summary>
      {children}
    </details>
  );
}
