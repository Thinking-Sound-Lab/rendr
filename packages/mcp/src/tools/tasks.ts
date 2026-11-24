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
 * Model runs and LoRA training on the GPU image. The machine runs the program, writes the result back to
 * the job, and shuts itself down. Starting one costs money, so the caller confirms with the user first.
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
        "Run a text-to-image model on a machine from rendr's GPU image. The image includes /opt/rendr/model-runner. " +
        "The machine writes output.png on the job and shuts itself off. This costs GPU time: confirm with the user " +
        "and tell them the hourly price before calling. A model that does not fit the GPU, or is not text-to-image, fails.",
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
        "Train a short LoRA on a machine from rendr's GPU image. The image includes /opt/rendr/lora-train. A local " +
        "dataset is uploaded to the job; an https address is fetched by the machine. The weights are written under " +
        "weights/ and the machine shuts itself off. This costs GPU time: confirm with the user and tell them the " +
        "hourly price before calling.",
      inputSchema: {
        name: z.string().describe("Name for the LoRA. Also the caption when an image has none"),
        data: z.string().describe("Local dataset folder or file (images, or a .zip of them), or an https address"),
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
