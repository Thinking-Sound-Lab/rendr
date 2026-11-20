import { ipcMain } from "electron";

import { IPC } from "../../shared/api.ts";
import { isSavedChat, type ChatHistory } from "../chat/history.ts";

export function registerHistoryIpc(history: ChatHistory): void {
  ipcMain.handle(IPC.historyList, () => history.list());
  ipcMain.handle(IPC.historySave, (_event, chat: unknown) => {
    if (!isSavedChat(chat)) throw new Error("Invalid chat");
    history.save(chat);
  });
}
