import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createGpu, prepareToolbox, setCoreDir } from "@rendr/core";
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
import { registerImageScheme, serveViewedImages } from "./ipc/images.ts";
import { registerProjectIpc } from "./ipc/project.ts";
import { loadLoginShellPath } from "./shell-path.ts";
import { runSmokeTest } from "./smoke.ts";
import { ViewedImages } from "./viewed-images.ts";
import { createWindow } from "./window.ts";

// The self-test gets a throwaway profile so it never touches the user's saved settings.
if (process.env.RENDR_SMOKE_TEST) app.setPath("userData", mkdtempSync(join(tmpdir(), "rendr-smoke-")));

// @rendr/core is bundled into this file, so tell it where its Blender and cloud scripts live. Not through the
// environment: agents inherit it, and the `rendr` command they run may be another checkout with other scripts.
const repoRoot = join(app.getAppPath(), "..", "..");
setCoreDir(app.isPackaged ? join(process.resourcesPath, "core") : join(repoRoot, "packages", "core"));

let window: BrowserWindow | null = null;
const pathReady = loadLoginShellPath();
const tools = rendrToolsAt(join(repoRoot, "packages", "mcp", "src", "main.ts"));
// The skills both agents get. The first launch downloads Remotion's and HyperFrames'; later ones only check.
const cliDir = join(repoRoot, "packages", "cli");
const toolbox = prepareToolbox({
  bundled: {
    rendr: join(cliDir, "skill"),
    "rendr-gpu": join(cliDir, "skills", "rendr-gpu"),
    "rendr-animation": join(cliDir, "skills", "rendr-animation"),
    stickman: join(cliDir, "skills", "stickman"),
    "cobalt-reels": join(cliDir, "skills", "cobalt-reels"),
    "crimson-studio-reels": join(cliDir, "skills", "crimson-studio-reels"),
    cutalike: join(cliDir, "skills", "cutalike"),
  },
}).then(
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
// The images agents look at or make; the window may show these and no other file.
const images = new ViewedImages();
registerImageScheme();
const chats = new ChatManager(
  (event) => {
    if (event.type === "item" && event.item.kind === "tool") images.allow(event.item.image);
    window?.webContents.send(IPC.chatEvent, event);
  },
  accounts,
  (account) =>
    account.provider === "claude" ? new ClaudeProvider(tools, toolbox, account) : new CodexProvider(tools, toolbox, account),
);

registerProjectIpc();
registerChatIpc(chats, pathReady);
registerAccountsIpc(chats, pathReady);
// In the app's own data folder, so the self-test's throwaway profile never sees the user's chats.
registerHistoryIpc(new ChatHistory(join(app.getPath("userData"), "chats")), images);
// The app's own GPU calls, and the rendr MCP servers its agents start, say they come from the app (rendr-client header).
process.env.RENDR_SURFACE ??= "app";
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
  serveViewedImages(images);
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
