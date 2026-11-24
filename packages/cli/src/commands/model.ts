import { parseArgs } from "node:util";

import { createGpu, formatGpuTask, formatGpuTaskPlan, loadConfig } from "@rendr/core";

export const MODEL_HELP = `rendr model: run an open source model on rendr's GPU image

The image includes PyTorch and /opt/rendr/model-runner. The machine loads a text-to-image model, writes
output.png on the job, and switches itself off. A model that is gated, is not text-to-image, or does not
fit the GPU fails, and the job says why. Starting the machine costs GPU time.

Usage
  rendr model run --model <id> --prompt <text>         What it would start. Starts nothing
  rendr model run --model <id> --prompt <text> --yes   Start the GPU machine
  rendr model status <id>                              How the job ended

Options
  --model <id>       Hugging Face model id, one line
  --prompt <text>    The prompt
  --no-wait          Return once the machine has started
  --json             Print the result as JSON (progress messages go to stderr)
  -y, --yes          Go ahead: this starts a GPU machine and costs money
  --profile <name>   AWS profile to sign in with

Exit codes: 0 done or still running, 1 failed (the message says what to do), 2 wrong usage
`;

const WAIT_MS = 90_000;

function progress(message: string): void {
  process.stderr.write(`${message}\n`);
}

function report(json: boolean, value: unknown, text: string): void {
  process.stdout.write(`${json ? JSON.stringify(value, null, 2) : text}\n`);
}

export async function modelCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      model: { type: "string" },
      prompt: { type: "string" },
      wait: { type: "boolean" },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action, id] = positionals;
  if (values.help || !action) {
    process.stdout.write(MODEL_HELP);
    return action || values.help ? 0 : 2;
  }
  if (action !== "run" && action !== "status") {
    process.stderr.write(`Unknown model command "${action}".\n\n${MODEL_HELP}`);
    return 2;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { tasks } = createGpu(config);

  if (action === "status") {
    if (!id) {
      process.stderr.write(`rendr model status needs a job id.\n\n${MODEL_HELP}`);
      return 2;
    }
    const task = await tasks.follow(id, { waitMs: values.wait ? WAIT_MS : 0 });
    report(values.json, task, formatGpuTask(task));
    return task.done && !task.ok ? 1 : 0;
  }
  if (!values.model || values.prompt === undefined) {
    process.stderr.write(`rendr model run needs --model and --prompt.\n\n${MODEL_HELP}`);
    return 2;
  }
  if (!values.yes) {
    const plan = tasks.planModel({ model: values.model, prompt: values.prompt });
    report(values.json, plan, formatGpuTaskPlan(plan));
    return 0;
  }
  const job = await tasks.startModel({ model: values.model, prompt: values.prompt }, progress);
  const task = await tasks.follow(job, { waitMs: values.wait === false ? 0 : WAIT_MS });
  report(values.json, task, formatGpuTask(task));
  return task.done && !task.ok ? 1 : 0;
}
