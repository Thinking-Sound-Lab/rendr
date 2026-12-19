import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { allPosts, headingId, parsePost } from "../lib/blog.ts";
import { PAGES } from "../lib/pages.ts";
import { breadcrumbNode, faqNode, jsonLd, metadataFor } from "../lib/seo.ts";

const site = new URL("../", import.meta.url);
const at = (path: string) => new URL(path, site);
const posts = allPosts(fileURLToPath(at("content/blog")));
const pages = Object.values(PAGES);

/** Public addresses: the pages, the posts, and what else the site serves. */
const addresses = new Set(["/", "/login", "/dashboard", "/terms", "/privacy", "/llms.txt", "/feed.xml", "/game/redline-run", ...pages.map(page => page.path), ...posts.map(post => post.path)]);

test("every page and post has its own title and description, short enough for search results", () => {
  const all = [...pages, ...posts.map(post => ({ path: post.path, title: `${post.title} | Rendr`, description: post.description }))];
  for (const { path, title, description } of all) {
    assert.ok(title.length >= 25 && title.length <= 62, `${path}: its title is ${title.length} characters`);
    assert.ok(description.length >= 110 && description.length <= 160, `${path}: its description is ${description.length} characters`);
  }
  for (const key of ["path", "title", "description"] as const) assert.equal(new Set(all.map(page => page[key])).size, all.length, `two pages share a ${key}`);
});

test("each page's head names its own address and a share image", () => {
  for (const key of Object.keys(PAGES) as (keyof typeof PAGES)[]) {
    const { alternates, openGraph, twitter } = metadataFor(key);
    assert.equal(alternates?.canonical, PAGES[key].path);
    for (const images of [openGraph?.images, twitter?.images]) assert.match(JSON.stringify(images), new RegExp(`/og/${key}\\.png`));
  }
});

test("each page in the list is a page of the site", () => {
  for (const { path } of pages) {
    // The pricing page is built once per currency, and middleware.ts serves it at /pricing.
    assert.ok(existsSync(at(path === "/pricing" ? "app/home/[currency]/pricing/page.tsx" : `app${path}/page.tsx`)), path);
  }
});

test("posts have a cover, a product page and links that lead somewhere", () => {
  assert.ok(posts.length > 0);
  for (const post of posts) {
    assert.match(post.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, post.slug);
    assert.ok(existsSync(at(`public${post.cover}`)), `${post.slug}: ${post.cover}`);
    assert.ok(addresses.has(post.related), `${post.slug}: ${post.related}`);
    const links = [...post.body.matchAll(/\]\(([^)]+)\)/g)].map(([, href]) => href!);
    for (const href of links) {
      if (href.startsWith("/")) assert.ok(addresses.has(href), `${post.slug} links to ${href}`);
      else assert.match(href, /^https:\/\//, `${post.slug} links to ${href}`);
    }
    assert.ok(links.filter(href => href.startsWith("/")).length >= 3, `${post.slug} links to fewer than three of the site's pages`);
    assert.equal(new Set(post.headings.map(heading => heading.id)).size, post.headings.length, `${post.slug} has two headings with one address`);
    assert.ok(!/^# /m.test(post.body.replace(/^```[\s\S]*?^```/gm, "")), `${post.slug} has a second title`);
  }
});

test("links in the site's own pages lead somewhere", () => {
  for (const folder of ["components", "app"]) {
    for (const file of readdirSync(at(folder), { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".tsx")) continue;
      const source = readFileSync(at(`${folder}/${file}`), "utf8");
      for (const [, href] of source.matchAll(/["'](\/(?:product|game|pricing|blog)(?:\/[a-z0-9-]+)*)["']/g)) assert.ok(addresses.has(href!), `${file} links to ${href}`);
    }
  }
});

test("a post with a missing or wrong detail stops the build and says which", () => {
  const post = (changes: Record<string, string | undefined>) => {
    const details = { title: "A title", description: "About it", date: "2026-12-19", tag: "YouTube", cover: "/blog/a.jpg", coverAlt: "A picture", related: "/product", ...changes };
    return `---\n${Object.entries(details).filter(([, value]) => value !== undefined).map(([name, value]) => `${name}: ${value}`).join("\n")}\n---\n\nHello.\n\n## What it costs\n\n\`\`\`\n## not a heading\n\`\`\`\n`;
  };
  const read = parsePost("a", post({ title: "Rendering: a guide" }));
  assert.equal(read.title, "Rendering: a guide");
  assert.equal(read.updated, "2026-12-19");
  assert.deepEqual(read.headings, [{ id: "what-it-costs", text: "What it costs" }]);
  assert.throws(() => parsePost("a", post({ title: undefined })), /a\.md needs a title/);
  assert.throws(() => parsePost("a", post({ date: "19 December" })), /date that isn't like/);
  assert.throws(() => parsePost("a", post({ tag: "News" })), /needs a tag, one of/);
  assert.throws(() => parsePost("a", "Hello."), /between two --- lines/);
  assert.equal(headingId("Don’t stop: 4 tips!"), "dont-stop-4-tips");
});

test("structured data can't close its script tag, and lists what it's given", () => {
  const text = jsonLd("https://rendr.example", [faqNode([{ q: "</script>?", a: "No." }]), breadcrumbNode("https://rendr.example", [PAGES.blog])]);
  assert.ok(!text.includes("<"));
  const graph = JSON.parse(text)["@graph"] as { "@type": string; itemListElement?: { item: string }[] }[];
  assert.deepEqual(graph.map(node => node["@type"]), ["Organization", "WebSite", "FAQPage", "BreadcrumbList"]);
  assert.deepEqual(graph[3]!.itemListElement!.map(item => item.item), ["https://rendr.example/", "https://rendr.example/blog"]);
});
