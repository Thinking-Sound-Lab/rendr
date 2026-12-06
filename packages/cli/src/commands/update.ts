import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";

import { CloudError, coreDir, isOlderVersion, isRelease, loadConfig, RendrApi } from "@rendr/core";

import { VERSION } from "../version.ts";
import { commandWaitLeft } from "../wait.ts";

export const UPDATE_HELP = `rendr update: install the newest rendr from rendr's website

Runs the website's installer, as \`curl -fsSL <rendr's website>/install | sh\` does, into the folder this rendr
was installed in: it checks the download and replaces this rendr, and the agent skill with it. Start a new
agent chat afterwards to load the new skill.

The installer runs on its own, so a slow download carries on after the command's 90 s wait: then it says
"updating", and \`rendr update\` again waits for it and says how it went.

Usage
  rendr update [--json]

Exit codes: 0 up to date, updated or still updating, 1 failed, 2 wrong usage
`;

/** An update under way, as the command that started it left it, with the installer's output beside it. */
const UPDATE_DIR = join(homedir(), ".rendr", "update");
const FILES = {
  state: join(UPDATE_DIR, "update.json"),
  script: join(UPDATE_DIR, "install.sh"),
  log: join(UPDATE_DIR, "install.log"),
  /** The installer's exit code, written once it has finished. */
  status: join(UPDATE_DIR, "status"),
};

interface UpdateState {
  pid: number;
  from: string;
  to: string;
  prefix: string;
}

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
  const byHand = (prefix: string) => `To try by hand, run: curl -fsSL ${new URL("/install", api.apiUrl)} | RENDR_INSTALL_PREFIX=${prefix} sh`;

  let update = runningUpdate();
  if (update) {
    process.stderr.write(`Waiting for the update to rendr ${update.to} that's under way\n`);
  } else {
    rmSync(UPDATE_DIR, { recursive: true, force: true });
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
    update = startInstaller(await api.installScript(), { from: VERSION, to: latest, prefix });
  }

  const status = await finished(update, commandWaitLeft());
  if (status === undefined) {
    print(
      { status: "updating", from: update.from, to: update.to, log: FILES.log },
      `Still installing rendr ${update.to}: it carries on by itself (its progress is in ${FILES.log}). Run \`rendr update\` again in a minute to see that it finished.`,
    );
    return 0;
  }
  const log = readText(FILES.log);
  // The installer's messages are progress: they go to stderr, so --json output stays only JSON.
  if (log) process.stderr.write(log.endsWith("\n") ? log : `${log}\n`);
  rmSync(UPDATE_DIR, { recursive: true, force: true });
  if (status !== 0) {
    const why = status === -1 ? "The installer stopped before it finished" : `The installer failed (exit ${status})`;
    throw new CloudError("update-failed", `${why}, so this rendr is unchanged. ${byHand(update.prefix)}`);
  }

  // Check what's installed now, rather than trusting the installer's exit code. It installs whatever is newest
  // when it runs, which may be newer than the version the website named a moment before.
  const command = join(update.prefix, "bin", "rendr");
  const said = spawnSync(command, ["--version"], { encoding: "utf8", timeout: 30_000 }).stdout?.trim() ?? "";
  const installed = /^rendr (\S+)$/.exec(said)?.[1];
  if (!installed || !isRelease(installed) || !isOlderVersion(update.from, installed)) {
    throw new CloudError("update-failed", `The installer ran, but ${command} says "${said || "nothing"}", not a rendr newer than ${update.from}. ${byHand(update.prefix)}`);
  }
  print(
    { status: "updated", from: update.from, to: installed, command },
    `Updated rendr from ${update.from} to ${installed}. Start a new agent chat to load its skill.`,
  );
  return 0;
}

/**
 * Runs the installer on its own (its own session, so an agent's shell stopping this command doesn't stop it),
 * writing its output to FILES.log and its exit code to FILES.status.
 */
function startInstaller(script: string, update: Omit<UpdateState, "pid">): UpdateState {
  mkdirSync(UPDATE_DIR, { recursive: true });
  writeFileSync(FILES.script, script);
  const child = spawn("/bin/sh", ["-c", 'sh "$1" >"$2" 2>&1; echo $? >"$3.tmp" && mv "$3.tmp" "$3"', "rendr-update", FILES.script, FILES.log, FILES.status], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, RENDR_INSTALL_PREFIX: update.prefix },
  });
  if (child.pid === undefined) throw new CloudError("update-failed", "Couldn't start the installer (/bin/sh).");
  child.unref();
  const state = { ...update, pid: child.pid };
  writeFileSync(FILES.state, `${JSON.stringify(state, null, 2)}\n`);
  return state;
}

/** The update an earlier `rendr update` started, while its installer is still running or has just finished. */
function runningUpdate(): UpdateState | undefined {
  let state: Partial<UpdateState>;
  try {
    state = JSON.parse(readFileSync(FILES.state, "utf8"));
  } catch {
    return undefined;
  }
  const complete = typeof state.pid === "number" && typeof state.from === "string" && typeof state.to === "string" && typeof state.prefix === "string";
  if (!complete) return undefined;
  return alive(state.pid!) || readText(FILES.status) !== undefined ? (state as UpdateState) : undefined;
}

/** The installer's exit code once it finishes (-1 if it was stopped first), or undefined if it's still going after `waitMs`. */
async function finished(update: UpdateState, waitMs: number): Promise<number | undefined> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const running = alive(update.pid);
    // Read after checking it's alive: once it's gone, its exit code is there, unless it was stopped first.
    const status = readText(FILES.status)?.trim();
    if (status) return /^\d+$/.test(status) ? Number(status) : -1;
    if (!running) return -1;
    if (Date.now() >= deadline) return undefined;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}
