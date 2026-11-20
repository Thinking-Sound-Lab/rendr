import { parseArgs } from "node:util";

import { createGpu, formatJobProgress, loadConfig } from "@rendr/core";

export const JOB_HELP = `rendr job: a render job started by \`rendr render\`

Usage
  rendr job <id>            Download what's ready (frames, or the video once it's made) and show progress
  rendr job <id> --wait     Keep downloading until the job is done
  rendr job <id> --cancel   Delete the job's machines. Frames already rendered stay

Options
  --out <folder>     Download here instead of beside the .blend
  --json             Print the result as JSON (progress messages go to stderr)
  --profile <name>   AWS profile to sign in with

Exit codes: 0 done or still running, 1 finished with problems, 2 wrong usage
`;

const FOLLOW_MS = 24 * 60 * 60_000;

export async function jobCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      wait: { type: "boolean", default: false },
      cancel: { type: "boolean", default: false },
      out: { type: "string" },
      json: { type: "boolean", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [id] = positionals;
  if (values.help || !id) {
    process.stdout.write(JOB_HELP);
    return values.help ? 0 : 2;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { jobs } = createGpu(config);
  if (values.cancel) {
    const removed = await jobs.cancel(id);
    const text = removed.length ? `Deleted ${removed.join(", ")}. Frames already rendered stay in the job.` : "None of the job's machines are on.";
    process.stdout.write(values.json ? `${JSON.stringify({ removed }, null, 2)}\n` : `${text}\n`);
    return 0;
  }

  const progress = await jobs.follow(id, (message) => process.stderr.write(`${message}\n`), {
    waitMs: values.wait ? FOLLOW_MS : 0,
    outDir: values.out,
  });
  process.stdout.write(values.json ? `${JSON.stringify(progress, null, 2)}\n` : `${formatJobProgress(progress)}\n`);
  return progress.done && !progress.ok ? 1 : 0;
}
