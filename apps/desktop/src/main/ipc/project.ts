import { existsSync, statSync } from "node:fs";
import { isAbsolute, resolve, sep } from "node:path";

import { dialog, ipcMain, shell } from "electron";

import { IPC } from "../../shared/api.ts";
import { listOutputs } from "../outputs.ts";

function isProjectDir(value: unknown): value is string {
  return typeof value === "string" && isAbsolute(value) && existsSync(value) && statSync(value).isDirectory();
}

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
  ipcMain.handle(IPC.outputsList, (_event, dir: unknown, since: unknown) => {
    if (!isProjectDir(dir) || typeof since !== "number") throw new Error("Invalid project");
    return listOutputs(dir, since);
  });
  // Only something inside the project, as listed above.
  ipcMain.handle(IPC.outputsOpen, async (_event, dir: unknown, path: unknown) => {
    if (!isProjectDir(dir) || typeof path !== "string") throw new Error("Invalid file");
    const full = resolve(dir, path);
    if (!full.startsWith(resolve(dir) + sep) || !existsSync(full)) throw new Error("That file isn't in the project anymore.");
    const problem = await shell.openPath(full);
    if (problem) throw new Error(problem);
  });
}
