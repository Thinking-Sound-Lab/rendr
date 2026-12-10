import type { ReactNode } from "react";

/** The round sticker above each section's title, with a line drawing of what the section is about. */
const STICKERS = {
  gpu: (
    <>
      <rect x="4" y="7" width="16" height="10" rx="1.5" />
      <circle cx="9.5" cy="12" r="2.4" />
      <circle cx="15" cy="12" r="2.4" />
      <path d="M7 17v2.5M11 17v2.5M15 17v2.5M2 9.5h2M2 14.5h2" />
    </>
  ),
  price: (
    <>
      <path d="M12 3.5v17M16 7.5c-.6-1.4-2.1-2.2-4-2.2-2.4 0-4 1.2-4 3s1.6 2.6 4 3.2 4.3 1.4 4.3 3.4-1.8 3.3-4.3 3.3c-2.2 0-3.8-1-4.4-2.6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9v4.5l3 2M9.5 3h5M12 3v2.5" />
    </>
  ),
  terminal: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="m7 10 3 2.5L7 15M12 15.5h5" />
    </>
  ),
  steps: (
    <>
      <path d="M10 6.5h10M10 12h10M10 17.5h10" />
      <path d="M4 5.5 5.5 4.5V9M4 9h3M4 14.2c.3-.8 1-1.2 1.8-1.2.9 0 1.5.6 1.5 1.3 0 1.4-3.3 2.2-3.3 4.2h3.4" />
    </>
  ),
  laptop: (
    <>
      <rect x="4.5" y="5" width="15" height="10" rx="1.2" />
      <path d="M2.5 18.5h19" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2 19 6v5.5c0 4.3-2.9 7.6-7 9.3-4.1-1.7-7-5-7-9.3V6Z" />
      <path d="m8.8 12 2.2 2.2 4.3-4.6" />
    </>
  ),
  question: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9.6c.3-1.4 1.3-2.2 2.6-2.2 1.5 0 2.6 1 2.6 2.3 0 1.2-.8 1.8-1.7 2.4-.7.5-1 .9-1 1.8" />
      <circle cx="12" cy="16.6" r=".4" />
    </>
  ),
} as const;

export function SectionHead({
  id,
  title,
  lede,
  sticker,
  action,
  level = 2,
}: {
  id: string;
  title: ReactNode;
  lede?: ReactNode;
  sticker: keyof typeof STICKERS;
  action?: ReactNode;
  /** 1 for a page's own title (the dashboard's pages), 2 for a section of the home page. */
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <div className="section-head">
      <div>
        <span className="sticker" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            {STICKERS[sticker]}
          </svg>
        </span>
        <Heading id={id}>{title}</Heading>
        {lede ? <p className="section-lede">{lede}</p> : null}
      </div>
      {action}
    </div>
  );
}
