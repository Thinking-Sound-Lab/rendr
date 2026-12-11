import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { z } from "zod";

import { formatGpuStatus, MACHINES, type GpuService, type GpuStatus, type MachineType } from "@rendr/core";

import { BALANCE } from "./account.ts";
import { failure, text } from "./result.ts";

export interface GpuToolOptions {
  /**
   * Offer gpu_start. Leave it off for clients that can't ask the user before an agent switches on a
   * machine that's billed by the hour.
   */
  allowStart: boolean;
}

/** MCP tools waiting longer than this risk the client's own timeout, so long waits return "starting". */
const START_WAIT_MS = 90_000;

/**
 * Agents can check, start and stop the GPU machine. Creating and deleting it stays with people, through
 * the CLI or the app. `gpu` is called for each request, so config changes apply without a restart.
 */
export function registerGpuTools(server: McpServer, gpu: (machine?: MachineType) => GpuService, options: GpuToolOptions): void {
  const run = async (action: (service: GpuService) => Promise<GpuStatus>, machine?: MachineType) => {
    try {
      return text(formatGpuStatus(await action(gpu(machine))));
    } catch (error) {
      return failure(error);
    }
  };

  server.registerTool(
    "gpu_status",
    {
      title: "Check the cloud GPU machine",
      description: "Whether rendr's cloud GPU machine is on, how long it has been on and what this run has cost. Free to call.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    () => run((service) => service.status()),
  );

  if (options.allowStart) {
    server.registerTool(
      "gpu_start",
      {
        title: "Switch the cloud GPU machine on",
        description:
          "Start a cloud GPU machine for the user so scenes can render there. Start it only when there's rendering to " +
          "do, and call gpu_stop as soon as that's done (gpu_status shows the price). " +
          BALANCE +
          " It also switches itself off after a few minutes without a render. Takes a few minutes. If none of its type " +
          "are free, the error lists other GPU types: ask the user which to use, then call again with `machine`.",
        inputSchema: {
          machine: z
            .enum(Object.keys(MACHINES) as [MachineType, ...MachineType[]])
            .optional()
            .describe("GPU type to start instead, only one the user picked from the list rendr gave when none were free"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      },
      ({ machine }) => run((service) => service.start({ waitMs: START_WAIT_MS }), machine),
    );
  }

  server.registerTool(
    "gpu_stop",
    {
      title: "Switch the cloud GPU machine off",
      description:
        "Switch rendr's cloud GPU machine off, which deletes it until the next start. Call this as soon as rendering " +
        "is finished: it's billed while on. Safe to call when it's already off.",
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    () => run((service) => service.stop()),
  );
}
