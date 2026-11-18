import { readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

import type { SceneReport } from "./report.ts";

/*
 * What a cloud render needs beside the packed .blend: files Blender can't pack (image sequences, movie
 * clips, Alembic/USD caches) and simulation caches on disk. They go up with the same paths relative to the
 * scene's folder, which is where the packed copy's relative paths point.
 */

export interface UploadRoots {
  /** Files and folders to upload, relative to the scene's folder. */
  inside: string[];
  /** Ones outside the scene's folder, which rendr can't place on the render machine. */
  outside: string[];
}

/** The files and folders to upload. Reads nothing from disk. */
export function uploadRoots(report: SceneReport): UploadRoots {
  const folder = dirname(report.file);
  const paths = new Set<string>();
  for (const file of report.externalFiles) {
    if (file.packed || file.packable || !file.exists) continue;
    // An image sequence is one image whose frames are the files in its folder.
    paths.add(file.kind === "image" ? dirname(file.path) : file.path);
  }
  for (const sim of report.simulations) {
    if (sim.onDisk && sim.exists && sim.path) paths.add(sim.path);
  }

  const roots: UploadRoots = { inside: [], outside: [] };
  for (const path of paths) {
    const inside = relative(folder, path);
    if (inside && !inside.startsWith(`..${sep}`) && inside !== ".." && !isAbsolute(inside)) roots.inside.push(inside);
    else roots.outside.push(path);
  }
  return roots;
}

/** Every file under `roots` (relative to `folder`), as paths relative to `folder` with "/" separators. */
export function listUploadFiles(folder: string, roots: string[]): string[] {
  const files = new Set<string>();
  const visit = (path: string) => {
    const full = join(folder, path);
    if (statSync(full).isDirectory()) {
      for (const entry of readdirSync(full)) visit(join(path, entry));
    } else {
      files.add(path.split(sep).join("/"));
    }
  };
  for (const root of roots) visit(root);
  return [...files].sort();
}
