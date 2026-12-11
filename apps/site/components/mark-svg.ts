/**
 * rendr's mascot: Blender's default cube, with a face. An orange top, a shaded side and blush on the cheeks; drawn in
 * ink on paper, or turned around for black backgrounds. Under 26 px it drops the details that would blur (the eyes'
 * shine, the blush) and its lines get thicker, so it still reads as a favicon.
 */

export type MarkTone = "light" | "dark";

const TONES: Record<MarkTone, { ink: string; paper: string; shade: string; top: string; blush: string }> = {
  light: { ink: "#0b0b0b", paper: "#ffffff", shade: "#d9d6d1", top: "#f0a14a", blush: "#f7b38a" },
  dark: { ink: "#ffffff", paper: "#0b0b0b", shade: "#3a3835", top: "#f0a14a", blush: "#e8590c" },
};

/** The mascot as SVG markup, for files (the favicon, the share image) as well as the page. */
export function markSvg({ tone = "light", small = false }: { tone?: MarkTone; small?: boolean } = {}): string {
  const c = TONES[tone];
  const line = small ? 5.5 : 4;
  const face = small
    ? `<ellipse cx="19.5" cy="37" rx="3.7" ry="4.5" fill="${c.ink}"/><ellipse cx="32.5" cy="37" rx="3.7" ry="4.5" fill="${c.ink}"/>` +
      `<path d="M22.5 44.6 Q26 48.2 29.5 44.6" fill="none" stroke="${c.ink}" stroke-width="3.4" stroke-linecap="round"/>`
    : `<ellipse cx="20" cy="36.5" rx="3" ry="3.8" fill="${c.ink}"/><ellipse cx="32" cy="36.5" rx="3" ry="3.8" fill="${c.ink}"/>` +
      `<circle cx="21.1" cy="35" r="1.1" fill="${c.paper}"/><circle cx="33.1" cy="35" r="1.1" fill="${c.paper}"/>` +
      `<path d="M23 43.2 Q26 46.4 29 43.2" fill="none" stroke="${c.ink}" stroke-width="2.8" stroke-linecap="round"/>` +
      `<ellipse cx="15" cy="42.8" rx="2.8" ry="1.7" fill="${c.blush}"/><ellipse cx="37" cy="42.8" rx="2.8" ry="1.7" fill="${c.blush}"/>`;
  return (
    `<g stroke="${c.ink}" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="M11 23 L23 11 H53 L41 23 Z" fill="${c.top}"/>` +
    `<path d="M41 23 L53 11 V41 L41 53 Z" fill="${c.shade}"/>` +
    `<path d="M11 23 H41 V53 H11 Z" fill="${c.paper}"/>` +
    `</g>${face}`
  );
}

/** A whole SVG file of the mascot. */
export function markFile(options: { tone?: MarkTone; small?: boolean; size?: number } = {}): string {
  const size = options.size ?? 64;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${markSvg(options)}</svg>`;
}
