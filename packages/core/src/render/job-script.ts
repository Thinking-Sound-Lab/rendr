import { cloudFile, startupScript, wholeNumber } from "../cloud/startup-script.ts";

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

/** Plain https addresses only: the value goes into the script as it is. */
const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._-]+)+$/;

/** cloud/render-job.sh for one chunk of a job. */
export function jobScript(options: JobScriptOptions): string {
  if (!SAFE_URL.test(options.jobUrl)) throw new Error(`Unsafe job address "${options.jobUrl}"`);
  return startupScript("render-job.sh", {
    JOB_URL: options.jobUrl,
    CHUNK: wholeNumber(options.chunk, "chunk", 0),
    VIDEO: options.video ? "1" : "0",
    // The Blender side, shared with project machines, which download it instead (their script would pass 16 KB).
    RENDER_BLENDER: cloudFile("render-blender.py").trimEnd(),
  });
}
