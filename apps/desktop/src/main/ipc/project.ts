import { dialog, ipcMain } from "electron";

import { IPC } from "../../shared/api.ts";

export function registerProjectIpc(): void {
  ipcMain.handle(IPC.chooseProject, async () => {
    const result = await dialog.showOpenDialog({
      title: "Choose a project folder",
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.handle(IPC.chooseFiles, async () => {
    const result = await dialog.showOpenDialog({ title: "Attach files", properties: ["openFile", "multiSelections"] });
    return result.canceled ? [] : result.filePaths;
  });
}
