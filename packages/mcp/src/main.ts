import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { z } from "zod";
import { failure, text } from "./tools/result.ts";
import { ANIMATION_RESOURCES, createGpu, loadConfig, readGuide, RendrAccount, SPECIALISTS } from "@rendr/core";

import { registerAudioTool } from "./tools/audio.ts";
import { registerAccountTools } from "./tools/account.ts";
import { registerGpuTools } from "./tools/gpu.ts";
import { registerProductionTools } from "./tools/production.ts";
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

const server = new McpServer({ name: "rendr", version: process.env.RENDR_VERSION ?? "0.0.0" }, {
  instructions: "Call rendr_guide with animation for a complete video, or gpu for a Blender asset, scene or render. Act as director. Reuse one specialist per department in order, art, animation, post-production. Ask before paid compute.",
});
server.registerTool("rendr_guide", {
  title: "Read a Rendr workflow",
  description: "Read the director or GPU workflow. With mode animation choose either a specialist department or one bundled reference or Python script. Returns text only.",
  inputSchema: {
    mode: z.enum(["animation", "gpu"]),
    department: z.enum(SPECIALISTS).optional(),
    resource: z.enum(ANIMATION_RESOURCES).optional(),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ mode, department, resource }) => {
  try {
    return text(readGuide(mode, department, resource));
  } catch (error) {
    return failure(error);
  }
});
const allowStart = !process.argv.includes("--no-gpu-start");
registerSceneTools(server);
registerAudioTool(server, () => createGpu().audio);
registerProductionTools(server, () => createGpu().productions);
registerAccountTools(server, () => new RendrAccount({ apiUrl: loadConfig().apiUrl, apiKey: process.env.RENDR_API_KEY, clientVersion: process.env.RENDR_VERSION }));
registerGpuTools(server, (machine) => createGpu(machine ? { ...loadConfig(), machine } : loadConfig()).service, { allowStart });
registerProjectTools(server, () => createGpu().projects, { allowStart });
registerTaskTools(server, () => createGpu().tasks, { allowStart });

await server.connect(new StdioServerTransport());
