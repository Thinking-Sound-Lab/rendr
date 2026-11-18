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
export const TOOLS_WITHOUT_ASKING = ["check_scene", "gpu_status", "gpu_stop"] as const;

/** Runs the MCP server's TypeScript entry point with the user's Node, which runs TypeScript directly. */
export function rendrToolsAt(entry: string): RendrTools {
  return ({ allowGpuStart }) => {
    if (!existsSync(entry)) return undefined;
    return { command: "node", args: allowGpuStart ? [entry] : [entry, "--no-gpu-start"] };
  };
}
