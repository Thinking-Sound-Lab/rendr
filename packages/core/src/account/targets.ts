/**
 * The systems the rendr command is built for (packages/cli/scripts/build.ts), published for (release.ts) and
 * installed on (the website's /install), each with what `uname -s`-`uname -m` says there. The names are Node's
 * own (`<process.platform>-<process.arch>`), as its downloads are named.
 */
export const CLI_TARGETS = {
  "darwin-arm64": ["Darwin-arm64"],
  "darwin-x64": ["Darwin-x86_64"],
  "linux-x64": ["Linux-x86_64"],
  "linux-arm64": ["Linux-aarch64", "Linux-arm64"],
} as const satisfies Record<string, readonly string[]>;

export type CliTarget = keyof typeof CLI_TARGETS;
