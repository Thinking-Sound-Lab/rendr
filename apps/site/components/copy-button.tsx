"use client";

import { useEffect, useState } from "react";

export function CopyButton({ value, label }: { value: string; label?: string }) {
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
        className="copy-btn"
        data-state={status === "copied" ? "done" : status}
        aria-label={label ?? `Copy ${value}`}
        onClick={() => {
          // The clipboard API exists only on https pages (and localhost).
          if (!navigator.clipboard) return setStatus("failed");
          void navigator.clipboard.writeText(value).then(
            () => setStatus("copied"),
            () => setStatus("failed"),
          );
        }}
      >
        {status === "copied" ? (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3 8.4 6.4 12 13 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        ) : status === "failed" ? (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <rect x="5.2" y="4.2" width="7.2" height="8.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <path d="M3.6 10.6 V3.2 H10.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        )}
      </button>
      <span className={status === "failed" ? "copy-status is-error" : "copy-status"} role="status" aria-live="polite">
        {status === "copied" ? "Copied" : status === "failed" ? "Could not copy" : ""}
      </span>
    </>
  );
}
