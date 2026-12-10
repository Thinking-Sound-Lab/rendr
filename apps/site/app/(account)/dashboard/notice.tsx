"use client";

import { useState, type ReactNode } from "react";

import { Icon, type IconName } from "../icons";

/** A notice in the dashboard's top right, which the person can close for this visit. */
export function Notice({ tone, title, children }: { tone: "info" | "good" | "bad"; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const icon: IconName = tone === "good" ? "check" : tone === "bad" ? "alert" : "info";
  return (
    <div className={`notice notice-${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <Icon name={icon} />
      <div>
        <p className="notice-title">{title}</p>
        <div className="notice-text">{children}</div>
      </div>
      <button type="button" className="notice-close" onClick={() => setOpen(false)} aria-label="Close">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
