import { ipcMain, shell } from "electron";

import { IPC } from "../../shared/api.ts";
import type { ChatManager } from "../chat/manager.ts";

/** `ready` resolves once agents can be started (the login shell's PATH is loaded). */
export function registerAccountsIpc(chats: ChatManager, ready: Promise<void>): void {
  ipcMain.handle(IPC.accountsList, async (_event, refresh: unknown) => {
    await ready;
    return chats.accounts(refresh === true);
  });
  ipcMain.handle(IPC.accountsAdd, (_event, provider: unknown, name: unknown) => {
    if (provider !== "claude" && provider !== "codex") throw new Error("Unknown agent");
    if (typeof name !== "string" || !name.trim() || name.length > 40) throw new Error("Give the account a name of up to 40 characters");
    return chats.addAccount(provider, name);
  });
  ipcMain.handle(IPC.accountsRemove, (_event, id: unknown) => {
    if (typeof id !== "string") throw new Error("No such account");
    chats.removeAccount(id);
  });
  ipcMain.handle(IPC.accountsSignIn, async (_event, id: unknown) => {
    if (typeof id !== "string") throw new Error("No such account");
    await ready;
    // Only the sign-in page Codex gives goes to the browser.
    await chats.signIn(id, (url) => {
      if (url.startsWith("https://")) void shell.openExternal(url);
    });
  });
  ipcMain.handle(IPC.accountsCancelSignIn, (_event, id: unknown) => {
    if (typeof id !== "string") throw new Error("No such account");
    return chats.cancelSignIn(id);
  });
}
