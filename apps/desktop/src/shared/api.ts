/** The bridge between the window and the main process, exposed by the preload as `window.rendr`. */

import type { GpuStatus } from "@rendr/core";

export type { GpuStatus };

export type ProviderId = "claude" | "codex";

export interface ModelOption {
  id: string;
  label: string;
  isDefault?: boolean;
}

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  ready: boolean;
  /** Signed-in account, e.g. "you@example.com · Max". */
  account?: string;
  models: ModelOption[];
  /** Why the provider can't be used, with what to do about it. */
  problem?: string;
}

/** One row in a chat thread. Both providers' events are converted into these. */
export type ChatItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string; streaming: boolean }
  | { kind: "reasoning"; id: string; text: string; streaming: boolean }
  | {
      kind: "tool";
      id: string;
      title: string;
      detail?: string;
      output?: string;
      status: "running" | "done" | "failed";
    }
  | {
      kind: "approval";
      id: string;
      title: string;
      detail?: string;
      status: "pending" | "approved" | "denied";
    }
  | { kind: "error"; id: string; message: string };

export interface TurnUsage {
  inputTokens?: number;
  outputTokens?: number;
  contextWindow?: number;
  costUsd?: number;
}

export type ChatEvent =
  /** Insert the item, or replace the item with the same id. */
  | { type: "item"; threadId: string; item: ChatItem }
  /** Append streamed text to an assistant or reasoning item. */
  | { type: "delta"; threadId: string; itemId: string; delta: string }
  | { type: "session"; threadId: string; model: string }
  | { type: "turn-started"; threadId: string }
  | { type: "turn-ended"; threadId: string; ok: boolean; usage?: TurnUsage };

export type ApprovalDecision = "allow" | "allowForSession" | "deny";

export interface StartChatOptions {
  threadId: string;
  provider: ProviderId;
  model: string;
  cwd: string;
}

export type SceneCheckResult =
  | { ok: true; summary: string; readyToRender: boolean }
  | { ok: false; error: string };

/** The cloud GPU machine's status, or why it couldn't be read or changed (e.g. AWS sign-in expired). */
export type GpuResult = { ok: true; status: GpuStatus } | { ok: false; error: string };

export interface RendrApi {
  chooseProject(): Promise<string | null>;
  chooseScene(defaultPath?: string): Promise<string | null>;
  checkScene(path: string): Promise<SceneCheckResult>;
  chat: {
    providers(): Promise<ProviderStatus[]>;
    start(options: StartChatOptions): Promise<void>;
    send(threadId: string, text: string): Promise<void>;
    setModel(threadId: string, model: string): Promise<void>;
    interrupt(threadId: string): Promise<void>;
    respond(threadId: string, approvalId: string, decision: ApprovalDecision): Promise<void>;
    close(threadId: string): Promise<void>;
    /** Returns a function that removes the listener. */
    onEvent(listener: (event: ChatEvent) => void): () => void;
  };
  gpu: {
    status(): Promise<GpuResult>;
    /** Returns as soon as the machine is starting; poll `status` to see it run. */
    start(): Promise<GpuResult>;
    /** Returns as soon as the machine is stopping; poll `status` to see it stop. */
    stop(): Promise<GpuResult>;
  };
}

export const IPC = {
  chooseProject: "project:choose",
  chooseScene: "scene:choose",
  checkScene: "scene:check",
  chatProviders: "chat:providers",
  chatStart: "chat:start",
  chatSend: "chat:send",
  chatSetModel: "chat:set-model",
  chatInterrupt: "chat:interrupt",
  chatRespond: "chat:respond",
  chatClose: "chat:close",
  chatEvent: "chat:event",
  gpuStatus: "gpu:status",
  gpuStart: "gpu:start",
  gpuStop: "gpu:stop",
} as const;
