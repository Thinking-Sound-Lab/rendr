import { CLI_TARGETS } from "@rendr/core";

/** The systems rendr is built for (scripts/build.ts) and published for (scripts/release.ts): core's CLI_TARGETS. */
export const TARGETS: string[] = Object.keys(CLI_TARGETS);
