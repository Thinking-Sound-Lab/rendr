import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, isAbsolute, join } from "node:path";

import type { ChatAttachment } from "../../shared/api.ts";

/** A file attached to a message, once copied into the project. */
export interface Upload {
  /** Absolute path of the copy. */
  path: string;
  /** The same, relative to the project folder, as the agent and the chat show it. */
  relative: string;
  /** Set for images the agent can be shown directly. */
  mediaType?: string;
}

export const MAX_ATTACHMENTS = 20;
const MAX_PASTE_BYTES = 25_000_000;
/** The largest image sent to the agent as an image; bigger ones it opens from the folder. */
const MAX_IMAGE_BYTES = 5_000_000;
const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export function isAttachment(value: unknown): value is ChatAttachment {
  const attachment = value as Record<string, unknown>;
  if (typeof attachment?.path === "string") {
    return isAbsolute(attachment.path) && existsSync(attachment.path) && statSync(attachment.path).isFile();
  }
  return (
    typeof attachment?.name === "string" &&
    attachment.name.length > 0 &&
    attachment.name.length <= 200 &&
    attachment.data instanceof Uint8Array &&
    attachment.data.byteLength <= MAX_PASTE_BYTES
  );
}

/** A name in `dir` that isn't taken: "ref.png", then "ref-2.png", "ref-3.png"… */
function freeName(dir: string, name: string): string {
  const extension = extname(name);
  const stem = basename(name, extension) || "file";
  let candidate = `${stem}${extension}`;
  for (let n = 2; existsSync(join(dir, candidate)); n++) candidate = `${stem}-${n}${extension}`;
  return candidate;
}

/** Copies attachments into the project's uploads folder, so they stay with the project and the agent can open them. */
export function copyIntoProject(projectDir: string, attachments: ChatAttachment[]): Upload[] {
  if (attachments.length === 0) return [];
  const dir = join(projectDir, "uploads");
  mkdirSync(dir, { recursive: true });
  return attachments.map((attachment) => {
    // Path separators in a pasted name would point outside the folder; basename keeps it inside.
    const name = freeName(dir, basename("path" in attachment ? attachment.path : attachment.name));
    const path = join(dir, name);
    if ("path" in attachment) copyFileSync(attachment.path, path);
    else writeFileSync(path, attachment.data);
    const mediaType = IMAGE_TYPES[extname(name).toLowerCase()];
    const showable = mediaType !== undefined && statSync(path).size <= MAX_IMAGE_BYTES;
    return { path, relative: `uploads/${name}`, mediaType: showable ? mediaType : undefined };
  });
}

/** The message text with the attachments listed, so the agent knows where they are. */
export function withFiles(text: string, uploads: Upload[]): string {
  if (uploads.length === 0) return text;
  const list = uploads.map((upload) => `- ${upload.relative}`).join("\n");
  return `${text}\n\nAttached files, copied into the project folder:\n${list}`.trim();
}

/** An image's bytes as base64, for agents that take the image itself. */
export function imageData(upload: Upload): string {
  return readFileSync(upload.path).toString("base64");
}
