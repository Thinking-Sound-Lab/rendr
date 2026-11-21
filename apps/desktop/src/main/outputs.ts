import { readdirSync, statSync, type Dirent } from "node:fs";
import { dirname, extname, join, relative } from "node:path";

import type { OutputFile } from "../shared/api.ts";

/** What a chat makes that's worth opening: renders, images, audio and scenes (not a scene's .blend1 backups). */
const OUTPUT_EXTENSIONS = new Set([
  ".mp4", ".mov", ".mkv", ".webm", ".gif",
  ".png", ".jpg", ".jpeg", ".webp", ".exr", ".tif", ".tiff",
  ".wav", ".mp3", ".m4a", ".aac",
  ".blend", ".pdf",
]);
/** Attachments the user sent, and folders that are never output. */
const SKIPPED_FOLDERS = new Set(["uploads", "node_modules", "__pycache__"]);
const MAX_DEPTH = 4;
/** Enough for a big project; a folder past it is only partly listed. */
const MAX_ENTRIES = 20_000;
/** More files than this in one folder (a render's frames) show as the folder. */
const FOLDER_AFTER = 5;

/** Files in `dir` changed since `since`, newest first, with folders full of them folded into one entry. */
export function listOutputs(dir: string, since: number, limit = 50): OutputFile[] {
  const found: OutputFile[] = [];
  let seen = 0;
  const walk = (folder: string, depth: number) => {
    let entries: Dirent[];
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (++seen > MAX_ENTRIES || entry.name.startsWith(".")) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIPPED_FOLDERS.has(entry.name)) walk(path, depth + 1);
      } else if (entry.isFile() && OUTPUT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        try {
          const modifiedAt = statSync(path).mtimeMs;
          if (modifiedAt >= since) found.push({ path: relative(dir, path), modifiedAt });
        } catch {
          // Gone since it was listed.
        }
      }
    }
  };
  walk(dir, 0);

  const byFolder = new Map<string, OutputFile[]>();
  for (const file of found) byFolder.set(dirname(file.path), [...(byFolder.get(dirname(file.path)) ?? []), file]);
  const outputs = [...byFolder].flatMap(([folder, files]) =>
    files.length > FOLDER_AFTER && folder !== "."
      ? [{ path: folder, modifiedAt: Math.max(...files.map((file) => file.modifiedAt)), count: files.length }]
      : files,
  );
  return outputs.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, limit);
}
