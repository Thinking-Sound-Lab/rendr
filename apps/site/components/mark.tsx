import { markSvg } from "./mark-svg";

export { markFile, markSvg, type MarkTone } from "./mark-svg";

/** rendr's mascot on the page (mark-svg.ts draws it), in the colors for a dark one. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markSvg({ tone: "dark", small: size < 26 }) }} />
  );
}
