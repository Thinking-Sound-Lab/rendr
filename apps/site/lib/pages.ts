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
    title: "AI 3D Animation Studio for Claude and ChatGPT | Rendr",
    description: "How Rendr turns a topic into a finished 3D video. Claude, ChatGPT or Cursor writes, animates and narrates it in Blender, and you approve each step.",
    blurb: "How Rendr works",
    share: "An animation studio run by your agent",
  },
  rendering: {
    path: "/product/blender-cloud-rendering",
    name: "Blender cloud rendering",
    title: "Blender Render Farm & Cloud Rendering for AI Agents | Rendr",
    description: "Render .blend files on cloud NVIDIA GPUs from your AI agent or the command line. Check the scene, see an estimate and time test frames first.",
    blurb: "Render your .blend files on cloud GPUs",
    share: "Blender rendering for AI agents",
  },
  faceless: {
    path: "/product/faceless-videos",
    name: "Faceless 3D videos",
    title: "Make Faceless Videos With AI 3D Animation | Rendr",
    description: "Make faceless videos for YouTube with Claude, ChatGPT or Cursor. Your agent writes, animates and narrates each one in 3D, and you never go on camera.",
    blurb: "From a topic to a narrated video",
    share: "Faceless videos in 3D, with AI",
  },
  mcp: {
    path: "/product/blender-mcp",
    name: "Blender MCP server",
    title: "Blender MCP Server for Claude, ChatGPT & Cursor | Rendr",
    description: "A remote Blender MCP server. Connect Claude, ChatGPT or Cursor by URL to build scenes, preview frames and render on cloud GPUs, with no add-on to install.",
    blurb: "Connect your agent by URL",
    share: "A Blender MCP server in the cloud",
  },
  skill: {
    path: "/product/3d-animation-skill",
    name: "3D animation skill",
    title: `3D Animation Skill for Claude and Codex, ${SKILL_PRICE} Once | Rendr`,
    description: `A Blender animation skill for your AI agent. Pay ${SKILL_PRICE} once, install it in Claude or Codex, and make 3D videos on your own computer. No subscription.`,
    blurb: `${SKILL_PRICE} once, on your own computer`,
    share: "A 3D animation skill for your AI agent",
  },
  stickman: {
    path: "/product/stickman-skill",
    name: "Stickman stories skill",
    title: "Stickman Animation Skill for Claude and Codex | Rendr",
    description: `Make stickman story Shorts with your AI agent. It writes, draws and edits each one in the browser on your computer, without Blender. ${SKILL_PRICE} once, or any plan.`,
    blurb: "Story Shorts, drawn without Blender",
    share: "Stickman stories, made by your agent",
  },
  pricing: {
    path: "/pricing",
    name: "Pricing",
    title: "Pricing: Plans for Faceless 3D YouTube Videos | Rendr",
    description: "Monthly plans for making faceless 3D YouTube videos, with narration, music and GPU rendering included. No automatic overages. Cancel anytime.",
    blurb: "Plans, credits and GPU rates",
    share: "Simple monthly pricing",
  },
  blog: {
    path: "/blog",
    name: "Blog",
    title: "Blog: Faceless YouTube Channels in 3D, Blender & AI | Rendr",
    description: "Practical guides to starting a faceless YouTube channel in 3D, making Shorts with AI, and using AI agents with Blender, by the Rendr team.",
    blurb: "Guides to faceless 3D YouTube and Blender",
    share: "Notes from the render room",
  },
} as const;

export type PageKey = keyof typeof PAGES;
export type Page = (typeof PAGES)[PageKey];

/** The skills' pages, then the others about what rendr does, in the order the menus list them. */
export const PRODUCT_PAGES = [PAGES.skill, PAGES.stickman, PAGES.rendering, PAGES.faceless, PAGES.mcp] as const;

/** Where a page's or a blog post's share image is (app/og/[name]). */
export function shareImage(key: PageKey | `blog-${string}`): string {
  return `/og/${key}.png`;
}
