/** The bridge between the window and the main process, exposed by the preload as `window.rendr`. */

import type { GpuStatus } from "@rendr/core";

export type { GpuStatus };

export type ProviderId = "claude" | "codex";

export interface ModelOption {
  id: string;
  label: string;
  isDefault?: boolean;
  /** Reasoning effort levels the model takes, lowest first, e.g. ["low", "medium", "high"]. Empty if none. */
  efforts: string[];
  /** The level the agent uses when none is chosen, if the agent says. */
  defaultEffort?: string;
  /** The model can run in auto mode. */
  autoMode?: boolean;
}

/**
 * Who approves the agent's commands and file changes. "ask": the user, on an approval card. "auto": the agent's
 * own reviewer: Claude's auto mode, which asks the user when it can't decide, or Codex's auto review, which
 * decides alone. Starting the GPU machine asks the user either way (Codex can't start it).
 */
export type ApprovalMode = "ask" | "auto";

/** A sign-in rendr runs an agent with: the agent's usual one, or one kept in a folder of its own. */
export interface AgentAccount {
  /** "claude" and "codex" are the agents' usual sign-ins. */
  id: string;
  provider: ProviderId;
  name: string;
  /**
   * The account's own folder (Claude's CLAUDE_CONFIG_DIR, Codex's CODEX_HOME); absent for the usual sign-in.
   * A Codex account's folder shares everything in ~/.codex but its sign-in, so chats can move between Codex accounts.
   */
  dir?: string;
}

export interface AccountStatus {
  account: AgentAccount;
  status: ProviderStatus;
  /** What to run in Terminal to sign this account in. */
  signIn: string;
}

/** One of a plan's usage limits, e.g. the 5-hour or the weekly one. */
export interface UsageWindow {
  label: string;
  /** 0–100. */
  usedPercent: number;
  /** When it resets, in ms since 1970. */
  resetsAt?: number;
}

/** The signed-in plan's usage limits, as the agent reports them. */
export interface UsageLimits {
  /** e.g. "Team". */
  plan?: string;
  windows: UsageWindow[];
}

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  /** The account this status is for. Each account is listed on its own, with its own models. */
  accountId: string;
  accountName: string;
  ready: boolean;
  /** Signed-in account, e.g. "you@example.com · Max". */
  account?: string;
  models: ModelOption[];
  /** Why the provider can't be used, with what to do about it. */
  problem?: string;
}

/** What a tool call did, for the line that sums up a run of them ("Ran 2 commands and read 3 files"). */
export type ToolCategory = "command" | "read" | "edit" | "search" | "web" | "agent" | "image" | "todo" | "tool";

/** One row in a chat thread. Both providers' events are converted into these. */
export type ChatItem =
  /** `files`: the attachments' copies, relative to the project folder. */
  | { kind: "user"; id: string; text: string; files?: string[] }
  | { kind: "assistant"; id: string; text: string; streaming: boolean }
  | { kind: "reasoning"; id: string; text: string; streaming: boolean }
  | {
      kind: "tool";
      id: string;
      title: string;
      /** Absent in chats saved before tools had one. */
      category?: ToolCategory;
      /** An image the step looked at or made, by absolute path; the thread shows it. */
      image?: string;
      detail?: string;
      output?: string;
      status: "running" | "done" | "failed";
    }
  | {
      kind: "approval";
      id: string;
      /** The question, e.g. "Run this command?" */
      title: string;
      /** What would run or change, shown as code. */
      detail?: string;
      /** Why the agent asks, in words. */
      reason?: string;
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
  /** The agent started. `agentSessionId` is its own id for the conversation, which reopens it later. */
  | { type: "session"; threadId: string; model: string; agentSessionId?: string }
  | { type: "turn-started"; threadId: string }
  /** The agent's background work: the whole list, each time it changes. */
  | { type: "tasks"; threadId: string; tasks: BackgroundTask[] }
  | { type: "context"; threadId: string; context: ContextUsage }
  | { type: "turn-ended"; threadId: string; ok: boolean; usage?: TurnUsage };

/** A file sent with a message: one on disk, or one pasted, by its bytes. */
export type ChatAttachment = { path: string } | { name: string; data: Uint8Array };

export type ApprovalDecision = "allow" | "allowForSession" | "deny";

/** Work an agent left running in the background: a command, or a helper agent. */
export interface BackgroundTask {
  id: string;
  kind: "command" | "agent" | "other";
  title: string;
  status: "running" | "done" | "failed" | "stopped";
}

/** How full the conversation's context window is, as the agent counts it. */
export interface ContextUsage {
  /** 0–100 and up. */
  percent: number;
  usedTokens: number;
  windowTokens: number;
}

/** A file the chat made in its project, or a folder of `count` of them (a render's frames). */
export interface OutputFile {
  /** Relative to the project folder. */
  path: string;
  /** ms since 1970. */
  modifiedAt: number;
  count?: number;
}

export interface StartChatOptions {
  threadId: string;
  provider: ProviderId;
  model: string;
  /** One of the model's `efforts`; the agent's default when left out. */
  effort?: string;
  /** "ask" when left out. */
  approvals?: ApprovalMode;
  /** The account to run the agent with; the agent's usual sign-in when left out. */
  account?: string;
  cwd: string;
  /** Continue this agent conversation (an earlier `session` event's `agentSessionId`) instead of starting one. */
  resume?: string;
}

/** A chat as rendr keeps it between launches. */
export interface SavedChat {
  id: string;
  title: string;
  projectDir: string;
  provider: ProviderId;
  model: string;
  effort?: string;
  approvals?: ApprovalMode;
  account?: string;
  agentSessionId?: string;
  /** ms since 1970. */
  createdAt: number;
  items: ChatItem[];
}

/** The cloud GPU machine's status, or why it couldn't be read or changed (e.g. AWS sign-in expired). */
export type GpuResult = { ok: true; status: GpuStatus } | { ok: false; error: string };

export interface RendrApi {
  chooseProject(): Promise<string | null>;
  /** Files to attach to a message. */
  chooseFiles(): Promise<string[]>;
  /** Where a dropped file lives on disk, or "" if it isn't a file on disk. */
  pathForFile(file: File): string;
  chat: {
    /** Checked once per launch; `refresh` checks again, e.g. after signing in. */
    providers(refresh?: boolean): Promise<ProviderStatus[]>;
    start(options: StartChatOptions): Promise<void>;
    /** Attachments are copied into the project's uploads folder first. */
    send(threadId: string, text: string, attachments?: ChatAttachment[]): Promise<void>;
    setModel(threadId: string, model: string): Promise<void>;
    /** Applies from the next message. */
    setEffort(threadId: string, effort: string): Promise<void>;
    /** Claude: at once. Codex: from the next message. */
    setApprovals(threadId: string, mode: ApprovalMode): Promise<void>;
    /** The plan's usage limits, or null when the agent doesn't report them (e.g. signed in with an API key). */
    usage(provider: ProviderId, account?: string): Promise<UsageLimits | null>;
    interrupt(threadId: string): Promise<void>;
    respond(threadId: string, approvalId: string, decision: ApprovalDecision): Promise<void>;
    /** Stops one of the agent's background tasks. Claude only. */
    stopTask(threadId: string, taskId: string): Promise<void>;
    close(threadId: string): Promise<void>;
    /** Returns a function that removes the listener. */
    onEvent(listener: (event: ChatEvent) => void): () => void;
  };
  /** Each agent's accounts. Chats pick theirs in the model menu. */
  accounts: {
    /** `refresh` checks every account's sign-in again. */
    list(refresh?: boolean): Promise<AccountStatus[]>;
    /** Returns the new account; sign it in next. */
    add(provider: ProviderId, name: string): Promise<AgentAccount>;
    /** rendr forgets it; its folder, and the sign-in in it, stay where they are. */
    remove(id: string): Promise<void>;
    /** Codex only: opens ChatGPT's sign-in in the browser and resolves once it's done. */
    signIn(id: string): Promise<void>;
    cancelSignIn(id: string): Promise<void>;
  };
  /** Files the chat made in its project, for the right panel. */
  outputs: {
    /** Renders, images, audio and .blend files changed since `since` (ms since 1970), newest first. */
    list(projectDir: string, since: number): Promise<OutputFile[]>;
    /** Opens one in its app, or a folder in Finder. */
    open(projectDir: string, path: string): Promise<void>;
  };
  /** Chats kept between launches. */
  history: {
    list(): Promise<SavedChat[]>;
    save(chat: SavedChat): Promise<void>;
    delete(id: string): Promise<void>;
  };
  gpu: {
    status(): Promise<GpuResult>;
    /** Returns as soon as the machine is starting; poll `status` to see it run. */
    start(): Promise<GpuResult>;
    /** Returns as soon as the machine is stopping; poll `status` to see it stop. */
    stop(): Promise<GpuResult>;
  };
}

/** How the window shows an image an agent looked at or made: `${IMAGE_SCHEME}://local/<encoded absolute path>`. */
export const IMAGE_SCHEME = "rendr-image";

/** `version`: a new one loads the file afresh, as when the agent looks again at a picture it has redone. */
export function imageUrl(path: string, version: string): string {
  return `${IMAGE_SCHEME}://local/${encodeURIComponent(path)}?v=${encodeURIComponent(version)}`;
}

export const IPC = {
  chooseProject: "project:choose",
  chooseFiles: "project:choose-files",
  chatProviders: "chat:providers",
  chatStart: "chat:start",
  chatSend: "chat:send",
  chatSetModel: "chat:set-model",
  chatSetEffort: "chat:set-effort",
  chatSetApprovals: "chat:set-approvals",
  chatUsage: "chat:usage",
  chatInterrupt: "chat:interrupt",
  chatRespond: "chat:respond",
  chatStopTask: "chat:stop-task",
  chatClose: "chat:close",
  chatEvent: "chat:event",
  accountsList: "accounts:list",
  accountsAdd: "accounts:add",
  accountsRemove: "accounts:remove",
  accountsSignIn: "accounts:sign-in",
  accountsCancelSignIn: "accounts:cancel-sign-in",
  outputsList: "outputs:list",
  outputsOpen: "outputs:open",
  historyList: "history:list",
  historySave: "history:save",
  historyDelete: "history:delete",
  gpuStatus: "gpu:status",
  gpuStart: "gpu:start",
  gpuStop: "gpu:stop",
} as const;
