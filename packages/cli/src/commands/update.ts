import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { CloudError, coreDir, isOlderVersion, isRelease, loadConfig, RendrApi } from "@rendr/core";

import { VERSION } from "../version.ts";

export const UPDATE_HELP = `rendr update: install the newest rendr from rendr's website

Runs the website's installer, as \`curl -fsSL <rendr's website>/install | sh\` does, into the folder this rendr
was installed in: it checks the download and replaces this rendr, and the agent skill with it. Start a new
agent chat afterwards to load the new skill.

Usage
  rendr update [--json]

Exit codes: 0 up to date or updated, 1 failed, 2 wrong usage
`;

/**
 * Where scripts/install.sh put this rendr: it lives in <prefix>/share/rendr, and its command is
 * <prefix>/bin/rendr. Undefined when this copy isn't an install (an unpacked archive, say).
 */
function installPrefix(): string | undefined {
  const home = coreDir();
  return basename(home) === "rendr" && basename(dirname(home)) === "share" ? dirname(dirname(home)) : undefined;
}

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
  if (!latest) {
    throw new CloudError("update-failed", "rendr's website couldn't say which version is the newest just now. Try `rendr update` again in a minute.");
  }
  if (!isOlderVersion(VERSION, latest)) {
    print({ status: "up-to-date", version: VERSION }, `rendr ${VERSION} is the newest.`);
    return 0;
  }

  const prefix = installPrefix() ?? join(homedir(), ".local");
  process.stderr.write(`Updating rendr ${VERSION} to ${latest} in ${prefix}\n`);
  const script = await api.installScript();
  // The installer's messages are progress: they go to stderr, so --json output stays only JSON.
  const installer = spawnSync("sh", ["-s"], {
    input: script,
    stdio: ["pipe", 2, 2],
    env: { ...process.env, RENDR_INSTALL_PREFIX: prefix },
  });
  const byHand = `To try by hand, run: curl -fsSL ${new URL("/install", api.apiUrl)} | RENDR_INSTALL_PREFIX=${prefix} sh`;
  if (installer.status !== 0) {
    throw new CloudError("update-failed", `The installer failed${installer.error ? ` (${installer.error.message})` : ""}. ${byHand}`);
  }

  // Check what's installed now, rather than trusting the installer's exit code.
  const command = join(prefix, "bin", "rendr");
  const installed = spawnSync(command, ["--version"], { encoding: "utf8" }).stdout?.trim();
  if (installed !== `rendr ${latest}`) {
    throw new CloudError("update-failed", `The installer ran, but ${command} says "${installed ?? "nothing"}", not rendr ${latest}. ${byHand}`);
  }
  print({ status: "updated", from: VERSION, to: latest, command }, `Updated rendr from ${VERSION} to ${latest}. Start a new agent chat to load its skill.`);
  return 0;
}
