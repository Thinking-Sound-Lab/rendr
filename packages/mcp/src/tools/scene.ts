import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { checkSceneFile } from "@rendr/core";

import { failure, text } from "./result.ts";

export function registerSceneTools(server: McpServer): void {
  server.registerTool(
    "check_scene",
    {
      title: "Check a Blender scene for cloud rendering",
      description:
        "Inspect a .blend file and list anything that would break a cloud GPU render: missing textures or fonts, " +
        "unbaked simulations, no camera, or a Blender version mismatch. Also gives a rough cost and time estimate. " +
        "Run this before rendering, and save the file in Blender first because unsaved changes aren't seen.",
      inputSchema: {
        path: z.string().describe("Absolute path to the .blend file"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ path }) => {
      try {
        return text((await checkSceneFile(path)).summary);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
