import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { formatGpuTask, type GpuTasks } from "@rendr/core";

import { failure, text } from "./result.ts";

const WAIT_MS = 90_000;

export interface TaskToolOptions {
  /** Offer the tools that start a GPU machine. Leave them off when the client can't ask the user first. */
  allowStart: boolean;
}

/**
 * Model runs and LoRA training on the GPU image. The image does not include the runner or the trainer yet:
 * the machine records the job and shuts down. Starting one still costs money.
 */
export function registerTaskTools(server: McpServer, tasks: () => GpuTasks, options: TaskToolOptions): void {
  const status = (kind: "model" | "lora", command: string) => {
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
  };
  status("model", "model_run");
  status("lora", "lora_train");
  if (!options.allowStart) return;

  server.registerTool(
    "model_run",
    {
      title: "Run an open source model on the GPU",
      description:
        "Record a model run and start a machine from rendr's GPU image. The image has no PyTorch and no model runner " +
        "yet (/opt/rendr/model-runner), so the machine reports that and shuts itself off. The boot still costs a few " +
        "minutes of GPU time: confirm with the user and tell them nothing will be generated.",
      inputSchema: {
        model: z.string().describe("Model id the runner would load"),
        prompt: z.string().describe("Prompt"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ model, prompt }) => {
      try {
        const gpu = tasks();
        const id = await gpu.startModel({ model, prompt });
        return text(formatGpuTask(await gpu.follow(id, { waitMs: WAIT_MS })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "lora_train",
    {
      title: "Start a LoRA training job on the GPU",
      description:
        "Record a LoRA train and start a machine from rendr's GPU image. The image has no PyTorch and no trainer yet " +
        "(/opt/rendr/lora-train), so the machine reports that and shuts itself off. The dataset is not uploaded. The " +
        "boot still costs a few minutes of GPU time: confirm with the user and tell them nothing will be trained.",
      inputSchema: {
        name: z.string().describe("Name for the LoRA"),
        data: z.string().describe("Local dataset folder or file, or an https address. It is not uploaded"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ name, data }) => {
      try {
        const gpu = tasks();
        const id = await gpu.startLora({ name, data });
        return text(formatGpuTask(await gpu.follow(id, { waitMs: WAIT_MS })));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
