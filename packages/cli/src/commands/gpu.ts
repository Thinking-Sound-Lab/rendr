import { parseArgs } from "node:util";

import {
  CloudError,
  createAdminGpu,
  createGpu,
  formatGpuStatus,
  formatSetupPlan,
  formatSetupResult,
  loadConfig,
  type AdminGpu,
  type SetupPlan,
} from "@rendr/core";

import { rendrAccount } from "../account.ts";
import { machineOption } from "../machine.ts";

export const GPU_HELP = `rendr gpu: a cloud GPU machine of your own

A GPU machine in rendr's cloud, with Blender installed, charged to your rendr balance by the second
while it's on (rendr starts one when the balance is $10 or more). Switching it off deletes it.

Usage
  rendr gpu status              Whether it's on, and what this run has cost
  rendr gpu start [--no-wait]   Start a GPU machine and wait until it's running
                 [--machine <type>]   of this type instead of the configured one. If none are free,
                                      rendr lists the others to pick
  rendr gpu stop [--no-wait]    Switch it off (deletes the machine)

For rendr's admin, on rendr's own AWS account (--profile, or awsProfile in ~/.rendr/config.json):
  rendr gpu setup [--yes]       Make rendr's GPU image, which customers' machines start from. About 25
                                minutes; run it again at any time to follow it
  rendr gpu setup --update [--yes]   Make a new image beside the ready one; machines switch to it once ready
  rendr gpu remove [--yes]      Delete the image (refused while customers' machines are on)

Options
  --json             Print the result as JSON (progress messages go to stderr)
  --no-wait          Return as soon as the change is under way
  -y, --yes          Go ahead with setup or remove
  --profile <name>   Admin only: the AWS profile to sign in to rendr's account with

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
      update: { type: "boolean", default: false },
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
  const waitMs = values.wait ? WAIT_MS : 0;

  switch (action) {
    case "status": {
      const status = await createGpu(config, { account: rendrAccount() }).service.status();
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "start": {
      progress("Switching the GPU machine on…");
      const status = await createGpu(config, { account: rendrAccount() }).service.start({ waitMs });
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "stop": {
      progress("Switching the GPU machine off…");
      const status = await createGpu(config, { account: rendrAccount() }).service.stop({ waitMs });
      report(values, status, formatGpuStatus(status));
      return 0;
    }
    case "setup":
      return setupImage(createAdminGpu(config), config.region, { ...values, waitMs });
    case "remove":
      return removeImage(createAdminGpu(config), values);
    default:
      process.stderr.write(`Unknown gpu command "${action}".\n\n${GPU_HELP}`);
      return 2;
  }
}

/**
 * Admin: with no image, show the plan, and start setup with --yes (with --update, beside the ready image). During
 * setup: follow it. Always safe to run again.
 */
async function setupImage(admin: AdminGpu, region: string, options: Output & { yes: boolean; update: boolean; waitMs: number }): Promise<number> {
  let plan: SetupPlan | undefined;
  try {
    plan = await admin.setup.plan({ update: options.update });
  } catch (error) {
    if (error instanceof CloudError && error.code === "already-set-up") {
      report(options, { setUp: true }, error.message);
      return 0;
    }
    if (!(error instanceof CloudError && error.code === "busy")) throw error;
  }
  if (plan) {
    const again = `rendr gpu setup${options.update ? " --update" : ""} --yes`;
    if (!options.yes) {
      report(options, plan, `${formatSetupPlan(plan, region)}\n\nNothing has been created. Run \`${again}\` to create it.`);
      return 0;
    }
    if (!options.json) progress(`${formatSetupPlan(plan, region)}\n`);
    await admin.setup.create(plan, progress);
  }
  const result = await admin.setup.follow(progress, options.waitMs ? {} : { waitMs: 0 });
  report(options, result, formatSetupResult(result));
  return result.done && !result.ok ? 1 : 0;
}

/** Admin: deletes the image, never while a customer's machine is on. */
async function removeImage(admin: AdminGpu, options: Output & { yes: boolean }): Promise<number> {
  const live = await admin.customerMachines();
  if (live > 0) {
    report(options, { removed: [], customerMachines: live }, `${live} customer machine${live === 1 ? " is" : "s are"} on, so the image stays. They switch themselves off; try again later.`);
    return 1;
  }
  if (!options.yes) {
    const text = "This deletes rendr's GPU image, and any setup under way, so no customer machine can start until a new one is made. Run `rendr gpu remove --yes` to delete them.";
    report(options, { removed: [] }, text);
    return 0;
  }
  const removed = await admin.setup.remove();
  report(options, { removed }, removed.length ? `Deleted ${removed.join(", ")}. The security group stays; it costs nothing.` : "There's nothing to remove.");
  return 0;
}
