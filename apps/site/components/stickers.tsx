import { markSvg } from "./mark-svg.ts";

const INK = "#0b0b0b";
const ORANGE = "#f0a14a";
const YELLOW = "#ffdc54";

/** What the mascot is holding, drawn over its lower right corner (an 84×84 drawing). */
const PROPS = {
  /** A clapperboard. */
  film: `<path d="M44 58h33v20H44z" fill="#fff"/><path d="m43 57 31-9 2 8-31 9z" fill="${YELLOW}"/><path d="m51 55 3 7M60 52l3 7M69 50l2 7M50 70h14"/>`,
  /** A graphics card. */
  gpu: `<path d="M40 54h39v20H40z" fill="${ORANGE}"/><circle cx="51" cy="64" r="5.5" fill="#fff"/><circle cx="67" cy="64" r="5.5" fill="#fff"/><path d="M46 74v5M54 74v5M62 74v5M51 62v4M67 62v4"/>`,
  /** A plug. */
  plug: `<path d="M57 45v10M69 45v10" /><path d="M50 55h26v6c0 7-5 12-13 12s-13-5-13-12z" fill="${YELLOW}"/><path d="M63 73v4q0 3-4 3h-9"/>`,
  /** A coin. */
  coin: `<circle cx="62" cy="63" r="15.5" fill="${YELLOW}"/><circle cx="62" cy="63" r="10" fill="none" stroke-width="2"/><path d="M62 58v10M58.5 60.5h7M58.5 65.5h7" stroke-width="2.4"/>`,
  /** An open book. */
  book: `<path d="M41 55q10-5 20 1v22q-10-6-20-1z" fill="#fff"/><path d="M81 55q-10-5-20 1v22q10-6 20-1z" fill="${ORANGE}"/><path d="M46 61.5q5-1.5 10 0M46 67q5-1.5 10 0" stroke-width="2.2"/>`,
  /** A present. */
  gift: `<path d="M44 58h34v20H44z" fill="#fff"/><path d="M41 50h40v9H41z" fill="${ORANGE}"/><path d="M57 50h8v28h-8z" fill="${YELLOW}"/><path d="M61 50c-3-9-14-10-13-4 .6 3 6 4 13 4zM61 50c3-9 14-10 13-4-.6 3-6 4-13 4z" fill="${YELLOW}"/>`,
  /** A question in a speech bubble. */
  question: `<path d="M64 40c9 0 16 6 16 14.5S73 69 64 69c-2 0-4-.3-6-1l-8 6 2-10c-2.5-2.5-4-5.7-4-9.5C48 46 55 40 64 40z" fill="${YELLOW}"/><path d="M60 51c.5-2.6 2.2-4 4.5-4 2.6 0 4.5 1.6 4.5 4 0 3.6-4.7 3.7-4.7 7.3M64.3 63v.2" stroke-width="3"/>`,
  /** A shield with a tick. */
  shield: `<path d="m62 44 16 6v11c0 9-7 15-16 19-9-4-16-10-16-19V50z" fill="${YELLOW}"/><path d="m54 61 6 6 11-12"/>`,
  /** A storyboard page. */
  board: `<path d="M44 46h33v33H44z" fill="#fff"/><path d="M49 51h10v9H49zM63 51h9v9h-9z" fill="${ORANGE}" stroke-width="2.2"/><path d="M49 66h23M49 72h14" stroke-width="2.4"/>`,
  /** A pencil. */
  pencil: `<path d="m45 79 3-12 22-22 9 9-22 22z" fill="${YELLOW}"/><path d="m48 67 9 9M65 50l9 9"/>`,
  /** Frames, one behind the other. */
  frames: `<path d="M52 44h27v19H52z" fill="${ORANGE}"/><path d="M47 51h27v19H47z" fill="${YELLOW}"/><path d="M42 58h27v19H42z" fill="#fff"/><path d="m46 73 7-7 5 4 4-3 4 4" stroke-width="2.2"/>`,
} as const;

export type StickerName = keyof typeof PROPS;

/** rendr's mascot in a round sticker, holding what the section is about. Decoration: the heading beside it says it. */
export function Sticker({ name }: { name: StickerName }) {
  return (
    <span className="cube-sticker" aria-hidden="true">
      <svg viewBox="0 0 84 84" width="62" height="62" dangerouslySetInnerHTML={{
        __html: `<g transform="translate(1 3)">${markSvg()}</g><g fill="none" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">${PROPS[name]}</g>`,
      }} />
    </span>
  );
}
