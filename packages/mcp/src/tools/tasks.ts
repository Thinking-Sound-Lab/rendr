import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { formatGpuTask, formatGpuTaskCancel, GPU_TASKS_ON_IMAGE, type GpuTasks } from "@rendr/core";

import { failure, text } from "./result.ts";

const WAIT_MS = 90_000;

/** What's left of a tool call's wait, counted from when the call began, so starting the machine comes out of it. */
function waitLeft(began: number): number {
  return Math.max(0, WAIT_MS - (Date.now() - began));
}

export interface TaskToolOptions {
  /** Offer the tools that start a GPU machine. Leave them off when the client can't ask the user first. */
  allowStart: boolean;
}

/**
 * Model runs and LoRA training on the GPU image. The tools that start one are offered only once the image has
 * the program to run (GPU_TASKS_ON_IMAGE); today it has neither, so agents get only status and cancel.
 */
export function registerTaskTools(server: McpServer, tasks: () => GpuTasks, options: TaskToolOptions): void {
  for (const [kind, command] of [["model", "model_run"], ["lora", "lora_train"]] as const) {
    server.registerTool(
      `${kind}_status`,
      {
        title: `Check a ${kind} job`,
        description: `Whether a ${kind} job has finished, and why it failed if it did. Free to call.`,
        inputSchema: { id: z.string().describe(`Job id from ${command}`) },
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ id }) => {
        try {
          return text(formatGpuTask(await tasks().follow(id, { waitMs: 0 })));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      `${kind}_cancel`,
      {
        title: `Stop a ${kind} job`,
        description: `Stop a ${kind} job: delete its GPU machine and mark the job cancelled. Free, and it stops spending.`,
        inputSchema: { id: z.string().describe(`Job id from ${command}`) },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      },
      async ({ id }) => {
        try {
          return text(formatGpuTaskCancel(await tasks().cancel(id)));
        } catch (error) {
          return failure(error);
        }
      },
    );
  }
  if (!options.allowStart) return;
  // The user's configured GPU, whose price the plan and gpu_status show.
  const rate = "the GPU machine's price, which gpu_status shows";

  if (GPU_TASKS_ON_IMAGE.includes("model")) {
    server.registerTool(
      "model_run",
      {
        title: "Run an open source model on the GPU",
        description:
          `Record a model run and start a GPU machine from rendr's image to run it. It's billed by the hour while on (${rate}), ` +
          "so confirm with the user first.",
        inputSchema: {
          model: z.string().describe("Model id the runner loads"),
          prompt: z.string().describe("Prompt"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      },
      async ({ model, prompt }) => {
        const began = Date.now();
        try {
          const gpu = tasks();
          const id = await gpu.startModel({ model, prompt });
          return text(formatGpuTask(await gpu.follow(id, { waitMs: waitLeft(began) })));
        } catch (error) {
          return failure(error);
        }
      },
    );
  }

  if (GPU_TASKS_ON_IMAGE.includes("lora")) {
    server.registerTool(
      "lora_train",
      {
        title: "Start a LoRA training job on the GPU",
        description:
          `Record a LoRA train and start a GPU machine from rendr's image to train it. The dataset is not uploaded. It's billed ` +
          `by the hour while on (${rate}), so confirm with the user first.`,
        inputSchema: {
          name: z.string().describe("Name for the LoRA"),
          data: z.string().describe("Local dataset folder or file, or an https address. It is not uploaded"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      },
      async ({ name, data }) => {
        const began = Date.now();
        try {
          const gpu = tasks();
          const id = await gpu.startLora({ name, data });
          return text(formatGpuTask(await gpu.follow(id, { waitMs: waitLeft(began) })));
        } catch (error) {
          return failure(error);
        }
      },
    );
  }
}
