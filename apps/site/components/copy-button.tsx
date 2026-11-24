"use client";

import { useState } from "react";

export function CopyButton({ value }: { value: string }) {
  const [done, setDone] = useState(false);

  return (
    <button
      type="button"
      className="copy-btn"
      data-state={done ? "done" : "idle"}
      aria-label={done ? `Copied ${value}` : `Copy ${value}`}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(
          () => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1600);
          },
          () => {},
        );
      }}
    >
      {done ? (
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M3 8.4 6.4 12 13 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <rect x="5.2" y="4.2" width="7.2" height="8.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M3.6 10.6 V3.2 H10.4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      )}
    </button>
  );
}
