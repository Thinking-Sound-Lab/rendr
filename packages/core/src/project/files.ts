import { createHash } from "node:crypto";
import { createReadStream, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { CloudError } from "../cloud/errors.ts";

/*
 * The files a project's scene uses beside it (linked .blend files, textures, caches), uploaded from this computer.
 * They keep their paths relative to the scene's folder, so the scene's relative paths (//chars/mia.blend) find them
 * on the project's machine, which puts them next to the scene each step opens.
 */

/** projects/<id>/files.json: every file uploaded to the project, by its path beside the scene. */
export interface FilesManifest {
  files: Record<string, { size: number; sha256: string }>;
}

/** A file on this computer and the path it has in the project. */
export interface LocalFile {
  /** "/"-separated, relative to the scene's folder. */
  path: string;
  file: string;
  size: number;
}

/** Where a step's Blender has its own files, beside the scene: an upload can't take these paths. */
const RESERVED = new Set(["scene.blend", "scene-out.blend"]);
const MAX_FILES = 10_000;
const MAX_PATH = 1024;
/** Blender's backups of a .blend saved over (scene.blend1, scene.blend2, ...). */
const BACKUP = /\.blend\d+$/;

/** Whether `path` is one a project file can have: relative, "/"-separated, inside the scene's folder. */
export function isProjectPath(path: string): boolean {
  if (!path || path.length > MAX_PATH || path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path) || RESERVED.has(path)) return false;
  return path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/**
 * The files to upload from `source`: the file, or every file in the folder and its subfolders, at its path relative
 * to the folder, under `into` if given. Hidden files and folders and Blender's .blend1 backups are left out and
 * named in `left`. Reads no file's contents.
 */
export function localFiles(source: string, into?: string): { files: LocalFile[]; left: string[] } {
  const prefix = into?.replace(/^\/+|\/+$/g, "") ?? "";
  if (into !== undefined && prefix !== "" && !isProjectPath(prefix)) {
    throw new CloudError("invalid", `"${into}" isn't a folder in the project. Name one relative to the scene's folder, like assets/chars.`);
  }
  const place = (path: string) => (prefix ? `${prefix}/${path}` : path);
  let top;
  try {
    top = statSync(source);
  } catch {
    throw new CloudError("invalid", `There's no file or folder at ${source}.`);
  }
  const files: LocalFile[] = [];
  const left: string[] = [];
  const add = (path: string, file: string, size: number) => {
    if (!isProjectPath(path)) {
      throw new CloudError("invalid", `${file} can't be uploaded as "${path}": ${RESERVED.has(path) ? "the project's scene has that name. Put it in a folder with --to" : "that isn't a path inside the project"}.`);
    }
    files.push({ path, file, size });
    if (files.length > MAX_FILES) throw new CloudError("invalid", `${source} has more than ${MAX_FILES} files. Upload the folders the scene uses one by one.`);
  };

  if (top.isFile()) {
    add(place(basename(source)), resolve(source), top.size);
    return { files, left };
  }
  const visit = (folder: string, relative: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      const full = join(folder, entry.name);
      if (entry.name.startsWith(".") || BACKUP.test(entry.name)) {
        left.push(path);
        continue;
      }
      // A link to a folder could lead back up the tree: only links to files are followed.
      const stats = entry.isSymbolicLink() ? statSync(full, { throwIfNoEntry: false }) : undefined;
      if (entry.isDirectory()) visit(full, path);
      else if (entry.isFile() || stats?.isFile()) add(place(path), full, (stats ?? statSync(full)).size);
      else left.push(path);
    }
  };
  visit(resolve(source), "");
  return { files, left };
}

/** The file's SHA-256, in hex, read in pieces. */
export async function sha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** files.json as stored, or an empty list. One that isn't rendr's is refused rather than written over. */
export function parseManifest(text: string | undefined, key: string): FilesManifest {
  if (text === undefined) return { files: {} };
  try {
    const value = JSON.parse(text) as FilesManifest;
    if (value && typeof value.files === "object" && value.files !== null && !Array.isArray(value.files)) return value;
  } catch {
    // Refused below.
  }
  throw new CloudError("invalid", `${key} isn't the list of files rendr keeps, so rendr won't change it.`);
}

/** "1.2 MB" and the like, for messages, as render jobs say it. */
export function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A .blend starts with "BLENDER", or with zstd's or gzip's magic number when Blender compressed it. */
export function looksLikeBlend(head: Buffer): boolean {
  if (head.subarray(0, 7).toString("latin1") === "BLENDER") return true;
  if (head.subarray(0, 4).equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]))) return true;
  return head.subarray(0, 2).equals(Buffer.from([0x1f, 0x8b]));
}
