import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";

import { ipcMain } from "electron";

import { IPC, type ApprovalDecision, type StartChatOptions } from "../../shared/api.ts";
import type { ChatManager } from "../chat/manager.ts";

const DECISIONS: readonly ApprovalDecision[] = ["allow", "allowForSession", "deny"];

function isStartChatOptions(value: unknown): value is StartChatOptions {
  const options = value as StartChatOptions;
  return (
    typeof options?.threadId === "string" &&
    (options.provider === "claude" || options.provider === "codex") &&
    typeof options.model === "string" &&
    typeof options.cwd === "string" &&
    isAbsolute(options.cwd) &&
    existsSync(options.cwd)
  );
}

/** `ready` resolves once agents can be started (the login shell's PATH is loaded). */
export function registerChatIpc(chats: ChatManager, ready: Promise<void>): void {
  ipcMain.handle(IPC.chatProviders, async () => {
    await ready;
    return chats.providers();
  });
  ipcMain.handle(IPC.chatStart, async (_event, options: unknown) => {
    if (!isStartChatOptions(options)) throw new Error("Invalid chat options");
    await ready;
    await chats.start(options);
  });
  ipcMain.handle(IPC.chatSend, (_event, threadId: string, text: string) => {
    if (typeof text !== "string" || !text.trim()) throw new Error("Message is empty");
    return chats.send(threadId, text);
  });
  ipcMain.handle(IPC.chatSetModel, (_event, threadId: string, model: string) => chats.setModel(threadId, model));
  ipcMain.handle(IPC.chatInterrupt, (_event, threadId: string) => chats.interrupt(threadId));
  ipcMain.handle(IPC.chatRespond, (_event, threadId: string, approvalId: string, decision: ApprovalDecision) => {
    if (!DECISIONS.includes(decision)) throw new Error("Invalid decision");
    chats.respond(threadId, approvalId, decision);
  });
  ipcMain.handle(IPC.chatClose, (_event, threadId: string) => chats.close(threadId));
}
