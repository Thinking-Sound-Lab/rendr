import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";

import { ipcMain } from "electron";

import { IPC, type ApprovalDecision, type ApprovalMode, type ProviderId, type StartChatOptions } from "../../shared/api.ts";
import type { ChatManager } from "../chat/manager.ts";
import { isAttachment, MAX_ATTACHMENTS } from "../chat/uploads.ts";

const DECISIONS: readonly ApprovalDecision[] = ["allow", "allowForSession", "deny"];

function isProvider(value: unknown): value is ProviderId {
  return value === "claude" || value === "codex";
}

function isApprovalMode(value: unknown): value is ApprovalMode {
  return value === "ask" || value === "auto";
}

/** Effort levels are short lowercase words, such as "medium" or "xhigh". */
function isEffort(value: unknown): value is string {
  return typeof value === "string" && /^[a-z]{1,16}$/.test(value);
}

function isStartChatOptions(value: unknown): value is StartChatOptions {
  const options = value as StartChatOptions;
  return (
    typeof options?.threadId === "string" &&
    isProvider(options.provider) &&
    typeof options.model === "string" &&
    (options.effort === undefined || isEffort(options.effort)) &&
    (options.approvals === undefined || isApprovalMode(options.approvals)) &&
    (options.account === undefined || (typeof options.account === "string" && options.account.length <= 80)) &&
    (options.resume === undefined || (typeof options.resume === "string" && /^[\w-]{1,128}$/.test(options.resume))) &&
    typeof options.cwd === "string" &&
    isAbsolute(options.cwd) &&
    existsSync(options.cwd)
  );
}

/** `ready` resolves once agents can be started (the login shell's PATH is loaded). */
export function registerChatIpc(chats: ChatManager, ready: Promise<void>): void {
  ipcMain.handle(IPC.chatProviders, async (_event, refresh: unknown) => {
    await ready;
    return chats.providers(refresh === true);
  });
  ipcMain.handle(IPC.chatStart, async (_event, options: unknown) => {
    if (!isStartChatOptions(options)) throw new Error("Invalid chat options");
    await ready;
    await chats.start(options);
  });
  ipcMain.handle(IPC.chatSend, (_event, threadId: string, text: unknown, attachments: unknown) => {
    const files: unknown[] = Array.isArray(attachments) ? attachments : [];
    if (typeof text !== "string" || files.length > MAX_ATTACHMENTS || !files.every(isAttachment)) throw new Error("Invalid message");
    if (!text.trim() && files.length === 0) throw new Error("Message is empty");
    return chats.send(threadId, text, files);
  });
  ipcMain.handle(IPC.chatSetModel, (_event, threadId: string, model: string) => chats.setModel(threadId, model));
  ipcMain.handle(IPC.chatSetEffort, (_event, threadId: string, effort: unknown) => {
    if (!isEffort(effort)) throw new Error("Invalid effort level");
    return chats.setEffort(threadId, effort);
  });
  ipcMain.handle(IPC.chatSetApprovals, (_event, threadId: string, mode: unknown) => {
    if (!isApprovalMode(mode)) throw new Error("Invalid approval mode");
    return chats.setApprovals(threadId, mode);
  });
  ipcMain.handle(IPC.chatUsage, async (_event, provider: unknown, account: unknown) => {
    if (!isProvider(provider)) throw new Error("Unknown agent");
    await ready;
    return chats.usage(provider, typeof account === "string" ? account : undefined);
  });
  ipcMain.handle(IPC.chatInterrupt, (_event, threadId: string) => chats.interrupt(threadId));
  ipcMain.handle(IPC.chatRespond, (_event, threadId: string, approvalId: string, decision: ApprovalDecision) => {
    if (!DECISIONS.includes(decision)) throw new Error("Invalid decision");
    chats.respond(threadId, approvalId, decision);
  });
  ipcMain.handle(IPC.chatStopTask, (_event, threadId: string, taskId: unknown) => {
    if (typeof taskId !== "string") throw new Error("Invalid task");
    return chats.stopTask(threadId, taskId);
  });
  ipcMain.handle(IPC.chatClose, (_event, threadId: string) => chats.close(threadId));
}
