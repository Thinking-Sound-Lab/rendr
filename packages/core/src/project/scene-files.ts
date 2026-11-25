import { createHash } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { basename, dirname, posix, relative, sep } from "node:path";

import { CloudError } from "../cloud/errors.ts";
import type { ExternalFile, SceneReport } from "../scene/report.ts";
import { filesIn, isReserved, MAX_FILES, type LocalFile } from "./files.ts";

/*
 * What `rendr project init --from` uploads with a scene: every file it uses, found by inspecting it, at the path it
 * has relative to the scene's folder. The project's files get a top folder high enough for paths like
 * //../assets/mia.blend, but never this computer's home folder or above it: a file out there goes up under
 * outside/, and the copy of the scene that's uploaded points at it there. So do the scene's own absolute paths.
 */

export interface SceneFiles {
  /** The scene's folder in the project's files, "/"-separated: "" when it's their top folder. */
  sceneDir: string;
  /** Every file the scene uses that the project can have, at its path from the top of the project's files. */
  files: LocalFile[];
  /** Paths the uploaded copy of the scene uses instead: the absolute path inspect_scene.py reports → "//" path. */
  relink: Record<string, string>;
  /** What the user should know: files that aren't on this computer, and paths a cloud machine can't follow. */
  notes: string[];
}

/** One file the scene uses, or one folder (an image sequence, UDIM tiles, a cache). */
interface Unit {
  /** Its real path. */
  at: string;
  folder: boolean;
  refs: ExternalFile[];
  /** The point cache folder Blender names after the scene (blendcache_<name>). It's scene.blend in the cloud. */
  sceneCache: boolean;
}

/** Plans the upload of the files `report`'s scene uses. `home` is this computer's home folder. Reads only file sizes. */
export function planSceneFiles(report: SceneReport, home: string): SceneFiles {
  const scene = realpathSync(report.file);
  const sceneFolder = dirname(scene);
  const notes: string[] = [];
  const missing = new Set<string>();
  const units = new Map<string, Unit>();
  const add = (path: string, folder: boolean, ref?: ExternalFile, sceneCache = false) => {
    const at = realpathSync(path);
    if (at === scene) return;
    const unit = units.get(at) ?? { at, folder, refs: [], sceneCache };
    if (ref) unit.refs.push(ref);
    units.set(at, unit);
  };

  for (const file of report.externalFiles) {
    if (file.packed) continue;
    if (!file.exists) {
      missing.add(file.stored ?? file.path);
      continue;
    }
    // An image sequence is the files in its folder; a UDIM image's path names its tiles, which are in its folder.
    const folder = file.kind === "image" && (file.source === "SEQUENCE" || file.source === "TILED");
    add(folder ? dirname(file.path) : file.path, folder, file);
  }
  for (const sim of report.simulations) {
    if (!sim.onDisk || !sim.exists || !sim.path) continue;
    if (sim.stored && !sim.stored.startsWith("//")) {
      notes.push(`"${sim.owner}" keeps its cache at ${sim.stored}, a full path the cloud machine can't follow. Make it relative (File › External Data › Make Paths Relative) and start the project again.`);
      continue;
    }
    add(sim.path, true, undefined, realpathSync(sim.path) === realpathSync(`${sceneFolder}${sep}blendcache_${basename(scene, ".blend")}`));
  }
  if (missing.size) {
    notes.push(`The scene uses files that aren't on this computer, so the project doesn't have them: ${[...missing].sort().join(", ")}. Upload them with \`rendr project upload\` once you have them.`);
  }

  // The highest folder above the scene that a file it uses shares with it, if the project's files can go up that far.
  let root = sceneFolder;
  for (const unit of units.values()) {
    const shared = sharedFolder(sceneFolder, unit.at);
    if (shared.length < root.length && canHoldFiles(shared, home)) root = shared;
  }
  const sceneDir = toPosix(relative(root, sceneFolder));

  // Where each goes in the project. A file that isn't under the top folder goes under outside/.
  const bases = new Map<string, string>();
  for (const unit of units.values()) {
    let base = unit.sceneCache ? posix.join(sceneDir, "blendcache_scene") : isInside(root, unit.at) ? toPosix(relative(root, unit.at)) : "";
    if (!base || isReserved(base, sceneDir)) base = `outside/${createHash("sha256").update(unit.at).digest("hex").slice(0, 8)}/${basename(unit.at)}`;
    bases.set(unit.at, base);
  }

  const files: LocalFile[] = [];
  const relink: Record<string, string> = {};
  for (const unit of units.values()) {
    const base = bases.get(unit.at)!;
    let used = unit.refs.length === 0;
    for (const ref of unit.refs) {
      const target = unit.folder ? `${base}/${basename(ref.path)}` : base;
      if (!ref.usedBy && !ref.indirect) {
        // The scene's own path, or a .blend it links itself: the copy points at wherever the file is in the project.
        used = true;
        if (lookedFor(ref.stored, sceneDir) !== target) relink[ref.path] = `//${posix.relative(sceneDir, target)}`;
        continue;
      }
      // A path another .blend holds, relative to where that .blend is in the project. A .blend linked through
      // another one has its path relative to the scene, as Blender keeps it.
      const holder = ref.usedBy ? bases.get(realOrSame(ref.usedBy)) : sceneDir ? `${sceneDir}/scene.blend` : "scene.blend";
      if (holder !== undefined && lookedFor(ref.stored, posix.dirname(holder)) === target) {
        used = true;
        continue;
      }
      const name = ref.usedBy ? basename(ref.usedBy) : "A .blend the scene links";
      notes.push(
        `${name} uses ${ref.stored ?? ref.path} by ${ref.stored?.startsWith("//") ? "a path outside the project's files" : "its full path"}, which the cloud machine can't follow. ` +
          "Make that .blend's paths relative (File › External Data › Make Paths Relative), keep what it uses near the scene's folder, and start the project again.",
      );
    }
    if (!used) continue;
    if (!unit.folder) files.push({ path: base, file: unit.at, size: statSync(unit.at).size });
    else for (const inside of filesIn(unit.at)) files.push({ path: `${base}/${inside.relative}`, file: inside.file, size: inside.size });
  }
  if (files.length > MAX_FILES) throw new CloudError("invalid", `The scene uses ${files.length} files, more than the ${MAX_FILES} a project can have.`);
  return { sceneDir, files: files.sort((a, b) => a.path.localeCompare(b.path)), relink, notes };
}

/** Where in the project a relative `stored` path points, from the folder `from`. Undefined for a full path, or one that leaves the project's files. */
function lookedFor(stored: string | undefined, from: string): string | undefined {
  if (!stored?.startsWith("//")) return undefined;
  const path = posix.normalize(posix.join(from === "." ? "" : from || "", stored.slice(2).replaceAll("\\", "/")) || ".");
  return path === "." || path === ".." || path.startsWith("../") ? undefined : path;
}

/** The real path of a file that's there, or the path as it is. */
function realOrSame(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** The deepest folder both paths are in. */
function sharedFolder(a: string, b: string): string {
  const left = a.split(sep);
  const right = b.split(sep);
  let count = 0;
  while (count < left.length && count < right.length && left[count] === right[count]) count++;
  return left.slice(0, count).join(sep) || sep;
}

/** A folder a project's files can be under: not the top of the disk or a folder right in it, nor home or above it. */
function canHoldFiles(folder: string, home: string): boolean {
  const depth = folder.split(sep).filter(Boolean).length;
  return depth >= 2 && folder !== home && !home.startsWith(`${folder}${sep}`);
}

function isInside(folder: string, path: string): boolean {
  return path === folder || path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}
