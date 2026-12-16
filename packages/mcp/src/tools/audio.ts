import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { AUDIO_KINDS, audioRequest, type ProductionAudio } from "@rendr/core";
import { failure, text } from "./result.ts";

export function registerAudioTool(server: McpServer, audio: () => Pick<ProductionAudio, "generate" | "voices">): void {
  server.registerTool("production_voices", {
    title: "List available Rendr narrators",
    description: "Read narrator styles, ElevenLabs profiles and the default without spending credits. Honor voice requests first. Prefer jeremy for rhythmic shorts.",
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    try {
      return text(JSON.stringify(await audio().voices()));
    } catch (error) {
      return failure(error);
    }
  });
  server.registerTool("production_audio", {
    title: "Generate audio with Rendr's ElevenLabs account",
    description: "Send only the requested narration or sound prompt to ElevenLabs through Rendr. Each new clip is charged to the user's credits or prepaid balance at the rates in account_status, so get their approval first. Never ask for provider credentials. Use narration during claimed planning, effect or instrumental music during claimed sound. Returns a local MP3 and, for narration, the requested profile and words.json path. No GPU starts.",
    inputSchema: {
      productionId: z.string(),
      kind: z.enum(AUDIO_KINDS),
      text: z.string().min(1).max(2000).describe("Spoken words with pauses and paragraph breaks preserved, or an effect or music prompt of up to 450 characters."),
      voice: z.string().optional().describe("Narration only. Use a style from production_voices and keep it consistent across takes. Omit for the default."),
      seconds: z.number().optional().describe("Omit for narration. Required for effect (0.5–30) and music (3–60)."),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async (input) => {
    try {
      return text(JSON.stringify(await audio().generate(audioRequest(input))));
    } catch (error) {
      return failure(error);
    }
  });
}
