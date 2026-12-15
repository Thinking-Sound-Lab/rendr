import { ANIMATION_RESOURCES, readGuide, SPECIALISTS } from "@rendr/core";
import { parseArgs } from "node:util";

export const GUIDE_HELP = `rendr guide: how an AI agent should use rendr (the rendr skill), for agents that don't load skills

Usage
  rendr guide [gpu|animation] [--json]
  rendr guide animation <art|animation|post-production> [--json]
  rendr guide animation <resource> [--json]

Available resources
  ${ANIMATION_RESOURCES.join("\n  ")}

--json prints {"guide": "<the guide>"}.
`;

export async function guideCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [mode, name] = positionals;
  const department = SPECIALISTS.find((item) => item === name);
  const resource = ANIMATION_RESOURCES.find((item) => item === name);
  if (values.help || positionals.length > 2 || (name !== undefined && ((!department && !resource) || mode !== "animation")) ||
      (mode !== undefined && mode !== "gpu" && mode !== "animation")) {
    process.stdout.write(GUIDE_HELP);
    return values.help ? 0 : 2;
  }
  const guide = readGuide(mode, department, resource);
  process.stdout.write(values.json ? `${JSON.stringify({ guide }, null, 2)}\n` : guide);
  return 0;
}
