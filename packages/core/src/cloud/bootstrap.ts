import { CLOUD_BLENDER } from "./catalog.ts";
import { startupScript, wholeNumber } from "./startup-script.ts";

/*
 * The contract between rendr and cloud/bootstrap.sh, the script a GPU machine runs on first boot: the
 * values rendr fills in, and the lines the script prints on the machine's serial console. Change both
 * sides together.
 *
 * The model runner and the LoRA trainer are cloud/model-runner and cloud/lora-train. They are too big to
 * inline in the 16 KB script, so the machine downloads the copies published at `commit` and checks them
 * against these checksums. When those files change: commit them, point `commit` at that commit (the one
 * whose bytes match the checksums), and update the checksums. The two move together.
 */

/** Published copies of the programs bootstrap.sh installs at /opt/rendr/model-runner and /opt/rendr/lora-train. */
export const GPU_TASK_SOURCES = {
  commit: "0000000000000000000000000000000000000000",
  modelRunnerSha256: "736733c85b6618826bc0ea4be7cb60af2a25637d118049aa92a2ee6231c9c1f6",
  loraTrainSha256: "6c34257a1dff929a3c62734c40a597d001dfcd8f4c5c1ed5b89010af56508d7c",
} as const;

export interface BootstrapOptions {
  blenderVersion: string;
  idleStopMinutes: number;
  maxRunHours: number;
}

const PROGRESS = "rendr-setup: ";
const CHECK = "RENDR_CHECK ";
const OK = "RENDR_SETUP_OK";
const FAILED = "RENDR_SETUP_FAILED";

/** cloud/bootstrap.sh with rendr's settings filled in. */
export function bootstrapScript(options: BootstrapOptions): string {
  const release = Object.hasOwn(CLOUD_BLENDER, options.blenderVersion) ? CLOUD_BLENDER[options.blenderVersion] : undefined;
  if (!release) throw new Error(`rendr can't install Blender "${options.blenderVersion}" on GPU machines yet`);
  const { commit, modelRunnerSha256, loraTrainSha256 } = GPU_TASK_SOURCES;
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("The model runner commit must be a git sha");
  if (!/^[0-9a-f]{64}$/.test(modelRunnerSha256) || !/^[0-9a-f]{64}$/.test(loraTrainSha256)) {
    throw new Error("The model runner checksums must be sha256 hex");
  }
  return startupScript("bootstrap.sh", {
    BLENDER_VERSION: options.blenderVersion,
    BLENDER_SHA256: release.linuxX64Sha256,
    IDLE_MINUTES: wholeNumber(options.idleStopMinutes, "idleStopMinutes"),
    MAX_HOURS: wholeNumber(options.maxRunHours, "maxRunHours"),
    MODELS_COMMIT: commit,
    MODEL_RUNNER_SHA256: modelRunnerSha256,
    LORA_TRAIN_SHA256: loraTrainSha256,
  });
}

export interface BootReport {
  /** The script finished, successfully or not. */
  done: boolean;
  ok: boolean;
  failure?: string;
  /** GPU checks by engine, e.g. { cycles: "ok", eevee: "failed" }. */
  checks: Record<string, string>;
  /** Progress messages, oldest first. */
  progress: string[];
}

/** What bootstrap.sh has reported so far. Console lines can carry prefixes, so markers are found anywhere in a line. */
export function parseBootLog(log: string): BootReport {
  const report: BootReport = { done: false, ok: false, checks: {}, progress: [] };
  for (const line of log.split(/\r?\n/)) {
    const check = line.indexOf(CHECK);
    const failed = line.indexOf(FAILED);
    const progress = line.indexOf(PROGRESS);
    if (check !== -1) {
      for (const pair of line.slice(check + CHECK.length).trim().split(/\s+/)) {
        const [engine, result] = pair.split("=");
        if (engine && result) report.checks[engine] = result;
      }
    } else if (failed !== -1) {
      report.done = true;
      report.ok = false;
      report.failure = line.slice(failed + FAILED.length).trim() || "unknown error";
    } else if (line.includes(OK)) {
      report.done = true;
      report.ok = true;
    } else if (progress !== -1) {
      const message = line.slice(progress + PROGRESS.length).trim();
      if (message && !report.progress.includes(message)) report.progress.push(message);
    }
  }
  return report;
}
