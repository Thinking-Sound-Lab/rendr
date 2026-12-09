import { isSafeStorageUrl, startupScript, wholeNumber } from "../cloud/startup-script.ts";

/* The values rendr fills into cloud/render-job.sh. Its file layout is described at the top of that script. */

export interface JobScriptOptions {
  /** Address of the job's folder in storage, as the machine reaches it. */
  jobUrl: string;
  /**
   * This machine's chunk. Its frames come from the job's chunks.json, which rendr writes once it knows how many
   * machines AWS gave it.
   */
  chunk: number;
  /** Join every frame into the scene's video once all chunks are done. */
  video: boolean;
}

/** cloud/render-job.sh for one chunk of a job. Its address goes into the script as it is, so it must be a safe one (isSafeStorageUrl). */
export function jobScript(options: JobScriptOptions): string {
  if (!isSafeStorageUrl(options.jobUrl)) throw new Error(`Unsafe job address "${options.jobUrl}"`);
  return startupScript("render-job.sh", {
    JOB_URL: options.jobUrl,
    CHUNK: wholeNumber(options.chunk, "chunk", 0),
    VIDEO: options.video ? "1" : "0",
  });
}
