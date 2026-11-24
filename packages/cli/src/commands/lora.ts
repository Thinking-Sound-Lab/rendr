import { parseArgs } from "node:util";

import { createGpu, formatGpuTask, formatGpuTaskPlan, loadConfig } from "@rendr/core";

export const LORA_HELP = `rendr lora: train a LoRA on rendr's GPU image

The image includes PyTorch and /opt/rendr/lora-train. A local dataset is uploaded to the job; an https
address is fetched by the machine. The trainer fine-tunes a short LoRA, writes the weights under weights/
on the job, and switches itself off. Starting the machine costs GPU time.

Usage
  rendr lora train --name <name> --data <path>         What it would start. Starts nothing
  rendr lora train --name <name> --data <path> --yes   Upload the dataset and start the GPU machine
  rendr lora status <id>                               How the job ended

--data is a local file or folder of images (or a .zip of them), or an https address.

Options
  --name <name>      Name for the LoRA, one line. Also the caption when an image has none
  --data <path>      Dataset folder, file, or https address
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
  if (action !== "train" && action !== "status") {
    process.stderr.write(`Unknown lora command "${action}".\n\n${LORA_HELP}`);
    return 2;
  }

  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  const { tasks } = createGpu(config);

  if (action === "status") {
    if (!id) {
      process.stderr.write(`rendr lora status needs a job id.\n\n${LORA_HELP}`);
      return 2;
    }
    const task = await tasks.follow(id, { waitMs: values.wait ? WAIT_MS : 0 });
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
  const task = await tasks.follow(job, { waitMs: values.wait === false ? 0 : WAIT_MS });
  report(values.json, task, formatGpuTask(task));
  return task.done && !task.ok ? 1 : 0;
}
