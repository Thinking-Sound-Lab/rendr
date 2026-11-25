import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, posix, resolve } from "node:path";

import { CloudError } from "../cloud/errors.ts";

/*
 * The files a project's scene uses beside it (linked .blend files, textures, caches), uploaded from this computer.
 * They keep their paths relative to the scene's folder, so the scene's relative paths (//chars/mia.blend,
 * //../assets/dog.blend) find them on the project's machine, which puts them around the scene each step opens. A
 * project's files have one top folder; the scene is in `sceneDir` under it.
 */

/** projects/<id>/files.json: every file uploaded to the project, by its path from the top of the project's files. */
export interface FilesManifest {
  files: Record<string, { size: number; sha256: string }>;
}

/** A file on this computer and the path it has in the project. */
export interface LocalFile {
  /** "/"-separated, from the top of the project's files. */
  path: string;
  file: string;
  size: number;
}

/** A file that wasn't uploaded, and why. */
export interface LeftOut {
  path: string;
  why: string;
}

/** The scene each step opens and the scene it saves, in the scene's folder: no project file can have these paths. */
const RESERVED = ["scene.blend", "scene-out.blend"];
export const MAX_FILES = 10_000;
const MAX_PATH = 1024;
/** Blender's backups of a .blend saved over (scene.blend1, scene.blend2, ...). */
const BACKUP = /\.blend\d+$/;

/** Whether `path` is one a project file can have: relative, "/"-separated, with no "." or ".." parts. */
export function isProjectPath(path: string): boolean {
  if (!path || path.length > MAX_PATH || path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path)) return false;
  return path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** Whether `path` is, or is in, one of the paths the scene's own files have in `sceneDir`. */
export function isReserved(path: string, sceneDir: string): boolean {
  return RESERVED.some((name) => {
    const reserved = sceneDir ? `${sceneDir}/${name}` : name;
    return path === reserved || path.startsWith(`${reserved}/`);
  });
}

/**
 * The project path of a file at `relative` (to the folder uploaded) put in `into`, itself relative to the scene's
 * folder and allowed to climb out of it with "..", but not out of the project's files. Undefined if it can't go there.
 */
export function projectPath(sceneDir: string, into: string | undefined, relative: string): string | undefined {
  const joined = posix.normalize(posix.join(sceneDir || ".", into ?? ".", relative));
  return isProjectPath(joined) ? joined : undefined;
}

/**
 * Pairs of paths where one is a folder the other is in, like "tex" and "tex/wood.png": a machine can't have both.
 * Each pair is a path in `adding` and a path in `listed` or `adding`.
 */
export function folderClashes(adding: string[], listed: string[]): Array<[string, string]> {
  const all = [...new Set([...listed, ...adding])].sort();
  const clashes: Array<[string, string]> = [];
  const added = new Set(adding);
  // Sorted, a folder's files come right after it, before any sibling ("tex", "tex/wood.png", "tex2").
  for (let index = 0; index < all.length; index++) {
    for (let next = index + 1; next < all.length && all[next]!.startsWith(all[index]!); next++) {
      if (all[next]!.startsWith(`${all[index]}/`) && (added.has(all[index]!) || added.has(all[next]!))) clashes.push([all[index]!, all[next]!]);
    }
  }
  return clashes;
}

/**
 * The files in `source`: the file itself, at its name, or every file in the folder and its subfolders, at its path
 * relative to the folder. Hidden files and folders and Blender's .blend1 backups are left out. Reads no contents.
 */
export function localFiles(source: string): { files: Array<{ relative: string; file: string; size: number }>; left: LeftOut[] } {
  let top;
  try {
    top = statSync(source);
  } catch {
    throw new CloudError("invalid", `There's no file or folder at ${source}.`);
  }
  if (top.isFile()) return { files: [{ relative: basename(source), file: resolve(source), size: top.size }], left: [] };

  const files: Array<{ relative: string; file: string; size: number }> = [];
  const left: LeftOut[] = [];
  const visit = (folder: string, relative: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      const full = join(folder, entry.name);
      if (entry.name.startsWith(".")) {
        left.push({ path, why: "hidden" });
        continue;
      }
      if (BACKUP.test(entry.name)) {
        left.push({ path, why: "a Blender backup" });
        continue;
      }
      // A link to a folder could lead back up the tree: only links to files are followed.
      const stats = entry.isSymbolicLink() ? statSync(full, { throwIfNoEntry: false }) : undefined;
      if (entry.isDirectory()) visit(full, path);
      else if (entry.isFile() || stats?.isFile()) files.push({ relative: path, file: full, size: (stats ?? statSync(full)).size });
      else left.push({ path, why: "not a file" });
      if (files.length > MAX_FILES) throw new CloudError("invalid", `${source} has more than ${MAX_FILES} files. Upload the folders the scene uses one by one.`);
    }
  };
  visit(resolve(source), "");
  return { files, left };
}

/** Every file in `folder` and its subfolders, but hidden ones, as paths relative to it. */
export function filesIn(folder: string): Array<{ relative: string; file: string; size: number }> {
  return localFiles(folder).files;
}

/** The file's SHA-256, in hex, read in pieces. Stops, throwing, when `signal` aborts. */
export async function sha256(file: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * SHA-256s of files on this computer, with the size and time each had, so a file that hasn't changed since isn't
 * read again: a call that has to stop in time spends it sending, not reading what was sent before.
 */
export class FileHashes {
  #file: string;
  #known: Record<string, { size: number; mtimeMs: number; sha256: string }>;

  constructor(file: string) {
    this.#file = file;
    try {
      this.#known = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      this.#known = {};
    }
  }

  async of(file: string, signal?: AbortSignal): Promise<string> {
    const stats = statSync(file);
    const known = this.#known[file];
    if (known && known.size === stats.size && known.mtimeMs === stats.mtimeMs) return known.sha256;
    const hash = await sha256(file, signal);
    this.#known[file] = { size: stats.size, mtimeMs: stats.mtimeMs, sha256: hash };
    return hash;
  }

  save(): void {
    mkdirSync(dirname(this.#file), { recursive: true });
    writeFileSync(`${this.#file}.part`, JSON.stringify(this.#known));
    renameSync(`${this.#file}.part`, this.#file);
  }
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

/** A .blend starts with "BLENDER", or with zstd's or gzip's magic number when Blender compressed it. */
export function looksLikeBlend(head: Buffer): boolean {
  if (head.subarray(0, 7).toString("latin1") === "BLENDER") return true;
  if (head.subarray(0, 4).equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd]))) return true;
  return head.subarray(0, 2).equals(Buffer.from([0x1f, 0x8b]));
}
