import { existsSync } from "node:fs";

/** How an agent starts rendr's MCP server (packages/mcp), which gives it check_scene and the GPU tools. */
export interface RendrToolServer {
  command: string;
  args: string[];
}

/**
 * Where each agent finds rendr's tools. `allowGpuStart` is false for agents rendr can't ask you about
 * before they start a machine that's billed by the hour. Returns undefined when the server isn't there.
 */
export type RendrTools = (options: { allowGpuStart: boolean }) => RendrToolServer | undefined;

/** rendr's tools that any agent may use without asking: they only read, or stop spending. */
export const TOOLS_WITHOUT_ASKING = [
  "rendr_guide",
  "production_status",
  "production_voices",
  "check_scene",
  "gpu_status",
  "gpu_stop",
  "project_status",
  "project_files",
  "project_cancel",
  "project_stop",
  "model_status",
  "model_cancel",
  "lora_status",
  "lora_cancel",
] as const;

/** Tools that consume paid resources and what their approval card asks. */
export const TOOLS_THAT_SPEND: Readonly<Record<string, string>> = {
  production_audio: "Send the narration or audio prompt to ElevenLabs using Rendr’s audio allowance?",
  gpu_start: "Start the GPU machine? It costs money while it runs.",
  model_run: "Start a GPU machine to run this model? It costs money while it runs.",
  lora_train: "Start a GPU machine to train this LoRA? It costs money while it runs.",
  project_init: "Create this project? Unless it starts from a .blend on this computer, it starts a GPU machine, which costs money while it's on.",
  project_exec: "Run this Blender script on the project's GPU machine? It costs money while it's on.",
  project_preview: "Render this preview on the project's GPU machine? It costs money while it's on.",
  project_render: "Render these frames on the project's GPU machine? It costs money while it's on.",
};

/** Runs the MCP server's TypeScript entry point with the user's Node, which runs TypeScript directly. */
export function rendrToolsAt(entry: string): RendrTools {
  return ({ allowGpuStart }) => {
    if (!existsSync(entry)) return undefined;
    return { command: "node", args: allowGpuStart ? [entry] : [entry, "--no-gpu-start"] };
  };
}
