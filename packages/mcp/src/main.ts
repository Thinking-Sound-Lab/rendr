import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createGpu } from "@rendr/core";

import { registerGpuTools } from "./tools/gpu.ts";
import { registerSceneTools } from "./tools/scene.ts";

const USAGE = `rendr MCP server (stdio)

Options
  --no-gpu-start   Leave out gpu_start, for clients that can't ask the user before an agent starts a paid machine
`;

if (process.argv.includes("--help")) {
  process.stdout.write(USAGE);
  process.exit(0);
}

const server = new McpServer({ name: "rendr", version: "0.0.0" });
registerSceneTools(server);
registerGpuTools(server, () => createGpu().service, { allowStart: !process.argv.includes("--no-gpu-start") });

await server.connect(new StdioServerTransport());
