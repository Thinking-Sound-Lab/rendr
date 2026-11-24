import { CloudError } from "./errors.ts";
import { ALARM_GRACE_MINUTES, type DefaultNetwork, type IdleAlarm, type JobMachines, type Placement } from "./machine.ts";
import { launchInAnyZone } from "./zones.ts";

/** What starting one job machine needs. The caller has already checked the image and prepared storage. */
export interface OneMachineDeps {
  machines: JobMachines;
  network: Pick<DefaultNetwork, "findFirewall">;
  alarm: IdleAlarm;
}

export interface OneMachineSpec {
  placements: Placement[];
  machineType: string;
  imageId: string;
  /** The rendr:job tag, so a later list finds this machine and only it. */
  jobId: string;
  startupScript: string;
  idleStopMinutes: number;
}

/**
 * Starts one machine and its backstop alarm. If the alarm can't be created, the machine is deleted:
 * nothing is left running without the thing that switches it off. Returns the machine's id.
 */
export async function startMachine(deps: OneMachineDeps, spec: OneMachineSpec): Promise<string> {
  const networkId = spec.placements[0]?.networkId;
  if (!networkId) throw new CloudError("not-offered", `AWS doesn't offer ${spec.machineType} in any zone of your default VPC.`);
  const firewallId = await deps.network.findFirewall(networkId);
  if (!firewallId) throw new CloudError("not-set-up", "rendr's security group is missing. Run `rendr gpu remove`, then `rendr gpu setup` again.");

  let machineId: string | undefined;
  try {
    machineId = await launchInAnyZone(spec.placements, spec.machineType, (placement) =>
      deps.machines.launch({
        machineType: spec.machineType,
        imageId: spec.imageId,
        subnetId: placement.subnetId,
        firewallId,
        jobId: spec.jobId,
        startupScript: spec.startupScript,
      }),
    );
    await deps.alarm.ensure(machineId, spec.idleStopMinutes + ALARM_GRACE_MINUTES, "remove");
  } catch (error) {
    if (machineId) {
      await deps.machines.remove(machineId);
      await deps.alarm.remove(machineId);
    }
    throw error;
  }
  await deps.alarm.prune().catch(() => {});
  return machineId;
}
