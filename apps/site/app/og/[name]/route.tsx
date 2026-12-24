import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { markFile } from "../../../components/mark-svg.ts";
import { allPosts } from "../../../lib/blog.ts";
import { PAGES, type PageKey } from "../../../lib/pages.ts";

/**
 * The picture a page or post shows when someone shares it: its words on a card over one of rendr's renders. Built with
 * the site, at the addresses lib/pages.ts's shareImage() gives. The home page has its own (app/opengraph-image.tsx).
 */
export const dynamic = "force-static";
export const dynamicParams = false;

const COVERS: Record<PageKey, string> = {
  product: "/blog/channel-ideas.jpg",
  rendering: "/blog/cloud-rendering.jpg",
  faceless: "/blog/3d-shorts.jpg",
  mcp: "/blog/blender-mcp.jpg",
  skill: "/blog/channel-ideas.jpg",
  game: "/game/share.jpg",
  pricing: "/blog/render-cost.jpg",
  blog: "/blog/faster-renders.jpg",
};

/** A post's title in lines that fit the card. The image renderer sizes the card before it wraps text, so it can't. */
function titleLines(title: string): string[] {
  const lines = [""];
  for (const word of title.split(" ")) {
    const line = `${lines.at(-1)} ${word}`.trim();
    if (line.length <= 26) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

/** Every share image: its file name, its words and the picture behind them. */
function cards(): Map<string, { lines: readonly string[]; cover: string }> {
  return new Map([
    ...Object.entries(PAGES).map(([key, page]) => [`${key}.png`, { lines: page.share as readonly string[], cover: COVERS[key as PageKey] }] as const),
    ...allPosts().map(post => [`blog-${post.slug}.png`, { lines: titleLines(post.title.toUpperCase()), cover: post.cover }] as const),
  ]);
}

export function generateStaticParams() {
  return [...cards().keys()].map(name => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const card = cards().get((await params).name);
  if (!card) return new Response("Not found", { status: 404 });
  const root = process.cwd();
  const [cover, font] = await Promise.all([
    readFile(join(root, "public", card.cover)),
    // The image renderer reads WOFF, not WOFF2.
    readFile(join(root, "node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff")),
  ]);
  const ink = "#0b0b0b";
  const fontSize = card.lines.some(line => line.length > 20) ? 68 : 88;
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: ink, fontFamily: "Bebas Neue" }}>
        <img src={`data:image/jpeg;base64,${cover.toString("base64")}`} width={1200} height={675} style={{ position: "absolute", left: 0, top: -22 }} />
        <div style={{ position: "absolute", left: 48, bottom: 48, display: "flex", flexDirection: "column", maxWidth: 860, padding: "26px 34px 22px",
          background: "#ffffff", border: `5px solid ${ink}`, boxShadow: `8px 8px 0 ${ink}`, color: ink }}>
          {card.lines.map(line => <div key={line} style={{ display: "flex", fontSize, lineHeight: 0.95 }}>{line}</div>)}
          <div style={{ display: "flex", alignItems: "center", marginTop: 18, fontSize: 36, lineHeight: 1, color: "#3a3833" }}>
            <img src={`data:image/svg+xml;base64,${Buffer.from(markFile({ size: 56 })).toString("base64")}`} width={56} height={56} style={{ marginRight: 14 }} />
            RENDR
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: [{ name: "Bebas Neue", data: font, weight: 400, style: "normal" }] },
  );
}
