import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export function text(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }] };
}

/** Errors go back to the agent as text it can relay; rendr's messages already say what to do. */
export function failure(error: unknown): CallToolResult {
  return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
}
