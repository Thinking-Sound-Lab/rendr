import type { ReactNode } from "react";

/** The account pages' line icons, 16 px, drawn in the text's colour. */
const PATHS = {
  home: <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.6V10H6.4v3.5H3a.5.5 0 0 1-.5-.5Z" />,
  card: (
    <>
      <rect x="1.8" y="3.5" width="12.4" height="9" rx="1.5" />
      <path d="M1.8 6.5h12.4M4.5 10h2.5" />
    </>
  ),
  devices: (
    <>
      <rect x="1.8" y="3" width="9.4" height="7" rx="1" />
      <path d="M1 12.5h11M12.5 6h2v7h-2z" />
    </>
  ),
  tag: (
    <>
      <path d="M2.5 2.5h5l6 6-5 5-6-6Z" />
      <circle cx="5.3" cy="5.3" r="0.9" />
    </>
  ),
  help: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M6.4 6.3c.2-.9.9-1.5 1.7-1.5 1 0 1.7.6 1.7 1.5 0 .8-.5 1.1-1.1 1.5-.4.3-.6.6-.6 1.2" />
      <circle cx="8" cy="11.2" r=".3" />
    </>
  ),
  globe: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c1.7 1.7 2.5 3.7 2.5 6S9.7 12.3 8 14C6.3 12.3 5.5 10.3 5.5 8S6.3 3.7 8 2Z" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  back: <path d="M13 8H3.5M7.5 4 3.5 8l4 4" />,
  info: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.3v3.7M8 5.1v.1" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.2 14.3 13H1.7Z" />
      <path d="M8 6.5v3M8 11.3v.1" />
    </>
  ),
  check: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="m5.5 8.2 1.8 1.8 3.3-3.6" />
    </>
  ),
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  terminal: (
    <>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.5" />
      <path d="m4.6 6.2 2 1.8-2 1.8M8.4 10h3" />
    </>
  ),
  out: <path d="M6.5 13.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5h3.5M10.5 11 13.5 8l-3-3M13.5 8H6" />,
} as const satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
