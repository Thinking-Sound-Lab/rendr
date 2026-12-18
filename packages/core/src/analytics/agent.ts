/*
 * Which part of rendr is calling the GPU server, and which AI agent (if any) is driving it, sent as one header so the
 * server can count active customers by surface and agent. Best effort: an agent rendr doesn't recognise is "none".
 */

export const CLIENT_HEADER = "rendr-client";

/** The rendr command, the stdio MCP server, the desktop app, or the MCP server people connect to by URL. */
export type Surface = "cli" | "mcp" | "app" | "remote-mcp";

const SURFACES = new Set<Surface>(["cli", "mcp", "app", "remote-mcp"]);

/** Keeps a name short and safe to put in a header or an analytics property. */
export function cleanName(value: string | undefined): string | undefined {
  const name = value?.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return name || undefined;
}

/**
 * The agent running this process, from what agents put in their tools' environment. `RENDR_AGENT` wins: the stdio MCP
 * server sets it from the client's name when it connects.
 */
export function detectAgent(env: Record<string, string | undefined> = process.env): string {
  const named = cleanName(env.RENDR_AGENT);
  if (named) return named;
  if (env.CLAUDECODE === "1" || env.CLAUDE_CODE_ENTRYPOINT) return "claude-code";
  if (env.CODEX_SANDBOX || env.CODEX_SANDBOX_NETWORK_DISABLED || env.CODEX_THREAD_ID || env.CODEX_CI) return "codex";
  if (env.CURSOR_AGENT || env.CURSOR_TRACE_ID) return "cursor";
  if (env.GEMINI_CLI) return "gemini-cli";
  return "none";
}

/** The header's value: `<surface>; agent=<agent>`. `RENDR_SURFACE` names the surface; the rendr command is the default. */
export function clientHeader(env: Record<string, string | undefined> = process.env): string {
  const surface = SURFACES.has(env.RENDR_SURFACE as Surface) ? env.RENDR_SURFACE : "cli";
  return `${surface}; agent=${detectAgent(env)}`;
}

export interface ClientInfo {
  surface: Surface | "unknown";
  agent: string;
}

/** The header as the server reads it. Anything malformed reads as unknown, never an error. */
export function parseClient(header: string | null | undefined): ClientInfo {
  const match = header?.match(/^\s*([a-z-]+)\s*;\s*agent=([^;\s]+)\s*$/i);
  const surface = match?.[1]?.toLowerCase() as Surface | undefined;
  return {
    surface: surface && SURFACES.has(surface) ? surface : "unknown",
    agent: cleanName(match?.[2]) ?? "unknown",
  };
}
