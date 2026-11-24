import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { formatProjectRun, type CloudProjects } from "@rendr/core";

import { failure, text } from "./result.ts";

/** Long enough to catch a fast step, short enough that the client's own timeout doesn't win. */
const WAIT_MS = 90_000;

export interface ProjectToolOptions {
  /** Offer the tools that start a machine. Leave them off when the client can't ask the user first. */
  allowStart: boolean;
}

/**
 * The cloud project: one .blend. init, exec and preview start a CPU machine, so they cost money.
 * status and pull only read. `projects` is called per request, so a config change applies without a restart.
 */
export function registerProjectTools(server: McpServer, projects: () => CloudProjects, options: ProjectToolOptions): void {
  server.registerTool(
    "project_status",
    {
      title: "Check a cloud project",
      description:
        "Where a cloud project's latest run is, the Blender output if it has finished, and the storage key of its one " +
        ".blend. A finished preview is downloaded and the result includes its path. Free to call.",
      inputSchema: {
        projectId: z.string().describe("Project id from project_init, like p-20261118-100000-ab12"),
        runId: z.string().optional().describe("A run id. Omit to check the latest run"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ projectId, runId }) => {
      try {
        return text(formatProjectRun(await projects().follow(projectId, { runId, waitMs: 0 })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_pull",
    {
      title: "Download a cloud project's scene",
      description:
        "Download the project's one .blend to this computer, so it can be checked and rendered with rendr render. " +
        "The scene has no local copy until this. Free to call.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        path: z.string().describe("Where to write the .blend, as an absolute path"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ projectId, path }) => {
      try {
        await projects().pull(projectId, path);
        return text(`Downloaded the scene to ${path}`);
      } catch (error) {
        return failure(error);
      }
    },
  );

  if (!options.allowStart) return;

  server.registerTool(
    "project_init",
    {
      title: "Create a cloud project",
      description:
        "Create a cloud project with one .blend. A small CPU machine, booted from rendr's image, saves an empty scene " +
        "and switches itself off. It's billed by the hour while on (about $0.08/hour), so confirm with the user first. " +
        "Never run Blender on this computer. Returns the project id and, if the machine finished in time, that the scene is saved.",
      inputSchema: {
        name: z.string().optional().describe("Project name. Default: Untitled"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ name }) => {
      try {
        const cloud = projects();
        const started = await cloud.init(name);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: WAIT_MS })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_exec",
    {
      title: "Run Blender Python on the cloud project",
      description:
        "Run this bpy script in headless Blender on the project's .blend, on the CPU machine, then save the scene and " +
        "return what Blender printed. No add-ons. Confirm with the user first: it starts a machine billed by the hour. " +
        "Never run Blender on this computer.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        script: z.string().describe("Blender Python. bpy is available. The scene is saved after it returns"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, script }) => {
      try {
        const cloud = projects();
        const started = await cloud.exec(projectId, script);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: WAIT_MS })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_preview",
    {
      title: "Render one preview frame of the cloud project",
      description:
        "Render one frame of the project's .blend to a PNG on the CPU machine and return the path it was downloaded to. " +
        "The frame is Cycles on the CPU, at most 32 samples. The saved scene's engine is not changed, and EEVEE cannot " +
        "render on this machine. Refused while another run of the project is still going. Confirm with the user " +
        "first: it starts a machine billed by the hour.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        frame: z.number().int().optional().describe("Frame to render. Omit for the scene's current frame"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, frame }) => {
      try {
        const cloud = projects();
        const started = await cloud.preview(projectId, frame);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: WAIT_MS })));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
