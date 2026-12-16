import { constants } from "node:fs";
import { open } from "node:fs/promises";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { isAbsolute } from "node:path";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import {
  formatProjectCancel,
  formatProjectFiles,
  formatProjectRemoved,
  formatProjectRun,
  formatProjectStart,
  formatProjectStop,
  formatProjectUpload,
  MACHINES,
  waitLeft,
  type CloudProjects,
  type MachineType,
  type ProjectRun,
} from "@rendr/core";

import { BALANCE } from "./account.ts";
import { failure, text } from "./result.ts";

/** A finished preview may arrive on the original call or on a later status poll.
 * Keep the local path for clients without image support and for full-size renders. */
export async function projectResult(run: ProjectRun): Promise<CallToolResult> {
  const result = text(formatProjectRun(run));
  if (run.action !== "preview" || !run.done || !run.ok || !run.image) return result;
  const limit = 2 * 1024 * 1024;
  try {
    await using file = await open(run.image, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) return result;
    const data = Buffer.alloc(info.size);
    const { bytesRead } = await file.read(data);
    if (bytesRead === info.size && data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
      result.content.push({ type: "image", mimeType: "image/png", data: data.toString("base64") });
    }
  } catch {
    // The local file may have been moved after the download. Preserve the status report.
  }
  return result;
}

/** A GPU type the agent may name, for when AWS has none of the configured type free and the user picked another. */
const MACHINE_INPUT = z
  .enum(Object.keys(MACHINES) as [MachineType, ...MachineType[]])
  .optional()
  .describe("GPU type to use instead, only one the user picked from the list rendr gave when none were free. Omit otherwise");

/** Every step runs on the project's GPU machine, so each says what keeps it on and billed. */
const MACHINE =
  "It runs on the project's GPU machine (project_status shows its price). The first step starts it (a few minutes); it " +
  "stays on for the next steps and switches itself off after its idle minutes, or project_stop switches it off now. " +
  BALANCE +
  " If there are no machines of its type free, the error lists other GPU types: ask the user which to use, then call " +
  "again with `machine`.";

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
        return await projectResult(await projects().follow(projectId, { runId, waitMs: 0 }));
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

  server.registerTool(
    "project_upload",
    {
      title: "Upload files a cloud project's scene uses",
      description:
        "Upload a file, or a folder with everything in it, from this computer to the project, for scripts to link or " +
        "append: .blend files (characters, props, sets), textures, HDRIs. A project started from a .blend already has " +
        "the files that scene uses. Each file keeps its path relative to the folder (in `to` if given), and every step's " +
        "Blender finds it at that path relative to the scene's folder: link or append from //<path>. Hidden files, .blend1 " +
        "backups and the project's own scene are left out, and files the project already has, unchanged, aren't sent " +
        "again. A large upload stops before the call's time runs out and says what's left: call again with the same " +
        "arguments to send the rest. Starts no machine; ask the user before uploading their files.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        path: z.string().describe("The file or folder to upload, as an absolute path"),
        to: z.string().optional().describe("Folder to put the files in, relative to the scene's folder, like chars or ../assets. Omit for beside the scene"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ projectId, path, to }) => {
      const began = Date.now();
      try {
        if (!isAbsolute(path)) return failure(new Error(`"${path}" isn't an absolute path. Pass the full path of the file or folder to upload.`));
        return text(formatProjectUpload(await projects().upload(projectId, path, { into: to, waitMs: waitLeft(began) })));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_files",
    {
      title: "List a cloud project's uploaded files",
      description:
        "The files uploaded to the project (project_init from a .blend, project_upload), by their path from the top of " +
        "its files, with the scene's folder among them, so a script knows what it can link or append. Free to call.",
      inputSchema: { projectId: z.string().describe("Project id") },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ projectId }) => {
      try {
        return text(formatProjectFiles(await projects().files(projectId)));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "project_remove_files",
    {
      title: "Take files out of a cloud project",
      description:
        "Take uploaded files out of the project: each path, or everything in it if it's a folder, as project_files lists " +
        "them. They're deleted from storage, and the machine deletes its copies at its next step. Ask the user first.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        paths: z.array(z.string()).min(1).describe("Files or folders, as project_files lists them"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, paths }) => {
      try {
        return text(formatProjectRemoved(await projects().removeFiles(projectId, paths)));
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
        "finished in time, that the scene is saved. With projectId, makes the scene of a project whose init didn't save one. " +
        "With `from`, the scene is instead that .blend from this computer: rendr reads it with this computer's Blender " +
        "(headless, its scripts off) and uploads it and every file it uses, and no machine starts. If its upload doesn't " +
        "finish in time, call again with the projectId it gives and the same `from` to carry on.",
      inputSchema: {
        name: z.string().optional().describe("Project name. Default: Untitled"),
        projectId: z.string().optional().describe("An existing project with no scene, to make its scene again"),
        from: z.string().optional().describe("A .blend on this computer to start from, as an absolute path. Omit for an empty scene"),
        machine: MACHINE_INPUT,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ name, projectId, from, machine }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        let started: { projectId: string; runId: string };
        if (from !== undefined) {
          if (!isAbsolute(from)) return failure(new Error(`"${from}" isn't an absolute path. Pass the full path of the .blend.`));
          const start = await cloud.initFrom(from, { name, projectId, machine, waitMs: waitLeft(began) });
          if (!start.done) return text(formatProjectStart(start));
          started = { projectId: start.projectId, runId: start.runId };
        } else {
          started = await cloud.init(name, undefined, projectId, machine);
        }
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
        "printed. The project's uploaded files (project_upload) are beside the scene, at //<path>, and stay separate files; " +
        "other files the script loads (textures, HDRIs it downloaded) are packed into the saved scene. No add-ons. " +
        MACHINE +
        " Confirm with the user before the first step. Never run Blender on this computer.",
      inputSchema: {
        projectId: z.string().describe("Project id"),
        script: z.string().describe("Blender Python. bpy is available. The scene is saved after it returns"),
        machine: MACHINE_INPUT,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, script, machine }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        const started = await cloud.exec(projectId, script, undefined, machine);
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
        "samples), and return its local path plus an inline PNG up to 2 MiB. The saved scene isn't changed. Refused while another run of " +
        "the project is still going. " +
        MACHINE,
      inputSchema: {
        projectId: z.string().describe("Project id"),
        frame: z.number().int().optional().describe("Frame to render. Omit for the scene's current frame"),
        machine: MACHINE_INPUT,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, frame, machine }) => {
      const began = Date.now();
      try {
        const cloud = projects();
        const started = await cloud.preview(projectId, frame, undefined, machine);
        return await projectResult(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) }));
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
        machine: MACHINE_INPUT,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ projectId, start, end, machine }) => {
      const began = Date.now();
      try {
        if ((start === undefined) !== (end === undefined)) throw new Error("Pass both start and end, or neither for the scene's range.");
        const cloud = projects();
        const started = await cloud.render(projectId, start === undefined ? undefined : { start, end: end! }, undefined, machine);
        return text(formatProjectRun(await cloud.follow(started.projectId, { runId: started.runId, waitMs: waitLeft(began) })));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
