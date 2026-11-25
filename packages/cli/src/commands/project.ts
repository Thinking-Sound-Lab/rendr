import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  createGpu,
  formatProjectCancel,
  formatProjectFiles,
  formatProjectPlan,
  formatProjectRemoved,
  formatProjectRun,
  formatProjectStart,
  formatProjectStop,
  formatProjectUpload,
  loadConfig,
  type FrameSpan,
  type ProjectAction,
} from "@rendr/core";

import { machineOption } from "../machine.ts";
import { commandWaitLeft } from "../wait.ts";

export const PROJECT_HELP = `rendr project: one .blend in the cloud, built and rendered on one GPU machine

A project is a single scene in rendr's storage. Blender runs on the project's GPU machine, booted from
rendr's image, never on this computer. The first step starts the machine (a few minutes); it stays on for
the next steps and switches itself off after its idle minutes with nothing to do. It's billed the whole time
it's on: \`rendr project stop <id>\` switches it off now. Each step is a fresh Blender on the saved scene,
with the files uploaded to the project around it, at their paths relative to the scene's folder. Files a
script loads from anywhere else are packed into the scene. Previews and renders use the GPU and the scene's
own engine. Another step is refused while the latest run is still going.

Usage
  rendr project init [--name <name>]              What creating a project would start. Starts nothing
  rendr project init --yes [--no-wait]            Create the project and its empty scene
  rendr project init <id> --yes [--no-wait]       Make the scene of a project whose init didn't save one
  rendr project init [<id>] --from <file.blend> --yes
                                                  Start from a .blend on this computer: upload it and every
                                                  file it uses (this computer's Blender reads it, headless,
                                                  scripts off). Starts no machine
  rendr project upload <id> <file|folder> [--to <folder>]
                                                  Upload more files for scripts to link or append, at their
                                                  paths relative to the folder. Starts no machine
  rendr project files <id> [--remove <path>]...   List the project's uploaded files, or take some out
  rendr project exec <id> --script <file.py>      What running that script would start
  rendr project exec <id> --script <file.py> --yes [--no-wait]
                                                  Run it in headless Blender and save the scene
  rendr project preview <id> [--frame <n>]        What a one-frame preview would start
  rendr project preview <id> --yes [--no-wait]    Render one PNG frame on the GPU (Cycles at most 128 samples)
  rendr project render <id> [--frames <a>-<b>]    What rendering the scene's frames would start
  rendr project render <id> --yes [--no-wait]     Render them on the GPU; frames (or the video) download
  rendr project status <id> [--run <id>]          Download what's ready and show where the run is
  rendr project cancel <id> [--run <id>]          Stop the latest run (or that one). The machine stays on
  rendr project stop <id>                         Switch the project's GPU machine off now
  rendr project pull <id> [--out <file.blend>]    Download the scene

Options
  --name <name>      Name for a new project (default: Untitled)
  --from <file>      The .blend to start the project from, uploaded as it is
  --to <folder>      Where the uploaded files go, relative to the scene's folder, like chars or ../assets
                     (default: beside the scene)
  --remove <path>    A file or folder to take out of the project, as \`rendr project files\` lists it
  --script <file>    Blender Python to run. bpy is available; the scene is saved afterwards
  --frame <n>        Preview this frame instead of the scene's current frame
  --frames <a>-<b>   Render these frames instead of the scene's range
  --machine <type>   Run on this GPU type (g7e.2xlarge, g6e.xlarge, g6.xlarge, g5.xlarge). The project keeps it
                     for its next steps. If AWS has no free machines of a type, rendr lists the others to pick
  --run <id>         Check or cancel this run instead of the latest
  --out <path>       The preview's file, the render's folder, or the scene's file
                     (default: ~/.rendr/projects/<id>/...)
  --no-wait          Return once the step has started; follow with \`rendr project status <id>\`
  --json             Print the result as JSON (progress messages go to stderr)
  -y, --yes          Go ahead: this starts or uses the GPU machine, which costs money
  --profile <name>   AWS profile to sign in with

Exit codes: 0 done or still running, 1 failed (the message says what to do), 2 wrong usage
`;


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
      from: { type: "string" },
      to: { type: "string" },
      remove: { type: "string", multiple: true },
      script: { type: "string" },
      frame: { type: "string" },
      frames: { type: "string" },
      machine: { type: "string" },
      run: { type: "string" },
      out: { type: "string" },
      wait: { type: "boolean" },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action, id, source] = positionals;
  if (values.help || !action) {
    process.stdout.write(PROJECT_HELP);
    return action || values.help ? 0 : 2;
  }
  if (!["init", "exec", "preview", "render", "status", "cancel", "stop", "pull", "upload", "files"].includes(action) || positionals.length > (action === "upload" ? 3 : 2)) {
    process.stderr.write(`Unknown project command "${action}".\n\n${PROJECT_HELP}`);
    return 2;
  }
  const misplaced =
    values.from !== undefined && action !== "init"
      ? "--from goes with rendr project init"
      : values.to !== undefined && action !== "upload"
        ? "--to goes with rendr project upload"
        : values.remove !== undefined && action !== "files"
          ? "--remove goes with rendr project files"
          : undefined;
  if (misplaced) {
    process.stderr.write(`${misplaced}.\n\n${PROJECT_HELP}`);
    return 2;
  }
  if (action === "upload" && !source) {
    process.stderr.write(`rendr project upload needs a project id and the file or folder to upload.\n\n${PROJECT_HELP}`);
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
  const frames = values.frames === undefined ? undefined : parseFrames(values.frames);
  if (frames === null) {
    process.stderr.write(`Use --frames <start>-<end>.\n\n${PROJECT_HELP}`);
    return 2;
  }
  const machine = machineOption(values.machine);
  if (machine === null) return 2;
  if ((action === "exec" || action === "preview" || action === "render" || action === "init") && !values.yes) {
    if (action === "exec" && !values.script) {
      process.stderr.write(`rendr project exec needs --script <file.py>.\n\n${PROJECT_HELP}`);
      return 2;
    }
    const plan = createGpu(loadConfig()).projects.plan(action as ProjectAction, machine, action === "init" ? values.from : undefined);
    report(values.json, plan, formatProjectPlan(plan));
    return 0;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { projects } = createGpu(config);
  const wait = action === "status" ? values.wait === true : values.wait !== false;

  if (action === "upload") {
    const upload = await projects.upload(id!, source!, { into: values.to, waitMs: commandWaitLeft(), onProgress: progress });
    report(values.json, upload, formatProjectUpload(upload));
    return 0;
  }
  if (action === "files") {
    if (values.remove?.length) {
      const removed = await projects.removeFiles(id!, values.remove);
      report(values.json, removed, formatProjectRemoved(removed));
    } else {
      const files = await projects.files(id!);
      report(values.json, files, formatProjectFiles(files));
    }
    return 0;
  }
  if (action === "pull") {
    const file = values.out ?? join(homedir(), ".rendr", "projects", id!, "scene.blend");
    await projects.pull(id!, file);
    report(values.json, { projectId: id, file }, `Downloaded the scene to ${file}`);
    return 0;
  }
  if (action === "status") {
    const run = await projects.follow(id!, { runId: values.run, waitMs: wait ? commandWaitLeft() : 0, out: values.out });
    report(values.json, run, formatProjectRun(run));
    return run.done && !run.ok ? 1 : 0;
  }
  if (action === "cancel") {
    const cancel = await projects.cancel(id!, values.run);
    report(values.json, cancel, formatProjectCancel(cancel));
    return 0;
  }
  if (action === "stop") {
    const stop = await projects.stop(id!);
    report(values.json, stop, formatProjectStop(stop));
    return 0;
  }

  let started: { projectId: string; runId: string };
  if (action === "init" && values.from !== undefined) {
    const start = await projects.initFrom(values.from, { name: values.name, projectId: id, machine, waitMs: commandWaitLeft(), onProgress: progress });
    if (!start.done) {
      report(values.json, start, formatProjectStart(start));
      return 0;
    }
    started = { projectId: start.projectId, runId: start.runId };
  } else if (action === "init") {
    started = await projects.init(values.name, progress, id, machine);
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
    started = await projects.exec(id!, script, progress, machine);
  } else if (action === "preview") {
    started = await projects.preview(id!, frame, progress, machine);
  } else {
    started = await projects.render(id!, frames, progress, machine);
  }
  const run = await projects.follow(started.projectId, { runId: started.runId, waitMs: wait ? commandWaitLeft() : 0, out: values.out });
  report(values.json, run, formatProjectRun(run));
  return run.done && !run.ok ? 1 : 0;
}

/** "10-20" → { start: 10, end: 20 }; null if it isn't a range. */
function parseFrames(text: string): FrameSpan | null {
  const match = /^(\d+)-(\d+)$/.exec(text.trim());
  return match ? { start: Number(match[1]), end: Number(match[2]) } : null;
}
