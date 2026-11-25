#!/usr/bin/env node
import { checkCommand } from "./commands/check.ts";
import { gpuCommand } from "./commands/gpu.ts";
import { jobCommand } from "./commands/job.ts";
import { loraCommand } from "./commands/lora.ts";
import { modelCommand } from "./commands/model.ts";
import { projectCommand } from "./commands/project.ts";
import { renderCommand } from "./commands/render.ts";

const HELP = `rendr: build a Blender scene on a cloud computer, then render it on cloud GPUs

Usage
  rendr project <command>             Create a cloud project, upload its files, run Blender Python, preview, render (rendr project --help)
  rendr check <file.blend> [--json]   Inspect a scene and list what would break a cloud render
  rendr render <file.blend>           Render on cloud GPUs and download the frames (rendr render --help)
  rendr job <id>                      Check on a render, download its frames, or cancel it
  rendr gpu <command>                 Set up rendr's GPU image; start and stop a GPU machine (rendr gpu --help)
  rendr model <command>               Run an open source model on the GPU image (rendr model --help)
  rendr lora <command>                Train a LoRA on the GPU image (rendr lora --help)

Options
  -h, --help      Show this help
  -v, --version   Show rendr's version

Commands never prompt. Anything that creates or deletes something in AWS needs --yes.
Exit codes: 0 done, 1 failed or not ready (the message says what to do), 2 wrong usage
`;

type Command = (argv: string[]) => Promise<number>;

const COMMANDS: Record<string, Command> = {
  check: checkCommand,
  gpu: gpuCommand,
  job: jobCommand,
  lora: loraCommand,
  model: modelCommand,
  project: projectCommand,
  render: renderCommand,
};

/** Set by the build (scripts/build.ts); "dev" when run from the repo. */
const VERSION = process.env.RENDR_VERSION ?? "dev";

async function main([name, ...rest]: string[]): Promise<number> {
  if (name === "-v" || name === "--version") {
    process.stdout.write(`rendr ${VERSION}\n`);
    return 0;
  }
  if (!name || name === "-h" || name === "--help") {
    process.stdout.write(HELP);
    return name ? 0 : 2;
  }
  const command = COMMANDS[name];
  if (!command) {
    process.stderr.write(`Unknown command "${name}".\n\n${HELP}`);
    return 2;
  }
  return command(rest);
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: Error) => {
    process.stderr.write(`rendr: ${error.message}\n`);
    process.exit(1);
  },
);
