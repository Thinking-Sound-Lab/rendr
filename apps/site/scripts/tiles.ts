import { writeFileSync } from "node:fs";

/*
 * Draws the two rows of tiles that slide across the landing page (components/app/tiles.tsx): what the skills work with, in one
 * ink line on flat colors. Each row is one SVG, public/art/tiles-<n>.svg, whose end meets its start, so the page repeats it.
 *
 *   node scripts/tiles.ts
 */
const TILE = 112;
/** components/app/tiles.module.css measures a row by these. */
const STEP = 131;

const PAPER = "#f8f4ea";
const SHADE = "#d9d2c2";
const INK = "#151515";
const RED = "#d5503f";

const paper = (d: string) => `<path d="${d}" fill="${PAPER}"/>`;
const line = (d: string) => `<path d="${d}"/>`;
const solid = (d: string) => `<path d="${d}" fill="${INK}"/>`;
const box = (x: number, y: number, w: number, h: number, r = 4, fill = PAPER) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const ring = (x: number, y: number, r: number, fill = PAPER) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const dot = (x: number, y: number, r = 1.7) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}" stroke="none"/>`;

/** A stickman: his head at x and y, and lines for the rest of him. */
const man = (x: number, y: number, rest: string) => line(rest) + ring(x, y, 9.5) + dot(x + 1, y - 1) + dot(x + 6, y - 1);
/** A cube seen from a corner, `r` wide each way, its nearest corner at x and y. */
const cube = (x: number, y: number, r: number) => {
  const h = r / 2, d = r * 1.12;
  return paper(`M${x} ${y - r} L${x + r} ${y - h} L${x} ${y} L${x - r} ${y - h}Z`) + paper(`M${x - r} ${y - h} L${x} ${y} V${y + d} L${x - r} ${y + d - h}Z`)
    + `<path d="M${x + r} ${y - h} L${x} ${y} V${y + d} L${x + r} ${y + d - h}Z" fill="${SHADE}"/>`;
};

const art = {
  clapper: box(27, 50, 58, 36) + line("M36 64h22M36 74h13") + `<g transform="rotate(-15 27 49)">${box(27, 38, 58, 11, 2)}${solid("M35 38h9l-6 11h-9zM53 38h9l-6 11h-9zM71 38h9l-6 11h-9z")}</g>`,
  cube: cube(56, 56, 27),
  camera: line("M49 60 34 89M49 60v31M49 60l15 29") + paper("M67 43 85 34v27L67 52z") + box(28, 33, 40, 28, 6) + `<circle cx="37" cy="42" r="3.2" fill="${RED}" stroke="none"/>`,
  runner: man(64, 31, "M61 40 53 60M58 46 72 55l8-7M58 46 46 45l-7 9M53 60l14 8-2 17M53 60 45 73H31M23 45h9M19 56h9M23 67h6"),
  timeline: box(23, 37, 42, 12, 6) + box(38, 54, 48, 12, 6) + box(23, 71, 31, 12, 6) + line("M62 32v56") + solid("M57 25h10v5l-5 5-5-5z"),
  mic: line("M37 50a19 19 0 0 0 38 0M56 69v17M44 86h24M27 40v15M19 44v7M85 40v15M93 44v7") + box(46, 23, 20, 38, 10) + line("M46 38h7M46 46h7"),
  scissors: line("M40 33 86 58M40 50 86 25") + ring(32, 28, 9, "none") + ring(32, 55, 9, "none") + dot(55, 41.5, 2.4) + box(22, 72, 68, 17, 3) + line("M39 72v17M56 72v17M73 72v17"),
  bust: paper("M29 88c0-19 11-27 27-27s27 8 27 27z") + ring(56, 41, 15) + dot(51, 39) + dot(61, 39) + line("M51 47q5 4 10 0") + `<rect x="21" y="75" width="70" height="14" rx="4" fill="${INK}" stroke="none"/><path d="M30 82h20M57 82h25" stroke="${PAPER}" stroke-width="2.6"/>`,
  curve: line("M27 82C56 82 52 32 85 32M27 82h24M85 32H61") + ring(53, 82, 3.6) + ring(59, 32, 3.6) + paper("M27 75l7 7-7 7-7-7z") + paper("M85 25l7 7-7 7-7-7z"),
  pusher: cube(76, 55, 18) + man(38, 38, "M37 47 31 68M36 53l22 3M35 58l23 4M31 68l11 9-3 12M31 68 23 79l-9 5") ,
  play: ring(54, 53, 27) + solid("M47 41l20 12-20 12z") + paper("M71 68l20 8-8.5 3.5L79 88z"),
  storyboard: box(17, 35, 23, 31, 3) + box(44.5, 35, 23, 31, 3) + box(72, 35, 23, 31, 3) + ring(28.5, 47, 4, INK) + line("M22 60q6.5-8 13 0M48 60l6-11 4 6 3-4 4 9M77 46h13M77 53h9M24 80h62M81 75l5 5-5 5"),

  wave: `<path d="M23 50v12M33 40v32M43 47v18M53 28v56M63 41v30M73 34v44M83 46v20M91 52v8" stroke-width="4.2"/>`,
  sign: box(28, 17, 56, 23, 4) + solid("M51 22.5l12 6-12 6z") + man(56, 58, "M56 67v15M56 74 42 62l1-22M56 74l14-12-1-22M56 82l-9 13M56 82l9 13"),
  sphere: ring(56, 56, 28) + line("M28 56c0 6 12.5 10 28 10s28-4 28-10M56 28c-6 0-11 12.5-11 28s5 28 11 28") + line("M34 38c4 4 12 6 22 6s18-2 22-6"),
  phone: box(36, 19, 40, 74, 8) + line("M51 26h10") + ring(56, 47, 8) + line("M43 70c0-9 5-13 13-13s13 4 13 13") + solid("M44 77h24v6H44z"),
  lamp: line("M54 54v36M41 92l13-13 13 13M80 26l10-5M83 39h11M80 52l10 5") + paper("M32 29l38-7 5 32-36 7z") + line("M40 35l23-4"),
  reel: line("M56 84h36") + ring(56, 56, 28) + [0, 1, 2, 3, 4].map(at => ring(Math.round(10 * (56 + 16.5 * Math.sin(at * 1.2566))) / 10, Math.round(10 * (56 - 16.5 * Math.cos(at * 1.2566))) / 10, 5.6, INK)).join("") + dot(56, 56, 2.6),
  pencil: line("M20 82c8-15 13-15 15-4s8 9 13-3 9-8 9 5") + paper("M57 81l4-14 23-35 11 7-23 35z") + line("M61 67l11 7M80 38l11 7") + solid("M57 81l1.7-6 4 2.7z"),
  watch: line("M56 34v-8M48 24h16M77 38l5-5") + ring(56, 61, 27) + line("M56 61l10-13M56 40v4M56 78v4M35 61h4M73 61h4") + dot(56, 61, 2.6),
  music: line("M47 76V35l31-7v41M47 46l31-7") + `<ellipse cx="39" cy="76" rx="8.5" ry="6.5" fill="${PAPER}"/><ellipse cx="70" cy="69" rx="8.5" ry="6.5" fill="${PAPER}"/>`,
  zoom: box(20, 28, 52, 39) + line("M26 60l12-15 8 9 5-6 6 8") + ring(33, 38, 3.4) + line("M79 74 93 88") + ring(69, 63, 15) + line("M62 63h14M69 56v14"),
  walker: man(56, 30, "M56 39v24M56 46l-14 9 5 10M56 46l14 7 9-8M56 63 45 76l-3 14M56 63l9 13 12 9M80 45h1") + box(75, 28, 19, 15, 3) + solid("M81.5 32l7 3.5-7 3.5z"),
  megaphone: paper("M39 64l5 21h10l-5-18") + paper("M27 47l42-19v52L27 64z") + line("M77 43q6 11 0 22M86 36q11 18 0 36M37 43v25"),
} as const;

const rows: [keyof typeof art, string][][] = [
  [["clapper", "#d8704f"], ["runner", "#7e8a62"], ["cube", "#6d9bc9"], ["bust", "#e8c9c7"], ["timeline", "#bcd0c7"], ["camera", "#cbc8de"], ["pusher", "#f0a14a"], ["mic", "#649583"], ["scissors", "#d6b08c"], ["curve", "#6f98b8"], ["storyboard", "#b5607a"], ["play", "#9fc0b3"]],
  [["sphere", "#bcd0c7"], ["sign", "#6f98b8"], ["wave", "#d8704f"], ["phone", "#d6b08c"], ["lamp", "#b5607a"], ["pencil", "#efece1"], ["reel", "#649583"], ["walker", "#e8c9c7"], ["watch", "#cbc8de"], ["music", "#7e8a62"], ["zoom", "#f0a14a"], ["megaphone", "#6d9bc9"]],
];

rows.forEach((row, index) => {
  const tiles = row.map(([name, color], at) => `<g transform="translate(${at * STEP + (STEP - TILE) / 2} 0)"><rect width="${TILE}" height="${TILE}" rx="26" fill="${color}" stroke="none"/>${art[name]}</g>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${row.length * STEP} ${TILE}" width="${row.length * STEP}" height="${TILE}" fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">\n${tiles.join("\n")}\n</svg>\n`;
  writeFileSync(new URL(`../public/art/tiles-${index + 1}.svg`, import.meta.url), svg);
});
