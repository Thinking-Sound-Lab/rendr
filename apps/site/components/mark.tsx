import { markSvg, type MarkTone } from "./mark-svg";

export { markFile, markSvg, type MarkTone } from "./mark-svg";

/** rendr's mascot on the page (mark-svg.ts draws it). */
export function Mark({ size = 24, tone = "light" }: { size?: number; tone?: MarkTone }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markSvg({ tone, small: size < 26 }) }} />
  );
}
