import { startupScript, wholeNumber } from "../cloud/startup-script.ts";

/* The values rendr fills into cloud/render-job.sh. Its file layout is described at the top of that script. */

export interface JobScriptOptions {
  /** Address of the job's folder in storage, as the machine reaches it. */
  jobUrl: string;
  chunk: number;
  start: number;
  end: number;
  step: number;
}

/** Plain https addresses only: the value goes into the script as it is. */
const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._-]+)+$/;

/** cloud/render-job.sh for one chunk of a job. */
export function jobScript(options: JobScriptOptions): string {
  if (!SAFE_URL.test(options.jobUrl)) throw new Error(`Unsafe job address "${options.jobUrl}"`);
  return startupScript("render-job.sh", {
    JOB_URL: options.jobUrl,
    CHUNK: wholeNumber(options.chunk, "chunk", 0),
    FRAME_START: wholeNumber(options.start, "start frame", 0),
    FRAME_END: wholeNumber(options.end, "end frame", 0),
    FRAME_STEP: wholeNumber(options.step, "frame step"),
  });
}
