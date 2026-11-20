import { startupScript, wholeNumber } from "../cloud/startup-script.ts";

/* The values rendr fills into cloud/render-job.sh. Its file layout is described at the top of that script. */

export interface JobScriptOptions {
  /** Address of the job's folder in storage, as the machine reaches it. */
  jobUrl: string;
  /** This machine's chunk, and how many the job has. */
  chunk: number;
  chunks: number;
  /** This chunk's first and last frame. */
  start: number;
  end: number;
  /** The whole job's frames, which its video covers. */
  frames: { start: number; end: number; step: number };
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
    CHUNKS: wholeNumber(options.chunks, "chunk count"),
    FRAME_START: wholeNumber(options.start, "start frame", 0),
    FRAME_END: wholeNumber(options.end, "end frame", 0),
    FRAME_STEP: wholeNumber(options.frames.step, "frame step"),
    JOB_START: wholeNumber(options.frames.start, "job start frame", 0),
    JOB_END: wholeNumber(options.frames.end, "job end frame", 0),
    VIDEO: options.video ? "1" : "0",
  });
}
