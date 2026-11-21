import type {
  ApprovalDecision,
  ApprovalMode,
  ChatEvent,
  ProviderId,
  ProviderStatus,
  StartChatOptions,
  UsageLimits,
  UsageWindow,
} from "../../shared/api.ts";
import type { Upload } from "./uploads.ts";

export type Emit = (event: ChatEvent) => void;

/** An agent's status before the chat manager adds which account it's for. */
export type AgentStatus = Omit<ProviderStatus, "accountId" | "accountName">;

/** One conversation with one agent. */
export interface ChatSession {
  /** `uploads` are already in the project folder. */
  send(text: string, uploads: Upload[]): Promise<void>;
  setModel(model: string): Promise<void>;
  /** Applies from the next message. */
  setEffort(effort: string): Promise<void>;
  setApprovals(mode: ApprovalMode): Promise<void>;
  interrupt(): Promise<void>;
  respond(approvalId: string, decision: ApprovalDecision): void;
  /** Stops one of the agent's background tasks; only agents that list them have it. */
  stopTask?(taskId: string): Promise<void>;
  close(): void;
}

export interface ChatProvider {
  readonly id: ProviderId;
  status(): Promise<AgentStatus>;
  /** The plan's usage limits, or null when the agent doesn't report them. */
  usage(): Promise<UsageLimits | null>;
  start(options: StartChatOptions, emit: Emit): Promise<ChatSession>;
  /** Signs the account in from the app (Codex: ChatGPT in the browser). Claude has none: its login runs in Terminal. */
  signIn?(open: (url: string) => void): Promise<void>;
  cancelSignIn?(): Promise<void>;
  dispose(): void;
}

/** "team" → "Team". */
export function planName(plan: string | null | undefined): string | undefined {
  return plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : undefined;
}

/** A limit window, if the agent gave one with a usage figure. */
export function usageWindow(label: string, usedPercent: number | null | undefined, resetsAt?: number | null): UsageWindow[] {
  if (typeof usedPercent !== "number") return [];
  return [{ label, usedPercent: Math.max(0, Math.min(100, usedPercent)), resetsAt: resetsAt ?? undefined }];
}

/** An async iterable fed by `push`, used to stream follow-up messages into a running agent. */
export class AsyncQueue<T> implements AsyncIterableIterator<T> {
  #items: T[] = [];
  #waiters: Array<(result: IteratorResult<T>) => void> = [];
  #closed = false;

  push(item: T): void {
    if (this.#closed) return;
    const waiter = this.#waiters.shift();
    if (waiter) waiter({ value: item, done: false });
    else this.#items.push(item);
  }

  close(): void {
    this.#closed = true;
    for (const waiter of this.#waiters.splice(0)) waiter({ value: undefined, done: true });
  }

  next(): Promise<IteratorResult<T>> {
    if (this.#items.length > 0) return Promise.resolve({ value: this.#items.shift()!, done: false });
    if (this.#closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve) => this.#waiters.push(resolve));
  }

  [Symbol.asyncIterator](): AsyncIterableIterator<T> {
    return this;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Keep tool details readable in the UI; the agent still sees everything. */
export function clip(text: string, max = 6000): string {
  return text.length > max ? `${text.slice(0, max)}\n… (${text.length - max} more characters)` : text;
}

export function firstLine(text: string, max = 80): string {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
