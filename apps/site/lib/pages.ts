import { SKILL_PRICE } from "./skill-price.ts";

/**
 * The website's public pages, in one list: their titles and descriptions for search results, the menus, the sitemap and
 * the share images all read it, so a page can't be in one and missing from another. The home page and the legal pages
 * write their own metadata.
 *
 * Google shows about 60 characters of a title and 155 of a description; test/pages.test.ts holds them to that.
 */
export const PAGES = {
  product: {
    path: "/product",
    /** In menus and breadcrumbs. */
    name: "Product",
    title: "AI 3D Animation Studio for Claude and Codex | Rendr",
    description: "How Rendr turns a topic into a finished 3D video. Claude or Codex writes, animates and narrates it in Blender, and you approve each step.",
    blurb: "How Rendr works",
    share: ["AN ANIMATION STUDIO", "RUN BY YOUR AGENT"],
  },
  rendering: {
    path: "/product/blender-cloud-rendering",
    name: "Blender cloud rendering",
    title: "Blender Render Farm & Cloud Rendering for AI Agents | Rendr",
    description: "Render .blend files on cloud NVIDIA GPUs from Claude, Codex or the command line. Check the scene, see an estimate and time test frames first.",
    blurb: "Render your .blend files on cloud GPUs",
    share: ["BLENDER RENDERING", "FOR AI AGENTS"],
  },
  faceless: {
    path: "/product/faceless-videos",
    name: "Faceless 3D videos",
    title: "Make Faceless Videos With AI 3D Animation | Rendr",
    description: "Make faceless videos for YouTube with Claude or Codex. Your agent writes, animates and narrates each one in 3D, and you never go on camera.",
    blurb: "From a topic to a narrated video",
    share: ["FACELESS VIDEOS", "IN 3D, WITH AI"],
  },
  mcp: {
    path: "/product/blender-mcp",
    name: "Blender MCP server",
    title: "Blender MCP Server for Claude and Codex | Rendr",
    description: "A remote Blender MCP server. Connect Claude or Codex by URL to build scenes, preview frames and render on cloud GPUs, with no add-on to install.",
    blurb: "Connect Claude or Codex by URL",
    share: ["A BLENDER MCP SERVER", "IN THE CLOUD"],
  },
  skill: {
    path: "/product/3d-animation-skill",
    name: "3D animation skill",
    title: `3D Animation Skill for Claude and Codex, ${SKILL_PRICE} Once | Rendr`,
    description: `A Blender animation skill for your AI agent. Pay ${SKILL_PRICE} once, install it in Claude or Codex, and make 3D videos on your own computer. No subscription.`,
    blurb: `${SKILL_PRICE} once, on your own computer`,
    share: ["A 3D ANIMATION SKILL", "FOR YOUR AI AGENT"],
  },
  game: {
    path: "/game",
    name: "Game",
    title: "Browser Games: 3D Motorcycle Racing | Rendr",
    description: "Play 3D games in your browser, with nothing to install. Race seven rivals through a desert canyon in Redline Run, by keyboard or touch.",
    blurb: "3D games to play in your browser",
    share: ["3D GAMES", "IN YOUR BROWSER"],
  },
  pricing: {
    path: "/pricing",
    name: "Pricing",
    title: "Pricing: Plans for Faceless 3D YouTube Videos | Rendr",
    description: "Monthly plans for making faceless 3D YouTube videos, with narration, music and GPU rendering included. No automatic overages. Cancel anytime.",
    blurb: "Plans, credits and GPU rates",
    share: ["SIMPLE MONTHLY", "PRICING"],
  },
  blog: {
    path: "/blog",
    name: "Blog",
    title: "Blog: Faceless YouTube Channels in 3D, Blender & AI | Rendr",
    description: "Practical guides to starting a faceless YouTube channel in 3D, making Shorts with AI, and using Claude or Codex with Blender, by the Rendr team.",
    blurb: "Guides to faceless 3D YouTube and Blender",
    share: ["NOTES FROM THE", "RENDER ROOM"],
  },
} as const;

export type PageKey = keyof typeof PAGES;
export type Page = (typeof PAGES)[PageKey];

/** The pages under Product, in the order the menus list them. */
export const PRODUCT_PAGES = [PAGES.faceless, PAGES.skill, PAGES.rendering, PAGES.mcp] as const;

/** Where a page's or a blog post's share image is (app/og/[name]). */
export function shareImage(key: PageKey | `blog-${string}`): string {
  return `/og/${key}.png`;
}
