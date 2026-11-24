import { waitLeft } from "@rendr/core";

/** When this command began: the work before a wait comes out of the wait. */
const STARTED = Date.now();

/** What's left of the command's wait, which ends before agents' shell tools give up. */
export function commandWaitLeft(): number {
  return waitLeft(STARTED);
}
