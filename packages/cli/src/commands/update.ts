import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

import { isOlderVersion, isRelease, loadConfig, RendrApi } from "@rendr/core";

import { VERSION } from "../version.ts";

export const UPDATE_HELP = `rendr update: install the newest rendr from rendr's website

Runs the website's installer, as \`curl -fsSL <rendr's website>/install | sh\` does: it checks the download
and replaces this rendr, and the agent skill with it. Start a new agent chat afterwards to load the new skill.

Usage
  rendr update [--json]

Exit codes: 0 up to date or updated, 1 failed, 2 wrong usage
`;

export async function updateCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length) {
    process.stdout.write(UPDATE_HELP);
    return values.help ? 0 : 2;
  }
  const print = (result: object, text: string) => process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : `${text}\n`);

  if (!isRelease(VERSION)) {
    print({ status: "not-installed", version: VERSION }, "This rendr runs from its source code, not an install: update it with git pull.");
    return 1;
  }
  const api = new RendrApi({ apiUrl: loadConfig().apiUrl, clientVersion: VERSION });
  const { latest } = await api.versions();
  if (!latest || !isOlderVersion(VERSION, latest)) {
    print({ status: "up-to-date", version: VERSION }, `rendr ${VERSION} is the newest.`);
    return 0;
  }

  process.stderr.write(`Updating rendr ${VERSION} to ${latest}\n`);
  const script = await api.installScript();
  // The installer's messages are progress: they go to stderr, so --json output stays only JSON.
  const installer = spawnSync("sh", ["-s"], { input: script, stdio: ["pipe", 2, 2] });
  if (installer.status !== 0) {
    throw new Error(
      `The installer failed${installer.error ? ` (${installer.error.message})` : ""}. To try by hand, run: curl -fsSL ${new URL("/install", api.apiUrl)} | sh`,
    );
  }
  print({ status: "updated", from: VERSION, to: latest }, `Updated rendr from ${VERSION} to ${latest}. Start a new agent chat to load its skill.`);
  return 0;
}
