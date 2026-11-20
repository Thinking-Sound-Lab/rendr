import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createGpu, prepareToolbox } from "@rendr/core";
import { app, type BrowserWindow } from "electron";

import { IPC } from "../shared/api.ts";
import { ClaudeProvider } from "./chat/claude.ts";
import { CodexProvider } from "./chat/codex.ts";
import { AccountStore } from "./chat/accounts.ts";
import { ChatHistory } from "./chat/history.ts";
import { ChatManager } from "./chat/manager.ts";
import { rendrToolsAt } from "./chat/rendr-tools.ts";
import { registerAccountsIpc } from "./ipc/accounts.ts";
import { registerChatIpc } from "./ipc/chat.ts";
import { registerGpuIpc } from "./ipc/gpu.ts";
import { registerHistoryIpc } from "./ipc/history.ts";
import { registerProjectIpc } from "./ipc/project.ts";
import { registerSceneIpc } from "./ipc/scene.ts";
import { loadLoginShellPath } from "./shell-path.ts";
import { runSmokeTest } from "./smoke.ts";
import { createWindow } from "./window.ts";

// The self-test gets a throwaway profile so it never touches the user's saved settings.
if (process.env.RENDR_SMOKE_TEST) app.setPath("userData", mkdtempSync(join(tmpdir(), "rendr-smoke-")));

// @rendr/core is bundled into this file, so tell it where its Blender and cloud scripts live.
const repoRoot = join(app.getAppPath(), "..", "..");
process.env.RENDR_CORE_DIR ??= app.isPackaged ? join(process.resourcesPath, "core") : join(repoRoot, "packages", "core");

let window: BrowserWindow | null = null;
const pathReady = loadLoginShellPath();
const tools = rendrToolsAt(join(repoRoot, "packages", "mcp", "src", "main.ts"));
// The skills both agents get. The first launch downloads Remotion's and HyperFrames'; later ones only check.
const toolbox = prepareToolbox({ bundled: { rendr: join(repoRoot, "packages", "cli", "skill") } }).then(
  (box) => {
    for (const problem of box.problems) console.warn(problem);
    return box;
  },
  (error: unknown) => {
    console.warn(`rendr's skills aren't available: ${(error as Error).message}`);
    return undefined;
  },
);
// Each agent's accounts; in the app's own data folder, so the self-test's throwaway profile starts with just the usual ones.
const accounts = new AccountStore(join(app.getPath("userData"), "accounts.json"));
const chats = new ChatManager((event) => window?.webContents.send(IPC.chatEvent, event), accounts, (account) =>
  account.provider === "claude" ? new ClaudeProvider(tools, toolbox, account) : new CodexProvider(tools, toolbox, account),
);

registerProjectIpc();
registerSceneIpc();
registerChatIpc(chats, pathReady);
registerAccountsIpc(chats, pathReady);
// In the app's own data folder, so the self-test's throwaway profile never sees the user's chats.
registerHistoryIpc(new ChatHistory(join(app.getPath("userData"), "chats")));
registerGpuIpc(() => createGpu().service);

function openWindow({ show }: { show: boolean }): BrowserWindow {
  const win = createWindow({ show });
  win.on("closed", () => {
    if (window === win) window = null;
  });
  window = win;
  return win;
}

app.whenReady().then(async () => {
  if (process.env.RENDR_SMOKE_TEST) {
    setTimeout(() => {
      console.error("FAIL  smoke test timed out");
      app.exit(2);
    }, 150_000).unref();
    try {
      app.exit(await runSmokeTest(openWindow({ show: false }), chats));
    } catch (error) {
      console.error(`FAIL  smoke test crashed: ${(error as Error).stack}`);
      app.exit(1);
    }
    return;
  }
  openWindow({ show: true });
  app.on("activate", () => {
    if (!window) openWindow({ show: true });
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", () => chats.dispose());
