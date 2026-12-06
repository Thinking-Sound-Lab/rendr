import { isOlderVersion } from "@rendr/core";

/** Set by the build (scripts/build.ts); "dev" when run from the repo. */
export const VERSION = process.env.RENDR_VERSION ?? "dev";

let latest: string | undefined;

/** rendr's server says what the newest published rendr is, with each answer. */
export function sawLatestVersion(version: string): void {
  latest = version;
}

/** What to tell the person (or their agent) when this rendr is older than the newest. */
export function updateNotice(): string | undefined {
  if (!latest || !isOlderVersion(VERSION, latest)) return undefined;
  return `rendr ${latest} is out (this is ${VERSION}). Run \`rendr update\` to get it.`;
}
