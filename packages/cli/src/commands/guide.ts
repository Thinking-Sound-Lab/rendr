import { readFileSync } from "node:fs";
import { join } from "node:path";

export const GUIDE_HELP = `rendr guide: how an AI agent should use rendr (the rendr skill), for agents that don't load skills

Usage
  rendr guide
`;

/** The skill, beside src/ in the repo and beside lib/ in the built command (scripts/build.ts). */
const SKILL = join(import.meta.dirname, "..", "..", "skill", "SKILL.md");
const BUILT_SKILL = join(import.meta.dirname, "..", "skill", "SKILL.md");

export async function guideCommand(argv: string[]): Promise<number> {
  if (argv.length) {
    process.stdout.write(GUIDE_HELP);
    return argv.includes("-h") || argv.includes("--help") ? 0 : 2;
  }
  const text = readSkill();
  // The front matter is for agents that load skills; the rest is the guide.
  process.stdout.write(text.replace(/^---\n[\s\S]*?\n---\n+/, ""));
  return 0;
}

function readSkill(): string {
  try {
    return readFileSync(SKILL, "utf8");
  } catch {
    return readFileSync(BUILT_SKILL, "utf8");
  }
}
