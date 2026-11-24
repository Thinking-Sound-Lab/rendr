import { parseArgs } from "node:util";

import { checkSceneFile, createGpu, formatJobProgress, formatRenderPlan, loadConfig, TEST_FRAMES } from "@rendr/core";

import { machineOption } from "../machine.ts";

export const RENDER_HELP = `rendr render: render a scene on cloud GPUs

Usage
  rendr render <file.blend>          Check the scene and show what the render would do and cost. Starts nothing
  rendr render <file.blend> --yes    Pack and upload the scene, start the machines, download the results

Machines start from rendr's GPU image (\`rendr gpu setup\`), each renders a run of frames, and each deletes
itself when done. Frames download to renders/<scene name>/ beside the .blend. If the scene saves a video,
the last machine to finish joins the frames into it, with the scene's encoding settings and sound, and
only the video downloads. If AWS has fewer machines free than planned, the ones it has share the frames.

The cost is a guessed range until a render of the scene has timed its frames; after that, the estimate is
measured. --test times it first, for a few minutes of one machine.

Options
  --frames <start>-<end>   Render these frames instead of the scene's range
  --machines <n>           Split the frames across this many machines (default: rendr picks)
  --machine <type>         Render on this GPU type instead of the configured one (g7e.2xlarge, g6e.xlarge,
                           g6.xlarge, g5.xlarge). If AWS has none free, rendr lists the others to pick
  --test                   Time the scene: render ${TEST_FRAMES} frames from across the range on one machine,
                           into renders/<scene name>/test/. Later estimates for the scene use what it measures
  --out <folder>           Download here instead
  --no-wait                Return once the machines have started; follow with \`rendr job <id>\`
  --json                   Print the result as JSON (progress messages go to stderr)
  -y, --yes                Go ahead: this costs money
  --profile <name>         AWS profile to sign in with
`;

/** As long as a render takes, by default: frames download as they arrive. */
const FOLLOW_MS = 24 * 60 * 60_000;

function progress(message: string): void {
  process.stderr.write(`${message}\n`);
}

export async function renderCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      frames: { type: "string" },
      machines: { type: "string" },
      machine: { type: "string" },
      test: { type: "boolean", default: false },
      out: { type: "string" },
      wait: { type: "boolean", default: true },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [file] = positionals;
  if (values.help || !file) {
    process.stdout.write(RENDER_HELP);
    return values.help ? 0 : 2;
  }
  const frames = values.frames ? parseFrames(values.frames) : undefined;
  const machines = values.machines === undefined ? undefined : Number(values.machines);
  if (frames === null || (machines !== undefined && !Number.isInteger(machines))) {
    process.stderr.write(`Use --frames <start>-<end> and --machines <whole number>.\n\n${RENDER_HELP}`);
    return 2;
  }

  const machine = machineOption(values.machine);
  if (machine === null) return 2;
  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  if (machine) config.machine = machine;
  const { jobs } = createGpu(config);
  progress("Checking the scene…");
  const check = await checkSceneFile(file, config);
  if (!check.readyToRender) {
    process.stdout.write(`${check.summary}\n`);
    return 1;
  }
  const plan = jobs.plan({ check, frames, machines, outDir: values.out, test: values.test });
  if (!values.yes) {
    process.stdout.write(
      values.json ? `${JSON.stringify(plan, null, 2)}\n` : `${formatRenderPlan(plan)}\n\nNothing has been started. Add --yes to render.\n`,
    );
    return 0;
  }

  if (!values.json) progress(`${formatRenderPlan(plan)}\n`);
  const id = await jobs.start(plan, progress);
  progress(`Started job ${id}.`);
  const result = await jobs.follow(id, progress, { waitMs: values.wait ? FOLLOW_MS : 0 });
  process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : `${formatJobProgress(result)}\n`);
  return result.done && !result.ok ? 1 : 0;
}

/** "10-20" → { start: 10, end: 20 }; null if it isn't a range. */
function parseFrames(text: string): { start: number; end: number } | null {
  const match = /^(\d+)-(\d+)$/.exec(text.trim());
  return match ? { start: Number(match[1]), end: Number(match[2]) } : null;
}
