import { ipcMain } from "electron";

import { IPC } from "../../shared/api.ts";
import { isChatId, isSavedChat, type ChatHistory } from "../chat/history.ts";
import { pictureOf, type ViewedImages } from "../viewed-images.ts";

/** `images`: a saved chat's pictures may be shown again. */
export function registerHistoryIpc(history: ChatHistory, images: ViewedImages): void {
  ipcMain.handle(IPC.historyList, () =>
    history.list().map((chat) => ({
      ...chat,
      items: chat.items.map((item) => {
        const image = item.kind === "tool" ? pictureOf(item) : undefined;
        images.allow(image);
        return image ? { ...item, image } : item;
      }),
    })),
  );
  ipcMain.handle(IPC.historySave, (_event, chat: unknown) => {
    if (!isSavedChat(chat)) throw new Error("Invalid chat");
    history.save(chat);
  });
  ipcMain.handle(IPC.historyDelete, (_event, id: unknown) => {
    if (!isChatId(id)) throw new Error("Invalid chat");
    history.delete(id);
  });
}
