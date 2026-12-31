import { SHORTS } from "../../../components/renders.ts";
import { shareCard } from "../../../components/share-card";
import { allPosts } from "../../../lib/blog.ts";
import { PAGES, type PageKey } from "../../../lib/pages.ts";

/**
 * The picture a page or post shows when someone shares it: its words beside rendr's renders. Built with the site,
 * at the addresses lib/pages.ts's shareImage() gives. The home page has its own (app/opengraph-image.tsx).
 */
export const dynamic = "force-static";
export const dynamicParams = false;

const [mirror, dollar, coin] = SHORTS;
/** Four graphics cards, two by two. The left two fit whole. */
const CARDS = "/blog/render-cost.jpg";

const PICTURES: Record<PageKey, readonly string[]> = {
  product: [dollar.poster, coin.poster],
  skills: ["/renders/stickman.jpg", "/renders/cobalt-reels.jpg"],
  rendering: ["/blog/cloud-rendering.jpg"],
  faceless: [coin.poster, mirror.poster],
  mcp: ["/blog/blender-mcp.jpg"],
  skill: ["/blog/faceless-channel.jpg"],
  stickman: ["/renders/stickman.jpg", "/renders/stickman-crowd.jpg"],
  cobalt: ["/renders/cobalt-reels.jpg", "/renders/cobalt-reels-result.jpg"],
  crimson: ["/renders/crimson-studio-reels.jpg", "/renders/crimson-studio-reels-number.jpg"],
  cutalike: ["/renders/cutalike.jpg", "/renders/cutalike-tv.jpg"],
  pricing: [CARDS],
  blog: ["/blog/faster-renders.jpg"],
};

/** Every share image: its file name, its words and its pictures. */
function cards(): Map<string, { text: string; pictures: readonly string[] }> {
  return new Map([
    ...Object.entries(PAGES).map(([key, page]) => [`${key}.png`, { text: page.share as string, pictures: PICTURES[key as PageKey] }] as const),
    ...allPosts().map(post => [`blog-${post.slug}.png`, { text: post.title, pictures: [post.cover] }] as const),
  ]);
}

export function generateStaticParams() {
  return [...cards().keys()].map(name => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const card = cards().get((await params).name);
  return card ? shareCard({ ...card, side: card.pictures[0] === CARDS ? "left" : "center" }) : new Response("Not found", { status: 404 });
}
