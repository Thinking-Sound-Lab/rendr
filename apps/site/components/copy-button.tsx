"use client";

import { useEffect, useState } from "react";

import { Icon, type IconName } from "./icons";

/**
 * Copies `value`. With `text`, it's a button with that label (which says "Copied" for a moment); without, a
 * square icon button, which can show another `icon` than two sheets.
 */
export function CopyButton({ value, label, text, icon = "copy", className }: { value: string; label?: string; text?: string; icon?: IconName; className?: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  return (
    <>
      <button
        type="button"
        className={className ?? "copy-btn"}
        data-state={status === "copied" ? "done" : status}
        aria-label={text ? undefined : (label ?? `Copy ${value}`)}
        onClick={() => {
          // The clipboard API exists only on https pages (and localhost).
          if (!navigator.clipboard) return setStatus("failed");
          void navigator.clipboard.writeText(value).then(
            () => setStatus("copied"),
            () => setStatus("failed"),
          );
        }}
      >
        <Icon name={status === "copied" ? "check" : status === "failed" ? "cross" : icon} />
        {text ? <span>{status === "copied" ? "Copied" : status === "failed" ? "Couldn't copy" : text}</span> : null}
      </button>
      <span className={status === "failed" && !text ? "copy-status is-error" : "copy-status"} role="status" aria-live="polite">
        {status === "copied" ? "Copied" : status === "failed" ? "Could not copy" : ""}
      </span>
    </>
  );
}
