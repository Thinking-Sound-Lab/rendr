import { randomUUID } from "node:crypto";

import type { ApprovalDecision, ProviderId, ProviderStatus, StartChatOptions } from "../../shared/api.ts";
import { errorMessage, type ChatProvider, type ChatSession, type Emit } from "./provider.ts";

/** Owns every open chat and routes it to the agent it was started with. */
export class ChatManager {
  #emit: Emit;
  #providers: Map<ProviderId, ChatProvider>;
  #sessions = new Map<string, ChatSession>();
  #status: Promise<ProviderStatus[]> | null = null;

  constructor(emit: Emit, providers: ChatProvider[]) {
    this.#emit = emit;
    this.#providers = new Map(providers.map((provider) => [provider.id, provider]));
  }

  /** Checked once per launch: each check starts the agent briefly. */
  providers(): Promise<ProviderStatus[]> {
    this.#status ??= Promise.all([...this.#providers.values()].map((provider) => provider.status()));
    return this.#status;
  }

  async start(options: StartChatOptions): Promise<void> {
    const provider = this.#providers.get(options.provider);
    if (!provider) throw new Error(`Unknown agent "${options.provider}"`);
    this.close(options.threadId);
    this.#sessions.set(options.threadId, await provider.start(options, this.#emit));
  }

  async send(threadId: string, text: string): Promise<void> {
    this.#emit({ type: "item", threadId, item: { kind: "user", id: randomUUID(), text } });
    try {
      await this.#session(threadId).send(text);
    } catch (error) {
      this.#emit({ type: "item", threadId, item: { kind: "error", id: randomUUID(), message: errorMessage(error) } });
      this.#emit({ type: "turn-ended", threadId, ok: false });
    }
  }

  setModel(threadId: string, model: string): Promise<void> {
    return this.#session(threadId).setModel(model);
  }

  interrupt(threadId: string): Promise<void> {
    return this.#session(threadId).interrupt();
  }

  respond(threadId: string, approvalId: string, decision: ApprovalDecision): void {
    this.#sessions.get(threadId)?.respond(approvalId, decision);
  }

  close(threadId: string): void {
    this.#sessions.get(threadId)?.close();
    this.#sessions.delete(threadId);
  }

  dispose(): void {
    for (const threadId of [...this.#sessions.keys()]) this.close(threadId);
    for (const provider of this.#providers.values()) provider.dispose();
  }

  #session(threadId: string): ChatSession {
    const session = this.#sessions.get(threadId);
    if (!session) throw new Error("This chat isn't connected. Start a new chat.");
    return session;
  }
}
