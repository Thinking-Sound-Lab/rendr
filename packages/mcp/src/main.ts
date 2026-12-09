import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createGpu, loadConfig, RendrAccount } from "@rendr/core";

import { registerAccountTools } from "./tools/account.ts";
import { registerGpuTools } from "./tools/gpu.ts";
import { registerProjectTools } from "./tools/project.ts";
import { registerSceneTools } from "./tools/scene.ts";
import { registerTaskTools } from "./tools/tasks.ts";

const USAGE = `rendr MCP server (stdio)

Options
  --no-gpu-start   Leave out tools that start a machine, for clients that can't ask the user before an agent starts one
`;

if (process.argv.includes("--help")) {
  process.stdout.write(USAGE);
  process.exit(0);
}

const server = new McpServer({ name: "rendr", version: "0.0.0" });
const allowStart = !process.argv.includes("--no-gpu-start");
registerSceneTools(server);
registerAccountTools(server, () => new RendrAccount({ apiUrl: loadConfig().apiUrl, apiKey: process.env.RENDR_API_KEY, clientVersion: process.env.RENDR_VERSION }));
registerGpuTools(server, (machine) => createGpu(machine ? { ...loadConfig(), machine } : loadConfig()).service, { allowStart });
registerProjectTools(server, () => createGpu().projects, { allowStart });
registerTaskTools(server, () => createGpu().tasks, { allowStart });

await server.connect(new StdioServerTransport());
