import { randomUUID } from "node:crypto";

import type {
  AccountStatus,
  AgentAccount,
  ApprovalDecision,
  ApprovalMode,
  ChatAttachment,
  ProviderId,
  ProviderStatus,
  StartChatOptions,
  UsageLimits,
} from "../../shared/api.ts";
import { signInCommand, type AccountStore } from "./accounts.ts";
import { errorMessage, type ChatProvider, type ChatSession, type Emit } from "./provider.ts";
import { copyIntoProject, type Upload } from "./uploads.ts";

/** Owns every open chat and routes it to the agent, and the account, it was started with. */
export class ChatManager {
  #emit: Emit;
  #accounts: AccountStore;
  #make: (account: AgentAccount) => ChatProvider;
  /** One agent connection per account, made when first needed. */
  #instances = new Map<string, ChatProvider>();
  /** Each account's sign-in check, kept for the launch since each check starts the agent briefly. */
  #status = new Map<string, Promise<ProviderStatus>>();
  #sessions = new Map<string, ChatSession>();
  /** Each chat's project folder, where its attachments go. */
  #projects = new Map<string, string>();

  constructor(emit: Emit, accounts: AccountStore, make: (account: AgentAccount) => ChatProvider) {
    this.#emit = emit;
    this.#accounts = accounts;
    this.#make = make;
  }

  /** Every account of every agent, each with its own models. `refresh` checks again, e.g. after signing in. */
  providers(refresh = false): Promise<ProviderStatus[]> {
    return Promise.all(this.#accounts.list().map((account) => this.#statusOf(account, refresh)));
  }

  accounts(refresh = false): Promise<AccountStatus[]> {
    return Promise.all(
      this.#accounts.list().map(async (account) => ({
        account,
        status: await this.#statusOf(account, refresh),
        signIn: signInCommand(account),
      })),
    );
  }

  addAccount(provider: ProviderId, name: string): AgentAccount {
    return this.#accounts.add(provider, name);
  }

  /** Chats running on the account stop; their history stays. */
  removeAccount(id: string): void {
    this.#accounts.remove(id);
    this.#instances.get(id)?.dispose();
    this.#instances.delete(id);
    this.#status.delete(id);
  }

  /** Signs the account in from the app, where its agent can; `open` shows the sign-in page in the browser. */
  async signIn(id: string, open: (url: string) => void): Promise<void> {
    const account = this.#accounts.get(id);
    const instance = account && this.#instance(account);
    if (!instance?.signIn) throw new Error("Sign this account in from Terminal, with the command shown.");
    await instance.signIn(open);
    this.#status.delete(id);
  }

  async cancelSignIn(id: string): Promise<void> {
    await this.#instances.get(id)?.cancelSignIn?.();
  }

  async start(options: StartChatOptions): Promise<void> {
    const account = this.#account(options.provider, options.account);
    this.close(options.threadId);
    this.#sessions.set(options.threadId, await this.#instance(account).start(options, this.#emit));
    this.#projects.set(options.threadId, options.cwd);
  }

  async send(threadId: string, text: string, attachments: ChatAttachment[] = []): Promise<void> {
    let uploads: Upload[] = [];
    try {
      uploads = copyIntoProject(this.#projects.get(threadId) ?? "", attachments);
    } catch (error) {
      this.#emit({ type: "item", threadId, item: { kind: "user", id: randomUUID(), text } });
      this.#emit({ type: "item", threadId, item: { kind: "error", id: randomUUID(), message: `Couldn't attach the files: ${errorMessage(error)}` } });
      this.#emit({ type: "turn-ended", threadId, ok: false });
      return;
    }
    const files = uploads.length ? { files: uploads.map((upload) => upload.relative) } : {};
    this.#emit({ type: "item", threadId, item: { kind: "user", id: randomUUID(), text, ...files } });
    try {
      await this.#session(threadId).send(text, uploads);
    } catch (error) {
      this.#emit({ type: "item", threadId, item: { kind: "error", id: randomUUID(), message: errorMessage(error) } });
      this.#emit({ type: "turn-ended", threadId, ok: false });
    }
  }

  setModel(threadId: string, model: string): Promise<void> {
    return this.#session(threadId).setModel(model);
  }

  setEffort(threadId: string, effort: string): Promise<void> {
    return this.#session(threadId).setEffort(effort);
  }

  setApprovals(threadId: string, mode: ApprovalMode): Promise<void> {
    return this.#session(threadId).setApprovals(mode);
  }

  usage(provider: ProviderId, account?: string): Promise<UsageLimits | null> {
    return this.#instance(this.#account(provider, account)).usage();
  }

  interrupt(threadId: string): Promise<void> {
    return this.#session(threadId).interrupt();
  }

  respond(threadId: string, approvalId: string, decision: ApprovalDecision): void {
    this.#sessions.get(threadId)?.respond(approvalId, decision);
  }

  async stopTask(threadId: string, taskId: string): Promise<void> {
    const session = this.#session(threadId);
    if (!session.stopTask) throw new Error("This agent can't stop its background work from rendr.");
    await session.stopTask(taskId);
  }

  close(threadId: string): void {
    this.#sessions.get(threadId)?.close();
    this.#sessions.delete(threadId);
    this.#projects.delete(threadId);
  }

  dispose(): void {
    for (const threadId of [...this.#sessions.keys()]) this.close(threadId);
    for (const provider of this.#instances.values()) provider.dispose();
  }

  /** The account asked for, if it's this agent's, otherwise the agent's usual sign-in. */
  #account(provider: ProviderId, id: string | undefined): AgentAccount {
    const account = id ? this.#accounts.get(id) : undefined;
    return account?.provider === provider ? account : this.#accounts.usual(provider);
  }

  #instance(account: AgentAccount): ChatProvider {
    let instance = this.#instances.get(account.id);
    if (!instance) {
      instance = this.#make(account);
      this.#instances.set(account.id, instance);
    }
    return instance;
  }

  #statusOf(account: AgentAccount, refresh: boolean): Promise<ProviderStatus> {
    if (refresh) this.#status.delete(account.id);
    let status = this.#status.get(account.id);
    if (!status) {
      status = this.#instance(account)
        .status()
        .then((answer) => ({ ...answer, accountId: account.id, accountName: account.name }));
      this.#status.set(account.id, status);
    }
    return status;
  }

  #session(threadId: string): ChatSession {
    const session = this.#sessions.get(threadId);
    if (!session) throw new Error("This chat isn't connected. Start a new chat.");
    return session;
  }
}
