import type { GpuService, GpuStatus } from "@rendr/core";
import { ipcMain } from "electron";

import { IPC, type GpuResult } from "../../shared/api.ts";

/**
 * Start and stop return as soon as the machine is changing state; the window polls the status to follow
 * it. `gpu` is called for each request, so edits to ~/.rendr/config.json apply without a restart.
 */
export function registerGpuIpc(gpu: () => GpuService): void {
  const handle = async (action: (service: GpuService) => Promise<GpuStatus>): Promise<GpuResult> => {
    try {
      return { ok: true, status: await action(gpu()) };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  };

  ipcMain.handle(IPC.gpuStatus, () => handle((service) => service.status()));
  ipcMain.handle(IPC.gpuStart, () => handle((service) => service.start({ waitMs: 0 })));
  ipcMain.handle(IPC.gpuStop, () => handle((service) => service.stop({ waitMs: 0 })));
}
