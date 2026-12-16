import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MAX_SHOTS, type Productions } from "@rendr/core";
import { failure, text } from "./result.ts";

const id = z.string().describe("prod-… id from production_start. Separate from a Blender project id.");
const evidence = {
  result: z.string().max(2048).describe("Measurements, checks and continuity for this checkpoint."),
  artifact: z.string().max(512).describe("Existing output path or project/run reference. Never include credentials."),
  shots: z.number().int().min(1).max(MAX_SHOTS).optional().describe("Required only for the storyboard."),
};
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
const read = { readOnlyHint: true, openWorldHint: true };

async function report(run: () => Promise<unknown>) {
  try {
    return text(JSON.stringify(await run()));
  } catch (error) {
    return failure(error);
  }
}

export function registerProductionTools(server: McpServer, productions: () => Productions): void {
  server.registerTool("production_start", {
    title: "Plan a sequential animation",
    description: "For an end-to-end animation, save the brief in the customer's rendr account. Handle director work yourself. Use one specialist per department, sequentially. Reuse the animation specialist across shots. These production records start no GPUs and grant no permission to spend.",
    inputSchema: {
      prompt: z.string().min(1).max(8192),
      humans: z.boolean().describe("Does the story need human characters?"),
      narration: z.boolean().describe("Does the story need a voiceover?"),
      sound: z.boolean().describe("Does it need effects, music or a sound mix?"),
    },
    annotations: write,
  }, (brief) => report(() => productions().start(brief)));

  server.registerTool("production_status", {
    title: "Resume or list animations",
    description: "Look up the active assignment, pending review and last approved handoff. Give stage for an earlier approved handoff. Omit both fields to list production ids.",
    inputSchema: { productionId: id.optional(), stage: z.string().optional() },
    annotations: read,
  }, ({ productionId, stage }) => report(async () => {
    if (productionId) return productions().status(productionId, stage);
    if (stage) throw new Error("Specify the production id for this stage.");
    return productions().list();
  }));

  server.registerTool("production_step", {
    title: "Direct one animation assignment",
    description: "Claim with the current revision and next.stage. Follow next.department. Use submit_group with the claim token and ordered evidence for all next.checkpoints. Single submit saves one checkpoint. Inspect every pendingCheckpoints artifact before approve. Revise can reopen an earlier stage and invalidates dependent approvals. Release a stranded claim only after the old worker stops. No action starts or stops a GPU.",
    inputSchema: {
      productionId: id,
      stage: z.string(),
      revision: z.number().int().nonnegative(),
      decision: z.discriminatedUnion("action", [
        z.strictObject({ action: z.literal("claim") }),
        z.strictObject({
          action: z.literal("submit"), claim: z.string(),
          ...evidence,
        }),
        z.strictObject({
          action: z.literal("submit_group"), claim: z.string(),
          handoffs: z.array(z.strictObject({ stage: z.string(), ...evidence })).min(1).max(3),
        }),
        z.strictObject({ action: z.literal("approve") }),
        z.strictObject({ action: z.literal("revise"), reason: z.string(), from: z.string().optional() }),
        z.strictObject({ action: z.literal("release"), reason: z.string() }),
      ]),
    },
    annotations: { ...write, destructiveHint: true },
  }, ({ decision, ...position }) => report(() => productions().change(position, decision)));
}
