import { GPU_CREDITS } from "../account/subscriptions.ts";
import type { MachineType } from "./catalog.ts";
import type { GpuStatus } from "./gpu-service.ts";
import type { SetupPlan, SetupResult } from "./setup.ts";

/* Plain-text summaries shared by the CLI and the MCP tools. */

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function duration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function machineLabel(status: { machineType?: string; gpu?: string }): string {
  return status.gpu ? `${status.machineType} (${status.gpu})` : (status.machineType ?? "unknown machine");
}

export function formatGpuStatus(status: GpuStatus, now = Date.now()): string {
  const label = machineLabel(status);
  const credits = GPU_CREDITS[status.machineType as MachineType];
  const rate = status.usdPerHour === undefined ? "" : `${usd(status.usdPerHour)}/h prepaid${credits ? ` or ${credits} credits/h on a plan` : ""}`;
  switch (status.state) {
    case "not-set-up":
      return "rendr's GPUs are being set up. Try again in a few minutes.";
    case "setting-up":
      return "rendr's GPUs are being updated. Try again in a few minutes.";
    case "off":
      return `The GPU is off, so nothing is billed by the hour. \`rendr gpu start\` starts a ${label} from rendr's image${rate && `, ${rate} while on`}.`;
    case "starting":
      return `The GPU machine is starting: ${label}. It's usually running within a few minutes.`;
    case "running": {
      const ranFor = status.startedAt ? ` for ${duration(now - status.startedAt.getTime())}` : "";
      const spent = status.costSoFarUsd === undefined ? "" : `, prepaid equivalent ${usd(status.costSoFarUsd)} so far at ${rate}`;
      return [
        `The GPU machine is on${ranFor}: ${label}${spent}.`,
        `It switches itself off after ${status.idleStopMinutes} minutes without a render.`,
      ].join("\n");
    }
    case "stopping":
      return `The GPU machine is switching off: ${label}. It's deleted once it's off; the image stays.`;
  }
}

export function formatSetupPlan(plan: SetupPlan, region: string): string {
  const machine = machineLabel(plan);
  const rate = plan.usdPerHour === undefined ? "" : `, ${usd(plan.usdPerHour)}/h while on`;
  const firewall = plan.firewallId ? `existing ${plan.firewallId}` : "new";
  const setupCost = plan.setupUsd === undefined ? "" : ` and costs about ${usd(plan.setupUsd)}`;
  return [
    `rendr will make its GPU image in your default VPC (${region}):`,
    `  Machine   ${machine}${rate}, in ${plan.placement.zone} while it's set up`,
    `  Base      ${plan.baseImage.name}`,
    `  Image     a copy of the set-up ${plan.diskGb} GB disk, kept between renders: at most ${usd(plan.imageUsdPerMonth)}/month`,
    `            (AWS bills only the space it uses)`,
    `  Firewall  ${firewall} security group, no inbound access`,
    `  Backstop  an alarm that switches an idle machine off after ${plan.alarmMinutes} minutes`,
    "",
    `Setup starts a machine, installs Blender ${plan.blenderVersion}, checks Cycles and EEVEE on the GPU, saves the`,
    `machine's disk as the image, then deletes the machine. It takes about ${plan.setupMinutes + plan.saveMinutes} minutes${setupCost}.`,
    "Afterwards `rendr gpu start` makes a fresh GPU machine from the image, and `rendr gpu stop` deletes it.",
  ].join("\n");
}

export function formatSetupResult(result: SetupResult): string {
  if (!result.done) {
    const step = result.progress.at(-1);
    return [
      `Setup is still running${step ? `. Latest step: ${step}` : ""}.`,
      "It carries on by itself. Follow it with `rendr gpu setup`, or check on it with `rendr gpu status`.",
    ].join("\n");
  }
  const checks = Object.entries(result.checks).map(([engine, outcome]) => `${engine} ${outcome}`);
  const checked = checks.length ? ` GPU checks: ${checks.join(", ")}.` : "";
  if (!result.ok) {
    return `Setup failed: ${result.failure ?? "unknown error"}.${checked}\nrendr deleted the machine it was setting up. Run \`rendr gpu setup\` to try again.`;
  }
  return `The GPU image is ready (${result.imageId}).${checked}\nStart a GPU machine with \`rendr gpu start\`.`;
}
