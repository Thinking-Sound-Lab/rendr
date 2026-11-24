import { machineTypeNamed, type MachineType } from "@rendr/core";

/**
 * The --machine value, checked against the GPU types rendr knows. Undefined when it wasn't given; null, having
 * written why, when it isn't one, which is wrong usage.
 */
export function machineOption(value: string | undefined): MachineType | undefined | null {
  if (value === undefined) return undefined;
  try {
    return machineTypeNamed(value);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return null;
  }
}
