import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { coreDir } from "../paths.ts";
import { SPECIALISTS, type Specialist } from "../production/productions.ts";

// Limit CLI and MCP file reads to the resources bundled with the animation skill.
export const ANIMATION_RESOURCES = [
  "references/storytelling.md",
  "references/shorts-script-library.md",
  "references/cinematography.md",
  "references/character-creation.md",
  "references/asset-sourcing.md",
  "references/animation-principles.md",
  "references/sound-design.md",
  "references/edit-and-delivery.md",
  "references/local-blender.md",
  "scripts/prepare-human.py",
  "scripts/build-human.py",
  "scripts/camera-take.py",
  "scripts/cue-sheet.py",
  "scripts/review-edit.py",
  "scripts/validate-scene.py",
  "scripts/render-preview.py",
  "scripts/verify-export.py",
  "scripts/local-blender.py",
  "scripts/align-voice.py",
] as const;

type AnimationResource = (typeof ANIMATION_RESOURCES)[number];

/** The CLI and MCP bundles both live in lib/ beside the installed skills.
 * In the checkout use the source skills, never a file in the caller's working directory. */
export function readGuide(mode?: "gpu" | "animation", department?: Specialist, resource?: AnimationResource): string {
  const here = import.meta.dirname;
  // The container copies the contents of dist to /app, so its directory name varies.
  const root = import.meta.url.endsWith("/server.mjs") ? coreDir()
    : basename(here) === "lib" ? join(here, "..") : join(here, "..", "..", "..", "cli");
  const folder = mode ? join("skills", `rendr-${mode}`) : "skill";
  if (resource !== undefined) {
    if (mode !== "animation" || department !== undefined || !ANIMATION_RESOURCES.includes(resource)) {
      throw new Error("Choose a single animation reference or script without a department.");
    }
    return readFileSync(join(root, folder, resource), "utf8");
  }
  if (department !== undefined) {
    if (mode !== "animation" || !SPECIALISTS.includes(department)) throw new Error("Choose an animation department.");
    return readFileSync(join(root, folder, "agents", `${department}.md`), "utf8");
  }
  return readFileSync(join(root, folder, "SKILL.md"), "utf8").replace(/^---\n[\s\S]*?\n---\n+/, "");
}
