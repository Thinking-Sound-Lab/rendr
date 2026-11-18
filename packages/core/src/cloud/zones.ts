import { CloudError } from "./errors.ts";
import type { Placement } from "./machine.ts";

/** Zones run out of GPU machines independently, so try each one until a launch succeeds. */
export async function launchInAnyZone(placements: Placement[], machineType: string, launch: (placement: Placement) => Promise<string>): Promise<string> {
  for (const placement of placements) {
    try {
      return await launch(placement);
    } catch (error) {
      if (!(error instanceof CloudError && error.code === "no-capacity")) throw error;
    }
  }
  throw new CloudError("no-capacity", `AWS has no free ${machineType} machines in any zone of your default VPC right now. Try again in a few minutes.`);
}
