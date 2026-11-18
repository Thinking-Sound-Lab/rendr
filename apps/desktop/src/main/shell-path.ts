import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MARKER = "__RENDR_PATH__";

/**
 * Apps opened from the Dock get a minimal PATH without the user's tools (such as ~/.local/bin/codex).
 * Read the PATH an interactive login shell would have and use it for everything rendr starts.
 */
export async function loadLoginShellPath(): Promise<void> {
  if (process.platform === "win32") return;
  try {
    const { stdout } = await execFileAsync(process.env.SHELL || "/bin/zsh", ["-ilc", `printf '${MARKER}%s${MARKER}' "$PATH"`], {
      timeout: 10_000,
    });
    const path = stdout.split(MARKER)[1];
    if (path) process.env.PATH = path;
  } catch {
    // Keep the inherited PATH; agents report it if a tool is missing.
  }
}
