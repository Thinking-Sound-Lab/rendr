import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { createGpu, formatProjectPlan, formatProjectRun, loadConfig, type ProjectAction } from "@rendr/core";

export const PROJECT_HELP = `rendr project: one .blend in the cloud, built on a CPU machine

A project is a single scene in rendr's storage. Blender runs on a small CPU machine booted from rendr's
image, never on this computer. The machine does one step and switches itself off. A preview renders as
Cycles on the CPU, at most 32 samples, and does not change the saved scene: this machine has no GPU, so
EEVEE cannot render here. Another exec or preview is refused while the latest run is still going. Final
renders use \`rendr render\` on the GPU.

Usage
  rendr project init [--name <name>]              What creating a project would start. Starts nothing
  rendr project init --yes [--no-wait]            Create the project and its empty scene
  rendr project exec <id> --script <file.py>      What running that script would start
  rendr project exec <id> --script <file.py> --yes [--no-wait]
                                                  Run it in headless Blender and save the scene
  rendr project preview <id> [--frame <n>]        What a one-frame preview would start
  rendr project preview <id> --yes [--no-wait]    Render one PNG frame (Cycles, at most 32 samples)
  rendr project status <id> [--run <id>]          Download what's ready and show where the run is
  rendr project pull <id> [--out <file.blend>]    Download the scene

Options
  --name <name>      Name for a new project (default: Untitled)
  --script <file>    Blender Python to run. bpy is available; the scene is saved afterwards
  --frame <n>        Preview this frame instead of the scene's current frame
  --run <id>         Check this run instead of the latest
  --out <file>       Where to download the preview or the scene
  --no-wait          Return once the machine has started; follow with \`rendr project status <id>\`
  --json             Print the result as JSON (progress messages go to stderr)
  -y, --yes          Go ahead: this starts a machine and costs money
  --profile <name>   AWS profile to sign in with

Exit codes: 0 done or still running, 1 failed (the message says what to do), 2 wrong usage
`;

/** Agents' shell tools usually stop a command after two minutes, so a wait ends before that. */
const WAIT_MS = 90_000;

function progress(message: string): void {
  process.stderr.write(`${message}\n`);
}

function report(json: boolean, value: unknown, text: string): void {
  process.stdout.write(`${json ? JSON.stringify(value, null, 2) : text}\n`);
}

export async function projectCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      name: { type: "string" },
      script: { type: "string" },
      frame: { type: "string" },
      run: { type: "string" },
      out: { type: "string" },
      wait: { type: "boolean" },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action, id] = positionals;
  if (values.help || !action) {
    process.stdout.write(PROJECT_HELP);
    return action || values.help ? 0 : 2;
  }
  if (!["init", "exec", "preview", "status", "pull"].includes(action) || positionals.length > 2) {
    process.stderr.write(`Unknown project command "${action}".\n\n${PROJECT_HELP}`);
    return 2;
  }
  if (action !== "init" && !id) {
    process.stderr.write(`rendr project ${action} needs a project id.\n\n${PROJECT_HELP}`);
    return 2;
  }
  const frame = values.frame === undefined ? undefined : Number(values.frame);
  if (frame !== undefined && !Number.isInteger(frame)) {
    process.stderr.write(`Use --frame <whole number>.\n\n${PROJECT_HELP}`);
    return 2;
  }
  if ((action === "exec" || action === "preview" || action === "init") && !values.yes) {
    if (action === "exec" && !values.script) {
      process.stderr.write(`rendr project exec needs --script <file.py>.\n\n${PROJECT_HELP}`);
      return 2;
    }
    const plan = createGpu(loadConfig()).projects.plan(action as ProjectAction);
    report(values.json, plan, formatProjectPlan(plan));
    return 0;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { projects } = createGpu(config);
  const waitMs = action === "status" ? (values.wait ? WAIT_MS : 0) : values.wait === false ? 0 : WAIT_MS;

  if (action === "pull") {
    const file = values.out ?? join(homedir(), ".rendr", "projects", id!, "scene.blend");
    await projects.pull(id!, file);
    report(values.json, { projectId: id, file }, `Downloaded the scene to ${file}`);
    return 0;
  }
  if (action === "status") {
    const run = await projects.follow(id!, { runId: values.run, waitMs, outFile: values.out });
    report(values.json, run, formatProjectRun(run));
    return run.done && !run.ok ? 1 : 0;
  }

  let started: { projectId: string; runId: string };
  if (action === "init") {
    started = await projects.init(values.name, progress);
  } else if (action === "exec") {
    if (!values.script) {
      process.stderr.write(`rendr project exec needs --script <file.py>.\n\n${PROJECT_HELP}`);
      return 2;
    }
    let script: string;
    try {
      script = readFileSync(values.script, "utf8");
    } catch {
      process.stderr.write(`Can't read ${values.script}.\n`);
      return 1;
    }
    started = await projects.exec(id!, script, progress);
  } else {
    started = await projects.preview(id!, frame, progress);
  }
  const run = await projects.follow(started.projectId, { runId: started.runId, waitMs, outFile: values.out });
  report(values.json, run, formatProjectRun(run));
  return run.done && !run.ok ? 1 : 0;
}
