import type {
  ApprovalDecision,
  ChatEvent,
  ProviderId,
  ProviderStatus,
  StartChatOptions,
} from "../../shared/api.ts";

export type Emit = (event: ChatEvent) => void;

/** One conversation with one agent. */
export interface ChatSession {
  send(text: string): Promise<void>;
  setModel(model: string): Promise<void>;
  interrupt(): Promise<void>;
  respond(approvalId: string, decision: ApprovalDecision): void;
  close(): void;
}

export interface ChatProvider {
  readonly id: ProviderId;
  status(): Promise<ProviderStatus>;
  start(options: StartChatOptions, emit: Emit): Promise<ChatSession>;
  dispose(): void;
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
