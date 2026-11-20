import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { createInterface } from "node:readline";

import type { Toolbox } from "@rendr/core";

import type { ApprovalDecision, ChatItem, ProviderStatus, StartChatOptions, TurnUsage } from "../../shared/api.ts";
import { clip, errorMessage, firstLine, withTimeout, type ChatProvider, type ChatSession, type Emit } from "./provider.ts";
import { RENDR_INSTRUCTIONS } from "./instructions.ts";
import type { RendrTools } from "./rendr-tools.ts";

// The parts of the `codex app-server` protocol rendr uses. Field names match the types that
// `codex app-server generate-ts` produces.

interface RpcMessage {
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code?: number; message: string };
}

interface AccountReadResponse {
  account: { type: string; email?: string; planType?: string } | null;
}
interface ModelListResponse {
  data: Array<{ id: string; displayName: string; isDefault: boolean; hidden: boolean }>;
}
interface ThreadStartResponse {
  thread: { id: string };
  model: string;
}
interface CodexItem {
  type: string;
  id: string;
  text?: string;
  summary?: string[];
  command?: string;
  aggregatedOutput?: string | null;
  exitCode?: number | null;
  status?: string;
  changes?: Array<{ path: string; diff: string }>;
  server?: string;
  tool?: string;
  arguments?: unknown;
  result?: unknown;
  error?: { message: string } | null;
  query?: string;
}
interface Turn {
  id: string;
  status: "completed" | "interrupted" | "failed" | "inProgress";
  error: { message: string } | null;
}
interface TokenUsage {
  total: { inputTokens: number; cachedInputTokens: number; outputTokens: number };
  modelContextWindow: number | null;
}

type CommandDecision = "accept" | "acceptForSession" | "decline";

const DECISIONS: Record<ApprovalDecision, CommandDecision> = {
  allow: "accept",
  allowForSession: "acceptForSession",
  deny: "decline",
};

/** One `codex app-server` process speaking newline-delimited JSON-RPC over stdio. */
class AppServer {
  #process: ChildProcessWithoutNullStreams;
  #nextId = 1;
  #pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  onNotification: (method: string, params: unknown) => void = () => {};
  onRequest: (method: string, params: unknown) => Promise<unknown> = async (method) => {
    throw new Error(`rendr can't answer ${method} yet`);
  };
  onExit: (reason: string) => void = () => {};

  /** `config` holds `-c key=value` overrides of ~/.codex/config.toml for this process. */
  constructor(config: string[]) {
    const args = ["app-server", ...config.flatMap((override) => ["-c", override])];
    this.#process = spawn("codex", args, { stdio: ["pipe", "pipe", "pipe"], env: process.env });
    createInterface({ input: this.#process.stdout }).on("line", (line) => this.#receive(line));
    this.#process.stderr.resume(); // Codex logs to stderr; drain it so the pipe never fills.
    const fail = (reason: string) => {
      for (const pending of this.#pending.values()) pending.reject(new Error(reason));
      this.#pending.clear();
      this.onExit(reason);
    };
    this.#process.on("error", (error) => fail(`Couldn't start Codex: ${error.message}`));
    this.#process.on("exit", (code) => fail(`Codex exited (code ${code ?? "unknown"})`));
  }

  request<T>(method: string, params: unknown, timeoutMs = 30_000): Promise<T> {
    const id = this.#nextId++;
    const response = new Promise<T>((resolve, reject) => {
      this.#pending.set(id, { resolve: (value) => resolve(value as T), reject });
    });
    this.#write({ id, method, params });
    return withTimeout(response, timeoutMs, `Codex ${method}`);
  }

  notify(method: string, params?: unknown): void {
    this.#write(params === undefined ? { method } : { method, params });
  }

  kill(): void {
    this.#process.kill();
  }

  #write(message: RpcMessage): void {
    this.#process.stdin.write(`${JSON.stringify(message)}\n`);
  }

  #receive(line: string): void {
    let message: RpcMessage;
    try {
      message = JSON.parse(line) as RpcMessage;
    } catch {
      return;
    }
    if (message.method === undefined && typeof message.id === "number") {
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    } else if (message.method !== undefined && message.id !== undefined) {
      const id = message.id;
      this.onRequest(message.method, message.params).then(
        (result) => this.#write({ id, result }),
        (error) => this.#write({ id, error: { code: -32601, message: errorMessage(error) } }),
      );
    } else if (message.method !== undefined) {
      this.onNotification(message.method, message.params);
    }
  }
}

export class CodexProvider implements ChatProvider {
  readonly id = "codex";
  #server: Promise<AppServer> | null = null;
  #sessions = new Map<string, CodexSession>();
  #tools: RendrTools;
  #toolbox: Promise<Toolbox | undefined>;

  constructor(tools: RendrTools, toolbox: Promise<Toolbox | undefined>) {
    this.#tools = tools;
    this.#toolbox = toolbox;
  }

  async status(): Promise<ProviderStatus> {
    const base = { id: this.id, label: "Codex" } as const;
    try {
      const server = await this.#connect();
      const { account } = await server.request<AccountReadResponse>("account/read", {});
      if (!account) {
        return { ...base, ready: false, models: [], problem: "Sign in to Codex: run `codex login` in Terminal, then restart rendr." };
      }
      const { data } = await server.request<ModelListResponse>("model/list", {});
      return {
        ...base,
        ready: true,
        account: [account.email, account.planType && `${account.planType} plan`].filter(Boolean).join(" · "),
        models: data.filter((model) => !model.hidden).map((model) => ({ id: model.id, label: model.displayName, isDefault: model.isDefault })),
      };
    } catch (error) {
      return { ...base, ready: false, models: [], problem: `Codex didn't start: ${errorMessage(error)}. Is the Codex CLI installed?` };
    }
  }

  async start({ threadId, model, cwd }: StartChatOptions, emit: Emit): Promise<ChatSession> {
    const server = await this.#connect();
    const response = await server.request<ThreadStartResponse>("thread/start", {
      cwd,
      model,
      approvalPolicy: "on-request",
      sandbox: "workspace-write",
      developerInstructions: RENDR_INSTRUCTIONS,
    });
    const session = new CodexSession(server, response.thread.id, threadId, model, emit, () => this.#sessions.delete(response.thread.id));
    this.#sessions.set(response.thread.id, session);
    emit({ type: "session", threadId, model: response.model });
    return session;
  }

  dispose(): void {
    void this.#server?.then((server) => server.kill(), () => {});
    this.#server = null;
  }

  #connect(): Promise<AppServer> {
    this.#server ??= (async () => {
      const server = new AppServer(codexConfig(this.#tools));
      server.onNotification = (method, params) => this.#sessionFor(params)?.handleNotification(method, params);
      server.onRequest = async (method, params) => {
        const session = this.#sessionFor(params);
        if (!session) throw new Error(`No chat for ${method}`);
        return session.handleRequest(method, params);
      };
      server.onExit = (reason) => {
        this.#server = null;
        for (const session of this.#sessions.values()) session.fail(reason);
        this.#sessions.clear();
      };
      await server.request("initialize", { clientInfo: { name: "rendr", title: "rendr", version: "0.0.0" }, capabilities: null });
      server.notify("initialized");
      // Codex finds rendr's skills here as well as in its own folders. A Codex without this call still works.
      const toolbox = await this.#toolbox;
      if (toolbox) {
        await server.request("skills/extraRoots/set", { extraRoots: [toolbox.skillsDir] }).catch((error: unknown) => {
          console.warn(`Codex didn't take rendr's skills: ${errorMessage(error)}`);
        });
      }
      return server;
    })();
    this.#server.catch(() => {
      this.#server = null;
    });
    return this.#server;
  }

  #sessionFor(params: unknown): CodexSession | undefined {
    const threadId = (params as { threadId?: unknown } | undefined)?.threadId;
    return typeof threadId === "string" ? this.#sessions.get(threadId) : undefined;
  }
}

class CodexSession implements ChatSession {
  #server: AppServer;
  #codexThreadId: string;
  #threadId: string;
  #model: string;
  #emit: Emit;
  #onClose: () => void;
  #turnId: string | null = null;
  #usage: TurnUsage | undefined;
  #approvals = new Map<string, { item: Extract<ChatItem, { kind: "approval" }>; resolve(decision: CommandDecision): void }>();

  constructor(server: AppServer, codexThreadId: string, threadId: string, model: string, emit: Emit, onClose: () => void) {
    this.#server = server;
    this.#codexThreadId = codexThreadId;
    this.#threadId = threadId;
    this.#model = model;
    this.#emit = emit;
    this.#onClose = onClose;
  }

  async send(text: string): Promise<void> {
    this.#emit({ type: "turn-started", threadId: this.#threadId });
    await this.#server.request("turn/start", {
      threadId: this.#codexThreadId,
      input: [{ type: "text", text, text_elements: [] }],
      model: this.#model,
    });
  }

  async setModel(model: string): Promise<void> {
    this.#model = model; // Applies from the next message.
  }

  async interrupt(): Promise<void> {
    if (this.#turnId) await this.#server.request("turn/interrupt", { threadId: this.#codexThreadId, turnId: this.#turnId });
  }

  respond(approvalId: string, decision: ApprovalDecision): void {
    const pending = this.#approvals.get(approvalId);
    if (!pending) return;
    this.#approvals.delete(approvalId);
    this.#item({ ...pending.item, status: decision === "deny" ? "denied" : "approved" });
    pending.resolve(DECISIONS[decision]);
  }

  close(): void {
    for (const id of [...this.#approvals.keys()]) this.respond(id, "deny");
    this.#onClose();
    void this.#server.request("thread/unsubscribe", { threadId: this.#codexThreadId }).catch(() => {});
  }

  fail(reason: string): void {
    this.#item({ kind: "error", id: randomUUID(), message: reason });
    this.#emit({ type: "turn-ended", threadId: this.#threadId, ok: false });
  }

  handleNotification(method: string, params: unknown): void {
    switch (method) {
      case "turn/started":
        this.#turnId = (params as { turn: Turn }).turn.id;
        return;
      case "item/started":
      case "item/completed": {
        const item = convertItem((params as { item: CodexItem }).item, method === "item/completed");
        if (item) this.#item(item);
        return;
      }
      case "item/agentMessage/delta":
      case "item/reasoning/summaryTextDelta": {
        const { itemId, delta } = params as { itemId: string; delta: string };
        this.#emit({ type: "delta", threadId: this.#threadId, itemId, delta });
        return;
      }
      case "thread/tokenUsage/updated": {
        const { tokenUsage } = params as { tokenUsage: TokenUsage };
        this.#usage = {
          inputTokens: tokenUsage.total.inputTokens,
          outputTokens: tokenUsage.total.outputTokens,
          contextWindow: tokenUsage.modelContextWindow ?? undefined,
        };
        return;
      }
      case "turn/completed": {
        const { turn } = params as { turn: Turn };
        this.#turnId = null;
        if (turn.status === "failed") this.#item({ kind: "error", id: randomUUID(), message: readableError(turn.error?.message) });
        this.#emit({ type: "turn-ended", threadId: this.#threadId, ok: turn.status === "completed", usage: this.#usage });
        return;
      }
    }
  }

  async handleRequest(method: string, params: unknown): Promise<unknown> {
    switch (method) {
      case "item/commandExecution/requestApproval": {
        const { command, reason } = params as { command?: string | null; reason?: string | null };
        return { decision: await this.#ask("Allow Codex to run this command?", [reason, command].filter(Boolean).join("\n\n")) };
      }
      case "item/fileChange/requestApproval": {
        const { reason, grantRoot } = params as { reason?: string | null; grantRoot?: string | null };
        return { decision: await this.#ask("Allow Codex to change files?", [reason, grantRoot].filter(Boolean).join("\n\n")) };
      }
      case "mcpServer/elicitation/request": {
        // MCP servers, and Codex itself for MCP tool approvals, ask yes-or-no questions this way.
        const { serverName, message, requestedSchema } = params as { serverName: string; message: string; requestedSchema?: unknown };
        const required = (requestedSchema as { required?: unknown[] } | undefined)?.required ?? [];
        if (required.length > 0) {
          this.#item({ kind: "error", id: randomUUID(), message: `${serverName} asked a question rendr can't show yet: ${message}` });
          return { action: "decline", content: null, _meta: null };
        }
        const decision = await this.#ask(`Allow ${serverName}?`, message);
        return decision === "decline" ? { action: "decline", content: null, _meta: null } : { action: "accept", content: {}, _meta: null };
      }
    }
    throw new Error(`rendr can't answer ${method} yet`);
  }

  #ask(title: string, detail: string): Promise<CommandDecision> {
    const item = { kind: "approval" as const, id: randomUUID(), title, detail, status: "pending" as const };
    this.#item(item);
    return new Promise((resolve) => this.#approvals.set(item.id, { item, resolve }));
  }

  #item(item: ChatItem): void {
    this.#emit({ type: "item", threadId: this.#threadId, item });
  }
}

/**
 * Gives Codex rendr's MCP server without gpu_start. Codex can run MCP tools without asking, so it can check
 * and stop the GPU machine, and you start it.
 */
function codexConfig(tools: RendrTools): string[] {
  const rendr = tools({ allowGpuStart: false });
  if (!rendr) return [];
  // Values are read as TOML, and JSON strings and string arrays are valid TOML.
  return [`mcp_servers.rendr.command=${JSON.stringify(rendr.command)}`, `mcp_servers.rendr.args=${JSON.stringify(rendr.args)}`];
}

/** Codex's own item types, as chat rows. Returns undefined for items rendr doesn't show. */
function convertItem(item: CodexItem, completed: boolean): ChatItem | undefined {
  const status = !completed ? "running" : item.status === "failed" || item.status === "declined" ? "failed" : "done";
  switch (item.type) {
    case "agentMessage":
      return { kind: "assistant", id: item.id, text: item.text ?? "", streaming: !completed };
    case "reasoning":
      return { kind: "reasoning", id: item.id, text: (item.summary ?? []).join("\n\n"), streaming: !completed };
    case "commandExecution": {
      const exit = item.exitCode;
      const output = [item.aggregatedOutput ?? "", exit !== null && exit !== undefined ? `exit code ${exit}` : ""].filter(Boolean).join("\n");
      return {
        kind: "tool",
        id: item.id,
        title: `Ran ${firstLine(item.command ?? "")}`,
        detail: item.command ?? "",
        output: completed ? clip(output) : undefined,
        status: completed && exit !== null && exit !== undefined && exit !== 0 ? "failed" : status,
      };
    }
    case "fileChange": {
      const changes = item.changes ?? [];
      return {
        kind: "tool",
        id: item.id,
        title: `Edited ${changes.map((change) => basename(change.path)).join(", ") || "files"}`,
        detail: clip(changes.map((change) => change.diff).join("\n")),
        status,
      };
    }
    case "mcpToolCall":
      return {
        kind: "tool",
        id: item.id,
        title: `${item.server}: ${(item.tool ?? "").replaceAll("_", " ")}`,
        detail: clip(JSON.stringify(item.arguments ?? {}, null, 2), 3000),
        output: completed ? clip(item.error?.message ?? JSON.stringify(item.result ?? "", null, 2)) : undefined,
        status: item.error ? "failed" : status,
      };
    case "webSearch":
      return { kind: "tool", id: item.id, title: `Searched the web for ${firstLine(item.query ?? "", 60)}`, status };
  }
  return undefined;
}

/** Codex wraps API errors in JSON strings; pull out the human-readable message. */
function readableError(message: string | undefined): string {
  if (!message) return "Codex couldn't finish this reply.";
  try {
    const parsed = JSON.parse(message) as { error?: { message?: string } };
    return parsed.error?.message ?? message;
  } catch {
    return message;
  }
}
