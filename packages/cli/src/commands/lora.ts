import { parseArgs } from "node:util";

import { createGpu, formatGpuTask, formatGpuTaskCancel, formatGpuTaskPlan, loadConfig } from "@rendr/core";

export const LORA_HELP = `rendr lora: train a LoRA on rendr's GPU image

The image does not include PyTorch or a LoRA trainer (/opt/rendr/lora-train) yet, so --yes is refused and
nothing starts or costs money until it does. The dataset is not uploaded.

Usage
  rendr lora train --name <name> --data <path>         What it would start. Starts nothing
  rendr lora train --name <name> --data <path> --yes   Start the GPU machine, once the image can train
  rendr lora status <id>                               How the job ended
  rendr lora cancel <id>                               Stop the job: delete its machine

--data is a local file or folder, or an https address. It is recorded on the job and left where it is.

Options
  --name <name>      Name for the LoRA, one line
  --data <path>      Dataset folder, file, or https address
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

export async function loraCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      name: { type: "string" },
      data: { type: "string" },
      wait: { type: "boolean" },
      json: { type: "boolean", default: false },
      yes: { type: "boolean", short: "y", default: false },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action, id] = positionals;
  if (values.help || !action) {
    process.stdout.write(LORA_HELP);
    return action || values.help ? 0 : 2;
  }
  if (action !== "train" && action !== "status" && action !== "cancel") {
    process.stderr.write(`Unknown lora command "${action}".\n\n${LORA_HELP}`);
    return 2;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { tasks } = createGpu(config);

  if (action === "status" || action === "cancel") {
    if (!id) {
      process.stderr.write(`rendr lora ${action} needs a job id.\n\n${LORA_HELP}`);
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
  if (!values.name || !values.data) {
    process.stderr.write(`rendr lora train needs --name and --data.\n\n${LORA_HELP}`);
    return 2;
  }
  if (!values.yes) {
    const plan = tasks.planLora({ name: values.name, data: values.data });
    report(values.json, plan, formatGpuTaskPlan(plan));
    return 0;
  }
  const job = await tasks.startLora({ name: values.name, data: values.data }, progress);
  const task = await tasks.follow(job, { waitMs: values.wait === false ? 0 : waitLeft() });
  report(values.json, task, formatGpuTask(task));
  return task.done && !task.ok ? 1 : 0;
}
