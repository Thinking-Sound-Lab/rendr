import { parseArgs } from "node:util";

import { createGpu, formatGpuStatus, formatSetupPlan, formatSetupResult, loadConfig, type Gpu, type GpuStatus } from "@rendr/core";

import { machineOption } from "../machine.ts";

export const GPU_HELP = `rendr gpu: the cloud GPU

rendr keeps one saved image with Blender installed. Starting the GPU makes a fresh machine from it,
and switching it off deletes the machine, so only the image is kept (and paid for) between renders.

Usage
  rendr gpu status              Whether it's on, what this run has cost, how far setup has got
  rendr gpu start [--no-wait]   Start a GPU machine (billed by the hour) and wait until it's running
                 [--machine <type>]   of this type instead of the configured one. If AWS has none free,
                                      rendr lists the others to pick
  rendr gpu stop [--no-wait]    Switch it off (deletes the machine; the image stays)
  rendr gpu setup               Show what setup would create and what it costs. Creates nothing
  rendr gpu setup --yes         Make the image. Takes about 25 minutes; --no-wait returns at once
  rendr gpu remove [--yes]      Delete the image, and any GPU machine

Setup carries on without rendr watching. Run \`rendr gpu setup\` again at any time to follow it.

Options
  --json             Print the result as JSON (progress messages go to stderr)
  --no-wait          Return as soon as the change is under way
  -y, --yes          Go ahead with setup or remove
  --profile <name>   AWS profile to sign in with (default: awsProfile in ~/.rendr/config.json)

Exit codes: 0 done, 1 failed (the message says what to do), 2 wrong usage
`;

/**
 * Agents' shell tools usually stop a command after two minutes, so waits end before that. A machine
 * still changing state then shows as starting or stopping.
 */
const WAIT_MS = 90_000;

interface Output {
  json: boolean;
}

/** The result: JSON or text on stdout. */
function report(output: Output, value: unknown, text: string): void {
  process.stdout.write(`${output.json ? JSON.stringify(value, null, 2) : text}\n`);
}

/** Progress goes to stderr, so stdout stays parseable with --json. */
function progress(message: string): void {
  process.stderr.write(`${message}\n`);
}

export async function gpuCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      json: { type: "boolean", default: false },
      wait: { type: "boolean", default: true },
      yes: { type: "boolean", short: "y", default: false },
      machine: { type: "string" },
      profile: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action] = positionals;
  if (values.help || !action) {
    process.stdout.write(GPU_HELP);
    return action || values.help ? 0 : 2;
  }

  const machine = machineOption(values.machine);
  if (machine === null) return 2;
  const config = loadConfig();
  if (values.profile) config.awsProfile = values.profile;
  if (machine) config.machine = machine;
  const gpu = createGpu(config);
  const waitMs = values.wait ? WAIT_MS : 0;

  switch (action) {
    case "status": {
      const status = await currentStatus(gpu);
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "start": {
      progress("Switching the GPU machine on…");
      const status = await gpu.service.start({ waitMs });
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "stop": {
      progress("Switching the GPU machine off…");
      const status = await gpu.service.stop({ waitMs });
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "setup":
      return setupMachine(gpu, config.region, { ...values, waitMs });
    case "remove":
      return removeMachine(gpu, values);
    default:
      process.stderr.write(`Unknown gpu command "${action}".\n\n${GPU_HELP}`);
      return 2;
  }
}

/** The GPU's status. While setup is under way, this also moves it on to its next step. */
async function currentStatus(gpu: Gpu): Promise<GpuStatus> {
  const status = await gpu.service.status();
  if (status.state !== "setting-up") return status;
  const result = await gpu.setup.follow(() => {}, { waitMs: 0 });
  return result.done ? gpu.service.status() : status;
}

/** Without an image: show the plan, and start setup with --yes. During setup: follow it. Always safe to run again. */
async function setupMachine(gpu: Gpu, region: string, options: Output & { yes: boolean; waitMs: number }): Promise<number> {
  const status = await gpu.service.status();
  if (status.state === "not-set-up") {
    const plan = await gpu.setup.plan();
    if (!options.yes) {
      report(options, plan, `${formatSetupPlan(plan, region)}\n\nNothing has been created. Run \`rendr gpu setup --yes\` to create it.`);
      return 0;
    }
    if (!options.json) progress(`${formatSetupPlan(plan, region)}\n`);
    await gpu.setup.create(plan, progress);
  } else if (status.state !== "setting-up") {
    report(options, status, `The GPU image is already set up.\n${formatGpuStatus(status)}`);
    return 0;
  }

  const result = await gpu.setup.follow(progress, options.waitMs ? {} : { waitMs: 0 });
  report(options, result, formatSetupResult(result));
  return result.done && !result.ok ? 1 : 0;
}

async function removeMachine(gpu: Gpu, options: Output & { yes: boolean }): Promise<number> {
  const status = await gpu.service.status();
  if (status.state === "not-set-up") {
    report(options, { removed: [] }, "There's nothing to remove.");
    return 0;
  }
  if (!options.yes) {
    const text = "This deletes rendr's GPU image, and any GPU machine or setup under way. Run `rendr gpu remove --yes` to delete them.";
    report(options, { removed: [] }, text);
    return 0;
  }
  const removed = await gpu.setup.remove();
  report(options, { removed }, `Deleted ${removed.join(", ")}. The security group stays; it costs nothing.`);
  return 0;
}
