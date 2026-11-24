import { parseArgs } from "node:util";

import { createGpu, formatGpuTask, formatGpuTaskCancel, formatGpuTaskPlan, loadConfig } from "@rendr/core";

export const MODEL_HELP = `rendr model: run an open source model on rendr's GPU image

The image does not include PyTorch or a model runner (/opt/rendr/model-runner) yet, so --yes is refused
and nothing starts or costs money until it does.

Usage
  rendr model run --model <id> --prompt <text>         What it would start. Starts nothing
  rendr model run --model <id> --prompt <text> --yes   Start the GPU machine, once the image can run models
  rendr model status <id>                              How the job ended
  rendr model cancel <id>                              Stop the job: delete its machine

Options
  --model <id>       Model id the runner would load, one line
  --prompt <text>    The prompt
  --no-wait          Return once the machine has started
  --json             Print the result as JSON (progress messages go to stderr)
  -y, --yes          Go ahead: this starts a GPU machine and costs money
  --profile <name>   AWS profile to sign in with

Exit codes: 0 done or still running, 1 failed (the message says what to do), 2 wrong usage
`;

/** Agents' shell tools usually stop a command after two minutes, so a wait ends before that. */
const WAIT_MS = 90_000;
/** Counted from here, so the work before a wait comes out of it. */
const STARTED = Date.now();

/** What's left of the command's wait. */
function waitLeft(): number {
  return Math.max(0, WAIT_MS - (Date.now() - STARTED));
}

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
  if (action !== "run" && action !== "status" && action !== "cancel") {
    process.stderr.write(`Unknown model command "${action}".\n\n${MODEL_HELP}`);
    return 2;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { tasks } = createGpu(config);

  if (action === "status" || action === "cancel") {
    if (!id) {
      process.stderr.write(`rendr model ${action} needs a job id.\n\n${MODEL_HELP}`);
      return 2;
    }
    if (action === "cancel") {
      const cancel = await tasks.cancel(id);
      report(values.json, cancel, formatGpuTaskCancel(cancel));
      return 0;
    }
    const task = await tasks.follow(id, { waitMs: values.wait ? waitLeft() : 0 });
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
  const task = await tasks.follow(job, { waitMs: values.wait === false ? 0 : waitLeft() });
  report(values.json, task, formatGpuTask(task));
  return task.done && !task.ok ? 1 : 0;
}
