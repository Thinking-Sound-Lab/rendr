import type { RouteResult } from "./routes.ts";

/**
 * The rendr command and rendr's server keep in step: the command sends its version with each request, and the
 * server answers with the newest version published (so the command can say "Run `rendr update`") and refuses a
 * command too old for it.
 */
export const VERSION_HEADER = "rendr-version";
export const LATEST_HEADER = "rendr-latest";

/**
 * The oldest rendr command this server works with. Raise it in the same change that breaks older commands: they're
 * refused with "Run `rendr update`" instead of misbehaving.
 */
export const OLDEST_SUPPORTED_CLI = "0.1.0";

const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;

/** Whether this is a published version, like 0.2.0, rather than "dev" (run from the repo). */
export function isRelease(version: string | null | undefined): version is string {
  return typeof version === "string" && RELEASE.test(version);
}

/** Whether `version` is a release older than `than`. Anything that isn't a release is never older. */
export function isOlderVersion(version: string | null | undefined, than: string | null | undefined): boolean {
  if (!isRelease(version) || !isRelease(than)) return false;
  const left = version.split(".").map(Number);
  const right = than.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return (left[i] ?? 0) < (right[i] ?? 0);
  return false;
}

/** The refusal for a command too old for this server, or undefined when it can be served. */
export function checkClientVersion(version: string | null, oldest = OLDEST_SUPPORTED_CLI): RouteResult<never> | undefined {
  if (!isOlderVersion(version, oldest)) return undefined;
  return {
    status: 426,
    body: { error: `This rendr (${version}) is too old for rendr's server, which needs ${oldest} or newer. Run \`rendr update\`, then try again.` },
  };
}
