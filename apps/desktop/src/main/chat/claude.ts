import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { basename } from "node:path";

import {
  query,
  type CanUseTool,
  type EffortLevel,
  type PermissionResult,
  type PermissionUpdate,
  type Query,
  type SDKAssistantMessage,
  type SDKMessage,
  type SDKPartialAssistantMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { Toolbox } from "@rendr/core";

import type {
  AgentAccount,
  ApprovalDecision,
  ApprovalMode,
  BackgroundTask,
  ChatItem,
  StartChatOptions,
  ToolCategory,
  UsageLimits,
} from "../../shared/api.ts";
import { isImagePath } from "../viewed-images.ts";
import { prepareClaudeConfig, signInCommand } from "./accounts.ts";
import {
  AsyncQueue,
  clip,
  errorMessage,
  firstLine,
  planName,
  usageWindow,
  withTimeout,
  type AgentStatus,
  type ChatProvider,
  type ChatSession,
  type Emit,
} from "./provider.ts";
import { RENDR_INSTRUCTIONS } from "./instructions.ts";
import { imageData, withFiles, type Upload } from "./uploads.ts";
import { TOOLS_THAT_SPEND, TOOLS_WITHOUT_ASKING, type RendrTools } from "./rendr-tools.ts";

type StreamEvent = SDKPartialAssistantMessage["event"];
type ContentBlockParam = Exclude<SDKUserMessage["message"]["content"], string>[number];
type ImageMediaType = Extract<Extract<ContentBlockParam, { type: "image" }>["source"], { type: "base64" }>["media_type"];
type ToolItem = Extract<ChatItem, { kind: "tool" }>;
type ApprovalItem = Extract<ChatItem, { kind: "approval" }>;

/**
 * Variables that identify a parent Claude Code session. They're present when rendr itself is started
 * from Claude Code, and the agent would wrongly think it runs inside that session.
 * Configuration variables (such as CLAUDE_CODE_USE_BEDROCK) are kept.
 */
const PARENT_SESSION_VARS = [
  "CLAUDECODE",
  "CLAUDE_CODE_ENTRYPOINT",
  "CLAUDE_CODE_SESSION_ID",
  "CLAUDE_CODE_CHILD_SESSION",
  "CLAUDE_CODE_SESSION_ATTENDED",
  "CLAUDE_CODE_MESSAGING_SOCKET",
  "CLAUDE_CODE_MESSAGING_TOKEN",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_PID",
  "CLAUDE_EFFORT",
  "ELECTRON_RUN_AS_NODE",
];

/** The environment Claude runs in, signed in as `account`: an added account's sign-in is in its own folder. */
function agentEnv(account: AgentAccount): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "rendr/0.0.0" };
  for (const name of PARENT_SESSION_VARS) delete env[name];
  if (account.dir) env.CLAUDE_CONFIG_DIR = account.dir;
  return env;
}

const PROVIDER_NAMES: Record<string, string> = {
  bedrock: "Amazon Bedrock",
  vertex: "Google Vertex AI",
  foundry: "Microsoft Foundry",
  anthropicAws: "Claude Platform on AWS",
  anthropicGoogleCloud: "Claude on Google Cloud",
  mantle: "Amazon Bedrock",
  gateway: "a gateway",
};

/** Claude's kinds of background work: background commands and monitors, and helper agents. */
const TASK_KINDS: Record<string, BackgroundTask["kind"]> = {
  local_bash: "command",
  local_agent: "agent",
  remote_agent: "agent",
  in_process_teammate: "agent",
  local_workflow: "agent",
};
const TASK_ENDINGS: Record<string, BackgroundTask["status"]> = { completed: "done", failed: "failed", stopped: "stopped", killed: "stopped" };
/** Finished background tasks stay listed, up to this many, so you see how they ended. */
const KEEP_FINISHED_TASKS = 8;

/** Long enough for gpu_start, which waits up to 90 s for the machine to boot. */
const RENDR_TOOL_TIMEOUT_MS = 150_000;

export class ClaudeProvider implements ChatProvider {
  readonly id = "claude";
  #tools: RendrTools;
  #toolbox: Promise<Toolbox | undefined>;

  #account: AgentAccount;

  constructor(tools: RendrTools, toolbox: Promise<Toolbox | undefined>, account: AgentAccount) {
    this.#tools = tools;
    this.#toolbox = toolbox;
    this.#account = account;
    // Accounts added before Claude accounts shared their conversations get the link now.
    if (account.dir) {
      try {
        prepareClaudeConfig(account.dir);
      } catch (error) {
        console.warn(`Claude account ${account.name} doesn't share its conversations: ${errorMessage(error)}`);
      }
    }
  }

  /** Starts Claude without sending anything, to read the account and model list. */
  async status(): Promise<AgentStatus> {
    const base = { id: this.id, label: "Claude" } as const;
    const prompt = new AsyncQueue<SDKUserMessage>();
    const probe = query({ prompt, options: { cwd: homedir(), env: agentEnv(this.#account) } });
    try {
      const [account, models] = await withTimeout(
        Promise.all([probe.accountInfo(), probe.supportedModels()]),
        30_000,
        "Starting Claude",
      );
      const viaProvider = account.apiProvider && account.apiProvider !== "firstParty";
      const signedIn =
        viaProvider ||
        Boolean(account.email) ||
        (account.tokenSource ?? "none") !== "none" ||
        (account.apiKeySource ?? "none") !== "none";
      if (!signedIn) {
        return { ...base, ready: false, models: [], problem: `Run \`${signInCommand(this.#account)}\` in Terminal, then choose Check again.` };
      }
      const accountLabel = viaProvider
        ? `via ${PROVIDER_NAMES[account.apiProvider!] ?? account.apiProvider}`
        : [account.email, account.subscriptionType].filter(Boolean).join(" · ");
      return {
        ...base,
        ready: true,
        account: accountLabel,
        models: models.map((model) => ({
          id: model.value,
          label: model.displayName,
          isDefault: model.value === "default",
          efforts: model.supportsEffort ? (model.supportedEffortLevels ?? []) : [],
          autoMode: model.supportsAutoMode === true,
        })),
      };
    } catch (error) {
      return { ...base, ready: false, models: [], problem: `Claude didn't start: ${errorMessage(error)}` };
    } finally {
      prompt.close();
      probe.close();
    }
  }

  /**
   * The plan's 5-hour and weekly limits. The SDK marks this call experimental, so anything unexpected,
   * including the call going away, shows as no usage rather than an error.
   */
  async usage(): Promise<UsageLimits | null> {
    const prompt = new AsyncQueue<SDKUserMessage>();
    const probe = query({ prompt, options: { cwd: homedir(), env: agentEnv(this.#account) } });
    try {
      const answer = await withTimeout(
        probe.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }),
        30_000,
        "Reading Claude's usage",
      );
      const limits = answer.rate_limits;
      if (!answer.rate_limits_available || !limits) return null;
      const resets = (at: string | null | undefined) => (at ? Date.parse(at) : undefined);
      const windows = [
        ...usageWindow("5-hour limit", limits.five_hour?.utilization, resets(limits.five_hour?.resets_at)),
        ...usageWindow("Weekly · all models", limits.seven_day?.utilization, resets(limits.seven_day?.resets_at)),
        ...usageWindow("Weekly · Opus", limits.seven_day_opus?.utilization, resets(limits.seven_day_opus?.resets_at)),
        ...usageWindow("Weekly · Sonnet", limits.seven_day_sonnet?.utilization, resets(limits.seven_day_sonnet?.resets_at)),
        ...(limits.model_scoped ?? []).flatMap((scope) => usageWindow(`Weekly · ${scope.display_name}`, scope.utilization, resets(scope.resets_at))),
      ];
      return windows.length ? { plan: planName(answer.subscription_type), windows } : null;
    } catch {
      return null;
    } finally {
      prompt.close();
      probe.close();
    }
  }

  async start(options: StartChatOptions, emit: Emit): Promise<ChatSession> {
    const session = new ClaudeSession(options, emit, this.#tools, await this.#toolbox, agentEnv(this.#account));
    try {
      if (options.approvals === "auto") await session.setApprovals("auto");
    } catch (error) {
      session.close();
      throw error;
    }
    return session;
  }

  dispose(): void {}
}

class ClaudeSession implements ChatSession {
  #threadId: string;
  #emit: Emit;
  #input = new AsyncQueue<SDKUserMessage>();
  #query: Query;
  #approvals = new Map<string, { item: ApprovalItem; input: Record<string, unknown>; suggestions?: PermissionUpdate[]; resolve(result: PermissionResult): void }>();
  #tools = new Map<string, ToolItem>();
  /** Streamed text and thinking blocks that haven't finished yet, by item id. */
  #open = new Map<string, { kind: "assistant" | "reasoning"; text: string }>();
  /** Stream block index → item id, for the message being streamed. */
  #blockItems = new Map<number, string>();
  #messageId = "";
  #streamedMessages = new Set<string>();
  #hasRendrTools: boolean;
  /** Background work, by Claude's task id, in the order it started. */
  #tasks = new Map<string, BackgroundTask>();
  /** The list as last sent, since Claude repeats it unchanged. */
  #sentTasks = "[]";
  /**
   * Messages sent that Claude hasn't taken up yet, by uuid. A message sent while Claude works (a steer) joins
   * the reply under way at its next step, or waits to start the next reply if this one ends first; the chat
   * works until Claude has taken up every message.
   */
  #waiting = new Set<string>();
  /** Claude says when it takes up each message; with one that doesn't, any result ends the reply. */
  #reportsCommands = false;

  constructor(
    { threadId, model, effort, cwd, resume }: StartChatOptions,
    emit: Emit,
    tools: RendrTools,
    toolbox: Toolbox | undefined,
    env: Record<string, string | undefined>,
  ) {
    this.#threadId = threadId;
    this.#emit = emit;
    // Claude asks through rendr's approval cards, so it gets gpu_start too; that one always asks.
    const rendr = tools({ allowGpuStart: true });
    this.#hasRendrTools = Boolean(rendr);
    // Auto mode, when chosen, comes on with setApprovals once gpu_start is sure to keep asking.
    this.#query = query({
      prompt: this.#input,
      options: {
        cwd,
        model: model === "default" ? undefined : model,
        includePartialMessages: true,
        permissionMode: "default",
        canUseTool: this.#canUseTool,
        settingSources: ["user", "project", "local"],
        systemPrompt: { type: "preset", preset: "claude_code", append: RENDR_INSTRUCTIONS },
        thinking: { type: "adaptive", display: "summarized" },
        effort: effort as EffortLevel | undefined,
        resume,
        // Questions come back as plain chat replies until rendr has a question UI.
        disallowedTools: ["AskUserQuestion"],
        mcpServers: rendr && { rendr: { type: "stdio", ...rendr, timeout: RENDR_TOOL_TIMEOUT_MS } },
        plugins: toolbox && [{ type: "local", path: toolbox.pluginDir }],
        allowedTools: rendr && TOOLS_WITHOUT_ASKING.map((name) => `mcp__rendr__${name}`),
        env,
      },
    });
    void this.#consume();
  }

  async send(text: string, uploads: Upload[]): Promise<void> {
    this.#emit({ type: "turn-started", threadId: this.#threadId });
    // Images go in as images Claude sees; every file is listed by path in the text.
    const message = withFiles(text, uploads);
    const images = uploads.filter((upload) => upload.mediaType);
    const content: ContentBlockParam[] | string = images.length
      ? [
          { type: "text", text: message },
          ...images.map((upload): ContentBlockParam => ({
            type: "image",
            source: { type: "base64", media_type: upload.mediaType as ImageMediaType, data: imageData(upload) },
          })),
        ]
      : message;
    const uuid = randomUUID();
    this.#waiting.add(uuid);
    // "next": at Claude's next step if it's working; "now" would cancel the tool calls under way.
    this.#input.push({ type: "user", message: { role: "user", content }, parent_tool_use_id: null, uuid, priority: "next" });
  }

  async setModel(model: string): Promise<void> {
    await this.#query.setModel(model === "default" ? undefined : model);
  }

  async setEffort(effort: string): Promise<void> {
    await this.#query.applyFlagSettings({ effortLevel: effort as EffortLevel });
  }

  async setApprovals(mode: ApprovalMode): Promise<void> {
    if (mode === "auto" && this.#hasRendrTools) {
      // Auto mode's reviewer lets gpu_start through without asking (checked), so rendr's tools keep their own
      // rules: the ones in TOOLS_WITHOUT_ASKING run, and gpu_start asks on an approval card.
      try {
        await this.#query.setMcpPermissionModeOverride("rendr", "default");
      } catch (error) {
        throw new Error(`Auto mode stays off: rendr couldn't make Claude ask before starting the GPU machine (${errorMessage(error)}).`);
      }
    }
    await this.#query.setPermissionMode(mode === "auto" ? "auto" : "default");
  }

  async interrupt(): Promise<void> {
    await this.#query.interrupt();
  }

  respond(approvalId: string, decision: ApprovalDecision): void {
    const pending = this.#approvals.get(approvalId);
    if (!pending) return;
    this.#approvals.delete(approvalId);
    this.#item({ ...pending.item, status: decision === "deny" ? "denied" : "approved" });
    if (decision === "deny") {
      pending.resolve({ behavior: "deny", message: "The user declined this action." });
      return;
    }
    pending.resolve({
      behavior: "allow",
      updatedInput: pending.input,
      // "For this chat" applies Claude's suggested rules to this session only, never to settings files.
      updatedPermissions:
        decision === "allowForSession"
          ? pending.suggestions?.map((update) => ({ ...update, destination: "session" as const }))
          : undefined,
    });
  }

  async stopTask(taskId: string): Promise<void> {
    await this.#query.stopTask(taskId);
  }

  close(): void {
    // Claude's background work ends with it.
    this.#setTasks((task) => (task.status === "running" ? { ...task, status: "stopped" } : task));
    for (const id of [...this.#approvals.keys()]) this.respond(id, "deny");
    this.#input.close();
    this.#query.close();
  }

  #item(item: ChatItem): void {
    this.#emit({ type: "item", threadId: this.#threadId, item });
  }

  #canUseTool: CanUseTool = (toolName, input, options) => {
    const id = randomUUID();
    const item: ApprovalItem = {
      kind: "approval",
      id,
      title: approvalTitle(toolName, input, options.title),
      detail: toolDetail(toolName, input),
      reason: options.decisionReason ?? options.description,
      status: "pending",
    };
    this.#item(item);
    return new Promise<PermissionResult>((resolve) => {
      this.#approvals.set(id, { item, input, suggestions: options.suggestions, resolve });
      options.signal.addEventListener("abort", () => this.respond(id, "deny"), { once: true });
    });
  };

  async #consume(): Promise<void> {
    try {
      for await (const message of this.#query) this.#handle(message);
    } catch (error) {
      this.#item({ kind: "error", id: randomUUID(), message: `Claude stopped: ${errorMessage(error)}` });
      this.#emit({ type: "turn-ended", threadId: this.#threadId, ok: false });
    }
  }

  #handle(message: SDKMessage): void {
    // Claude's word on each message sent: queued, started (its reply has begun), completed. Not in the SDK's
    // types yet, so read with care.
    const lifecycle = message as unknown as { type: string; command_uuid?: unknown; state?: unknown };
    if (lifecycle.type === "command_lifecycle") {
      this.#reportsCommands = true;
      if (typeof lifecycle.command_uuid === "string" && lifecycle.state !== "queued") this.#waiting.delete(lifecycle.command_uuid);
      return;
    }
    switch (message.type) {
      case "system":
        if (message.subtype === "init") {
          this.#emit({ type: "session", threadId: this.#threadId, model: message.model, agentSessionId: message.session_id });
        } else if (message.subtype === "background_tasks_changed") {
          this.#rosterChanged(message.tasks);
        } else if (message.subtype === "task_updated" && message.patch.status) {
          const status = TASK_ENDINGS[message.patch.status] ?? "running";
          this.#setTasks((task) => (task.id === message.task_id ? { ...task, status } : task));
        } else if (message.subtype === "task_notification") {
          const status = TASK_ENDINGS[message.status] ?? "done";
          this.#setTasks((task) => (task.id === message.task_id ? { ...task, status } : task));
        }
        return;
      case "stream_event":
        // Subagents stream too; rendr shows only the main conversation for now.
        if (message.parent_tool_use_id === null) this.#handleStream(message.event);
        return;
      case "assistant":
        if (message.parent_tool_use_id === null) this.#handleAssistant(message);
        return;
      case "user":
        if (message.parent_tool_use_id === null) this.#handleToolResults(message.message.content);
        return;
      case "result": {
        // An interrupted stream never sends its stop events.
        for (const id of [...this.#open.keys()]) this.#finish(id);
        if (message.subtype !== "success") {
          this.#item({ kind: "error", id: randomUUID(), message: message.errors.join("\n") || `Claude stopped (${message.subtype}).` });
        } else if (message.is_error) {
          this.#item({ kind: "error", id: randomUUID(), message: message.result });
        }
        // A steer Claude holds for its next reply keeps the chat working; a failed reply ends everything.
        if (message.subtype !== "success" || message.is_error || !this.#reportsCommands) this.#waiting.clear();
        if (this.#waiting.size > 0) return;
        const usage = message.usage;
        this.#emit({
          type: "turn-ended",
          threadId: this.#threadId,
          ok: !message.is_error,
          usage: {
            inputTokens: usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens,
            outputTokens: usage.output_tokens,
            costUsd: message.total_cost_usd,
          },
        });
        void this.#readContext();
        return;
      }
    }
  }

  /**
   * Claude lists the background work it has running each time that changes. Work that drops off the list without
   * saying how it ended is taken as done.
   */
  #rosterChanged(roster: Array<{ task_id: string; task_type: string; description: string; ambient?: boolean }>): void {
    const running = new Set<string>();
    for (const entry of roster) {
      // Claude's own upkeep, not work it was asked for.
      if (entry.ambient) continue;
      running.add(entry.task_id);
      const task = this.#tasks.get(entry.task_id);
      if (!task || task.status !== "running") {
        this.#tasks.set(entry.task_id, {
          id: entry.task_id,
          kind: TASK_KINDS[entry.task_type] ?? "other",
          title: entry.description || "Background task",
          status: "running",
        });
      }
    }
    this.#setTasks((task) => (task.status === "running" && !running.has(task.id) ? { ...task, status: "done" } : task));
  }

  /** Updates the background tasks and sends the list on, keeping only the latest finished ones. */
  #setTasks(update: (task: BackgroundTask) => BackgroundTask): void {
    const tasks = [...this.#tasks.values()].map(update);
    const finished = tasks.filter((task) => task.status !== "running");
    const dropped = new Set(finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED_TASKS)).map((task) => task.id));
    this.#tasks = new Map(tasks.filter((task) => !dropped.has(task.id)).map((task) => [task.id, task]));
    const list = [...this.#tasks.values()];
    if (JSON.stringify(list) === this.#sentTasks) return;
    this.#sentTasks = JSON.stringify(list);
    this.#emit({ type: "tasks", threadId: this.#threadId, tasks: list });
  }

  /** How full the conversation is, from the last reply's usage (no extra calls to the API). */
  async #readContext(): Promise<void> {
    try {
      const usage = await this.#query.getContextUsage({ detail: "summary" });
      this.#emit({
        type: "context",
        threadId: this.#threadId,
        context: { percent: usage.percentage, usedTokens: usage.totalTokens, windowTokens: usage.maxTokens },
      });
    } catch {
      // A Claude without this call shows no context row.
    }
  }

  /** Text and thinking stream from here; the complete assistant message only adds tool calls. */
  #handleStream(event: StreamEvent): void {
    switch (event.type) {
      case "message_start":
        this.#messageId = event.message.id;
        this.#blockItems.clear();
        return;
      case "content_block_start": {
        const block = event.content_block;
        if (block.type !== "text" && block.type !== "thinking") return;
        const id = `${this.#messageId}:${event.index}`;
        const kind = block.type === "text" ? "assistant" : "reasoning";
        const text = block.type === "text" ? block.text : block.thinking;
        this.#blockItems.set(event.index, id);
        this.#open.set(id, { kind, text });
        this.#streamedMessages.add(this.#messageId);
        this.#item({ kind, id, text, streaming: true });
        return;
      }
      case "content_block_delta": {
        const id = this.#blockItems.get(event.index);
        const block = id ? this.#open.get(id) : undefined;
        if (!id || !block) return;
        const delta =
          event.delta.type === "text_delta" ? event.delta.text : event.delta.type === "thinking_delta" ? event.delta.thinking : "";
        if (!delta) return;
        block.text += delta;
        this.#emit({ type: "delta", threadId: this.#threadId, itemId: id, delta });
        return;
      }
      case "content_block_stop": {
        const id = this.#blockItems.get(event.index);
        if (id) this.#finish(id);
        return;
      }
    }
  }

  #finish(id: string): void {
    const block = this.#open.get(id);
    if (!block) return;
    this.#open.delete(id);
    this.#item({ kind: block.kind, id, text: block.text, streaming: false });
  }

  #handleAssistant(message: SDKAssistantMessage): void {
    const messageId = message.message.id;
    message.message.content.forEach((block, index) => {
      if (block.type === "tool_use" || block.type === "server_tool_use" || block.type === "mcp_tool_use") {
        const input = (block.input ?? {}) as Record<string, unknown>;
        const name = block.type === "mcp_tool_use" ? `mcp__${block.server_name}__${block.name}` : block.name;
        // Claude looks at a picture by reading its file.
        const image = name === "Read" && isImagePath(text(input.file_path)) ? text(input.file_path) : undefined;
        const item: ToolItem = {
          kind: "tool",
          id: block.id,
          title: image ? `Viewed ${basename(image)}` : toolTitle(name, input),
          category: toolCategory(name),
          detail: toolDetail(name, input),
          status: "running",
          ...(image && { image }),
        };
        this.#tools.set(block.id, item);
        this.#item(item);
      } else if ((block.type === "text" || block.type === "thinking") && !this.#streamedMessages.has(messageId)) {
        // Only when this message never streamed (e.g. after a reconnect).
        const text = block.type === "text" ? block.text : block.thinking;
        this.#item({ kind: block.type === "text" ? "assistant" : "reasoning", id: `${messageId}:final:${index}`, text, streaming: false });
      }
    });
  }

  #handleToolResults(content: SDKUserMessage["message"]["content"]): void {
    if (typeof content === "string") return;
    for (const block of content) {
      if (block.type !== "tool_result") continue;
      const tool = this.#tools.get(block.tool_use_id);
      if (!tool) continue;
      const updated: ToolItem = { ...tool, output: clip(toolResultText(block.content)), status: block.is_error ? "failed" : "done" };
      this.#tools.set(tool.id, updated);
      this.#item(updated);
    }
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A short, readable line for a tool call, like the rows in the Claude apps. */
export function toolTitle(name: string, input: Record<string, unknown>): string {
  const file = text(input.file_path) || text(input.path) || text(input.notebook_path);
  switch (name) {
    case "Bash":
      return text(input.description) || `Ran ${firstLine(text(input.command))}`;
    case "Read":
      return `Read ${basename(file)}`;
    case "Write":
      return `Wrote ${basename(file)}`;
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return `Edited ${basename(file)}`;
    case "Glob":
    case "Grep":
      return `Searched for ${firstLine(text(input.pattern), 60)}`;
    case "WebFetch":
      return `Fetched ${text(input.url)}`;
    case "WebSearch":
      return `Searched the web for ${firstLine(text(input.query), 60)}`;
    case "TodoWrite":
      return "Updated the to-do list";
    case "Task":
    case "Agent":
      return `Asked a helper agent: ${firstLine(text(input.description), 60)}`;
    case "ToolSearch":
      return "Loaded tools";
    case "Skill":
      return `Used the ${text(input.skill) || "a"} skill`;
  }
  const mcp = name.match(/^mcp__(.+?)__(.+)$/);
  if (mcp) return `${mcp[1]}: ${mcp[2]!.replaceAll("_", " ")}`;
  return name;
}

function toolCategory(name: string): ToolCategory {
  switch (name) {
    case "Bash":
    case "BashOutput":
    case "KillShell":
      return "command";
    case "Read":
      return "read";
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return "edit";
    case "Glob":
    case "Grep":
      return "search";
    case "WebFetch":
    case "WebSearch":
      return "web";
    case "Task":
    case "Agent":
      return "agent";
    case "TodoWrite":
      return "todo";
  }
  return "tool";
}

/** The approval card's question. A tool that starts a machine says it costs money, whatever Claude's own wording. */
function approvalTitle(name: string, input: Record<string, unknown>, claudes: string | undefined): string {
  const tool = name.startsWith("mcp__rendr__") ? name.slice("mcp__rendr__".length) : "";
  if (Object.hasOwn(TOOLS_THAT_SPEND, tool)) return TOOLS_THAT_SPEND[tool]!;
  if (claudes) return claudes;
  const file = basename(text(input.file_path) || text(input.notebook_path) || text(input.path));
  switch (toolCategory(name)) {
    case "command":
      return "Run this command?";
    case "edit":
      return `Change ${file}?`;
    case "read":
      return `Read ${file}?`;
    case "web":
      return name === "WebFetch" ? `Open ${text(input.url)}?` : "Search the web?";
  }
  return `Allow ${toolTitle(name, input)}?`;
}

function toolDetail(name: string, input: Record<string, unknown>): string {
  if (name === "Bash") return text(input.command);
  return clip(JSON.stringify(input, null, 2), 3000);
}

function toolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part: { type?: string; text?: string }) => (part.type === "text" ? (part.text ?? "") : `[${part.type ?? "content"}]`))
    .join("\n");
}
