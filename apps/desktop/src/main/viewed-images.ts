import { extname, isAbsolute } from "node:path";

import type { ChatItem } from "../shared/api.ts";

/** Pictures the window can show: what Claude's Read and Codex's view_image take, plus bitmaps. */
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif"]);

export function isImagePath(path: string): boolean {
  return isAbsolute(path) && IMAGE_EXTENSIONS.has(extname(path).toLowerCase());
}

/**
 * The picture a step looked at or made. Chats saved before steps said so still have Claude's Read input, as JSON.
 */
export function pictureOf(item: Extract<ChatItem, { kind: "tool" }>): string | undefined {
  if (item.image) return item.image;
  if (!item.title.startsWith("Read ") || !item.detail?.startsWith("{")) return undefined;
  try {
    const path = (JSON.parse(item.detail) as { file_path?: unknown }).file_path;
    return typeof path === "string" && isImagePath(path) ? path : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The images an agent looked at or made, which the window may show (after T3 Code's viewed images). The window
 * asks for files by path, so only these are served: nothing else on disk.
 */
export class ViewedImages {
  #paths = new Set<string>();

  allow(path: string | undefined): void {
    if (path && isImagePath(path)) this.#paths.add(path);
  }

  has(path: string): boolean {
    return this.#paths.has(path);
  }
}
