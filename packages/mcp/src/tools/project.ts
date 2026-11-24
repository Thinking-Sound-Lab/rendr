import { isAbsolute } from "node:path";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { formatProjectCancel, formatProjectRun, formatProjectStop, type CloudProjects } from "@rendr/core";

import { failure, text } from "./result.ts";

/** Long enough to catch a fast step, short enough that the client's own timeout doesn't win. */
const WAIT_MS = 90_000;

/** What's left of a tool call's wait, counted from when the call began, so starting the machine comes out of it. */
function waitLeft(began: number): number {
  return Math.max(0, WAIT_MS - (Date.now() - began));
}

/** Every step runs on the project's GPU machine, so each says what keeps it on and billed. */
const MACHINE =
  "It runs on the project's GPU machine, billed by the hour while it's on (project_status shows the price). The first step " +
  "starts it (a few minutes); it stays on for the next steps and switches itself off after its idle minutes, or project_stop " +
  "switches it off now.";

export interface ProjectToolOptions {
  /** Offer the tools that start a machine. Leave them off when the client can't ask the user first. */
  allowStart: boolean;
}

/**
 * The cloud project: one .blend on one GPU machine. init, exec, preview and render start or use that machine, so
 * they cost money. status and pull only read; cancel and stop stop spending. `projects` is called per request, so a
 * config change applies without a restart.
 */
export function registerProjectTools(server: McpServer, projects: () => CloudProjects, options: ProjectToolOptions): void {
  server.registerTool(
    "project_status",
    {
      title: "Check a cloud project",
      description:
        "Where a cloud project's latest run is, the Blender output if it has finished, the storage key of its one .blend, " +
        "and whether its GPU machine is on. A finished preview, and a render's frames or video, are downloaded into " +
        "~/.rendr/projects/<id>/ and the result says where. Free to call.",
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
    "project_cancel",
    {
      title: "Stop a cloud project's run",
      description:
        "Stop the project's latest run (or runId), so the project is free for its next step: a script that hangs, or a " +
        "render that's no longer wanted. The GPU machine stays on for the next step. The scene stays as the last finished " +
        "step saved it. Free.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        runId: z.string().optional().describe("A run id. Omit to stop the latest run"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ projectId, runId }) => {
      try {
        return text(formatProjectCancel(await projects().cancel(projectId, runId)));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_stop",
    {
      title: "Switch a cloud project's GPU machine off",
      description:
        "Switch the project's GPU machine off now, cancelling a run that's still going. Call it when you're done with the " +
        "project for a while: the machine is billed while it's on. The scene is kept, and the next step starts a new machine. Free.",
      inputSchema: { projectId: z.string().describe("Project id") },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ projectId }) => {
      try {
        return text(formatProjectStop(await projects().stop(projectId)));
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
        "The scene has no local copy until this. It writes the file at path, replacing one that's there. Free to call.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        path: z.string().describe("Where to write the .blend, as an absolute path"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    async ({ projectId, path }) => {
      try {
        // Relative to what? This server's folder, not the agent's project, so it isn't guessed.
        if (!isAbsolute(path)) return failure(new Error(`"${path}" isn't an absolute path. Pass the full path to write the .blend to.`));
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
        "Create a cloud project with one .blend: its GPU machine saves an empty scene. " +
        MACHINE +
        " Confirm with the user first. Never run Blender on this computer. Returns the project id and, if the machine " +
        "finished in time, that the scene is saved. With projectId, makes the scene of a project whose init didn't save one.",
      inputSchema: {
        name: z.string().optional().describe("Project name. Default: Untitled"),
        projectId: z.string().optional().describe("An existing project with no scene, to make its scene again"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ name, projectId }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        const started = await cloud.init(name, undefined, projectId);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) })));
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
        "Run this bpy script in headless Blender on the project's .blend, then save the scene and return what Blender " +
        "printed. Files the script loads (textures, HDRIs) are packed into the saved scene. No add-ons. " +
        MACHINE +
        " Confirm with the user before the first step. Never run Blender on this computer.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        script: z.string().describe("Blender Python. bpy is available. The scene is saved after it returns"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, script }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        const started = await cloud.exec(projectId, script);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) })));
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
        "Render one frame of the project's .blend to a PNG on the GPU, with the scene's own engine (Cycles at most 128 " +
        "samples), and return the path it was downloaded to. The saved scene isn't changed. Refused while another run of " +
        "the project is still going. " +
        MACHINE,
      inputSchema: {
        projectId: z.string().describe("Project id"),
        frame: z.number().int().optional().describe("Frame to render. Omit for the scene's current frame"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, frame }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        const started = await cloud.preview(projectId, frame);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_render",
    {
      title: "Render the cloud project's frames on its GPU machine",
      description:
        "Render the project's frames (the scene's range, or start to end) on the GPU, with the scene's own engine and " +
        "settings. Frames upload as they're written; a scene that saves a video gets its video made from them. Follow with " +
        "project_status, which downloads them. " +
        MACHINE +
        " Confirm with the user first, with a few frames rendered to see how long one takes.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        start: z.number().int().optional().describe("First frame. Omit, with end, for the scene's range"),
        end: z.number().int().optional().describe("Last frame"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, start, end }) => {
      const began = Date.now();
      try {
        if ((start === undefined) !== (end === undefined)) throw new Error("Pass both start and end, or neither for the scene's range.");
        const cloud = projects();
        const started = await cloud.render(projectId, start === undefined ? undefined : { start, end: end! });
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) })));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
