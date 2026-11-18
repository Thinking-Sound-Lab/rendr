import { checkSceneFile } from "@rendr/core";
import { dialog, ipcMain } from "electron";

import { IPC, type SceneCheckResult } from "../../shared/api.ts";

export function registerSceneIpc(): void {
  ipcMain.handle(IPC.chooseScene, async (_event, defaultPath?: string) => {
    const result = await dialog.showOpenDialog({
      title: "Choose a Blender scene",
      defaultPath,
      properties: ["openFile"],
      filters: [{ name: "Blender scenes", extensions: ["blend"] }],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle(IPC.checkScene, async (_event, path: string): Promise<SceneCheckResult> => {
    try {
      const result = await checkSceneFile(path);
      return { ok: true, summary: result.summary, readyToRender: result.readyToRender };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  });
}
