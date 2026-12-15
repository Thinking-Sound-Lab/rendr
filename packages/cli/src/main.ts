#!/usr/bin/env node
import { audioCommand } from "./commands/audio.ts";
import { checkCommand } from "./commands/check.ts";
import { gpuCommand } from "./commands/gpu.ts";
import { guideCommand } from "./commands/guide.ts";
import { jobCommand } from "./commands/job.ts";
import { loginCommand } from "./commands/login.ts";
import { logoutCommand } from "./commands/logout.ts";
import { loraCommand } from "./commands/lora.ts";
import { modelCommand } from "./commands/model.ts";
import { productionCommand } from "./commands/production.ts";
import { projectCommand } from "./commands/project.ts";
import { renderCommand } from "./commands/render.ts";
import { updateCommand } from "./commands/update.ts";
import { whoamiCommand } from "./commands/whoami.ts";
import { updateNotice, VERSION } from "./version.ts";

const HELP = `rendr: build a Blender scene on a cloud computer, then render it on cloud GPUs

Usage
  rendr login                         Sign this computer in to rendr (opens the browser to approve it)
  rendr whoami                        Who's signed in, and the account's balance. rendr logout signs out
  rendr guide [gpu|animation]         How an AI agent should use rendr
  rendr mcp [--no-gpu-start]          Serve rendr tools over stdio
  rendr audio voices                  List available narrator styles
  rendr audio <kind> <id>             Generate narration, effects or music with Rendr (rendr audio --help)
  rendr production <command>          Direct a sequential animation (rendr production --help)
  rendr update                        Install the newest rendr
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
  audio: audioCommand,
  check: checkCommand,
  gpu: gpuCommand,
  guide: guideCommand,
  job: jobCommand,
  login: loginCommand,
  logout: logoutCommand,
  lora: loraCommand,
  model: modelCommand,
  production: productionCommand,
  project: projectCommand,
  render: renderCommand,
  update: updateCommand,
  whoami: whoamiCommand,
};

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

/** After the command's own output: a newer rendr is out, as rendr's server said while the command ran. */
function noticeUpdate(): void {
  const notice = updateNotice();
  if (notice) process.stderr.write(`${notice}\n`);
}

// Keep the MCP process alive until the client closes stdin. Only the CLI exits after its command.
if (process.argv[2] === "mcp") {
  const entry = import.meta.url.endsWith(".mjs") ? "./rendr-mcp.mjs" : "../../mcp/src/main.ts";
  await import(new URL(entry, import.meta.url).href);
} else main(process.argv.slice(2)).then(
  (code) => {
    noticeUpdate();
    process.exit(code);
  },
  (error: Error & { code?: string }) => {
    process.stderr.write(`rendr: ${error.message}\n`);
    noticeUpdate();
    // An option the command doesn't take is wrong usage, not a failure.
    process.exit(error.code?.startsWith("ERR_PARSE_ARGS") ? 2 : 1);
  },
);
