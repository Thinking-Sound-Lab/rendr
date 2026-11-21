import type { ApprovalMode, BackgroundTask, ChatEvent, ChatItem, ContextUsage, ProviderId, SavedChat, TurnUsage } from "../../../shared/api.ts";

export interface Thread {
  id: string;
  title: string;
  /** The project folder the agent works in. */
  projectDir: string;
  provider: ProviderId;
  model: string;
  /** The model's effort level; the agent's default when unset. */
  effort?: string;
  /** Who approves the agent's actions; "ask" when unset. */
  approvals?: ApprovalMode;
  /** The account the agent runs with; a chat stays with it even when new chats switch to another. */
  account?: string;
  /** The agent's own id for this conversation, so a saved chat continues it. */
  agentSessionId?: string;
  /** ms since 1970. */
  createdAt: number;
  items: ChatItem[];
  /** The agent for this chat has been started. */
  connected: boolean;
  running: boolean;
  /** Model the agent reports it's actually using. */
  activeModel?: string;
  usage?: TurnUsage;
  /** The agent's background work while it runs; not saved. */
  tasks?: BackgroundTask[];
  /** How full the conversation is, after its latest reply; not saved. */
  context?: ContextUsage;
}

export interface ChatState {
  threads: Record<string, Thread>;
  /** Newest first. */
  order: string[];
  activeId: string | null;
}

export type Action =
  | { type: "create"; thread: Thread }
  /** null opens a new chat, which is created when its first message is sent. */
  | { type: "select"; id: string | null }
  | { type: "update"; id: string; patch: Partial<Thread> }
  | { type: "delete"; id: string }
  /** Chats saved by an earlier launch, newest first. */
  | { type: "load"; chats: SavedChat[] }
  | { type: "event"; event: ChatEvent };

export const initialState: ChatState = { threads: {}, order: [], activeId: null };

export const NEW_CHAT_TITLE = "New chat";

function titleFrom(text: string): string {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > 48 ? `${line.slice(0, 47)}…` : line || NEW_CHAT_TITLE;
}

function upsert(items: ChatItem[], item: ChatItem): ChatItem[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  if (index === -1) return [...items, item];
  const next = items.slice();
  next[index] = item;
  return next;
}

function applyEvent(thread: Thread, event: ChatEvent): Thread {
  switch (event.type) {
    case "item": {
      // A message that's only files is titled after the first one.
      const first = event.item.kind === "user" ? event.item.text || event.item.files?.[0]?.split("/").pop() || "" : "";
      const title = event.item.kind === "user" && thread.title === NEW_CHAT_TITLE ? titleFrom(first) : thread.title;
      return { ...thread, title, items: upsert(thread.items, event.item) };
    }
    case "delta": {
      const index = thread.items.findIndex((item) => item.id === event.itemId);
      const item = thread.items[index];
      if (!item || (item.kind !== "assistant" && item.kind !== "reasoning")) return thread;
      const items = thread.items.slice();
      items[index] = { ...item, text: item.text + event.delta };
      return { ...thread, items };
    }
    case "session":
      return { ...thread, activeModel: event.model, agentSessionId: event.agentSessionId ?? thread.agentSessionId };
    case "turn-started":
      return { ...thread, running: true };
    case "turn-ended":
      return { ...thread, running: false, usage: event.usage ?? thread.usage };
    case "tasks":
      return { ...thread, tasks: event.tasks };
    case "context":
      return { ...thread, context: event.context };
  }
}

export function toSavedChat({ id, title, projectDir, provider, model, effort, approvals, account, agentSessionId, createdAt, items }: Thread): SavedChat {
  return { id, title, projectDir, provider, model, effort, approvals, account, agentSessionId, createdAt, items };
}

/** A saved chat, with whatever was in progress when the app closed shown as stopped. */
function fromSavedChat(chat: SavedChat): Thread {
  const items = chat.items.map((item): ChatItem => {
    if (item.kind === "assistant" || item.kind === "reasoning") return { ...item, streaming: false };
    if (item.kind === "tool" && item.status === "running") return { ...item, status: "failed" };
    if (item.kind === "approval" && item.status === "pending") return { ...item, status: "denied" };
    return item;
  });
  return { ...chat, items, connected: false, running: false };
}

export function reducer(state: ChatState, action: Action): ChatState {
  switch (action.type) {
    case "load": {
      const chats = action.chats.filter((chat) => !state.threads[chat.id]);
      const threads = { ...state.threads };
      for (const chat of chats) threads[chat.id] = fromSavedChat(chat);
      return { ...state, threads, order: [...state.order, ...chats.map((chat) => chat.id)] };
    }
    case "create":
      return {
        threads: { ...state.threads, [action.thread.id]: action.thread },
        order: [action.thread.id, ...state.order],
        activeId: action.thread.id,
      };
    case "select":
      return { ...state, activeId: action.id };
    case "update": {
      const thread = state.threads[action.id];
      if (!thread) return state;
      return { ...state, threads: { ...state.threads, [action.id]: { ...thread, ...action.patch } } };
    }
    case "delete": {
      const { [action.id]: _deleted, ...threads } = state.threads;
      return {
        threads,
        order: state.order.filter((id) => id !== action.id),
        activeId: state.activeId === action.id ? null : state.activeId,
      };
    }
    case "event": {
      const thread = state.threads[action.event.threadId];
      if (!thread) return state;
      return { ...state, threads: { ...state.threads, [thread.id]: applyEvent(thread, action.event) } };
    }
  }
}
