import { MACHINES, type MachineType } from "./catalog.ts";
import { CloudError, errorText } from "./errors.ts";
import type { DefaultNetwork } from "./machine.ts";

/*
 * When AWS can't start the GPU type rendr is set to use (none free in any zone, or not offered in the region), the
 * error says so, says nothing was started, and lists the other types rendr can use there, for the user to pick one.
 */

/** A machine type the user named, checked against the ones rendr knows. */
export function machineTypeNamed(name: string): MachineType {
  if (Object.hasOwn(MACHINES, name)) return name as MachineType;
  throw new CloudError("invalid", `rendr doesn't know the machine type "${name}". It can use ${Object.keys(MACHINES).join(", ")}.`);
}

/** "g6e.xlarge (L40S, 45 GB, $1.86/hour)" */
export function describeMachine(type: MachineType): string {
  const spec = MACHINES[type];
  return `${spec.instanceType} (${spec.gpu}, ${spec.gpuMemoryGb} GB, $${spec.onDemandUsdPerHour.toFixed(2)}/hour)`;
}

/**
 * `error`, with the other machine types to pick from if it's AWS not having `machineType` (code "no-capacity" or
 * "not-offered"). Only types the region offers are listed: asking costs nothing and starts nothing. Any other error is
 * returned as it is.
 */
export async function withOtherMachines(error: unknown, network: Pick<DefaultNetwork, "placements">, machineType: string): Promise<unknown> {
  if (!(error instanceof CloudError) || (error.code !== "no-capacity" && error.code !== "not-offered")) return error;
  const others = (Object.keys(MACHINES) as MachineType[]).filter((type) => type !== machineType);
  const offered = await Promise.all(others.map(async (type) => ((await network.placements(type).catch(() => [])).length > 0 ? type : undefined)));
  const options = offered.filter((type): type is MachineType => type !== undefined);
  const known = Object.hasOwn(MACHINES, machineType) ? describeMachine(machineType as MachineType) : machineType;
  const lack = error.code === "no-capacity" ? `AWS has no free ${known} in any zone right now` : `AWS doesn't offer ${known} in this region`;
  if (!options.length) {
    return new CloudError(error.code, `${lack}, so nothing was started or charged, and rendr has no other GPU types this region offers. Try again in a few minutes.`);
  }
  return new CloudError(
    error.code,
    [
      `${lack}, so nothing was started or charged. Other GPUs rendr can use here:`,
      ...options.map((type) => `  ${describeMachine(type)}`),
      "Pick one and run the same command with `--machine <type>` (the MCP tools take `machine`)" +
        (error.code === "no-capacity" ? `, or try ${machineType} again in a few minutes.` : "."),
    ].join("\n"),
  );
}

/** For a step that recorded why its machine didn't start: the first line of the reason. */
export function shortReason(error: unknown): string {
  return errorText(error).split("\n")[0]!;
}
