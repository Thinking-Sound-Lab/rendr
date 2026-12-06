import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";

export const GUIDE_HELP = `rendr guide: how an AI agent should use rendr (the rendr skill), for agents that don't load skills

Usage
  rendr guide [--json]

--json prints {"guide": "<the guide>"}.
`;

/**
 * The skill. The built command runs from lib/, with skill/ beside it (scripts/build.ts); in the repo this file is in
 * src/commands/, and the skill is in packages/cli/skill/. Chosen by where this file is, never by which file exists,
 * so the built command never reads a SKILL.md outside its own folder.
 */
const HERE = import.meta.dirname;
export const SKILL_FILE = basename(HERE) === "lib" ? join(HERE, "..", "skill", "SKILL.md") : join(HERE, "..", "..", "skill", "SKILL.md");

export async function guideCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length) {
    process.stdout.write(GUIDE_HELP);
    return values.help ? 0 : 2;
  }
  // The front matter is for agents that load skills; the rest is the guide.
  const guide = readFileSync(SKILL_FILE, "utf8").replace(/^---\n[\s\S]*?\n---\n+/, "");
  process.stdout.write(values.json ? `${JSON.stringify({ guide }, null, 2)}\n` : guide);
  return 0;
}
