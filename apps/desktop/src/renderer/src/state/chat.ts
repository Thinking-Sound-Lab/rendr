import type { ChatEvent, ChatItem, ProviderId, TurnUsage } from "../../../shared/api.ts";

export interface Thread {
  id: string;
  title: string;
  provider: ProviderId;
  model: string;
  items: ChatItem[];
  /** The agent for this chat has been started. */
  connected: boolean;
  running: boolean;
  /** Model the agent reports it's actually using. */
  activeModel?: string;
  usage?: TurnUsage;
}

export interface ChatState {
  threads: Record<string, Thread>;
  /** Newest first. */
  order: string[];
  activeId: string | null;
}

export type Action =
  | { type: "create"; thread: Thread }
  | { type: "select"; id: string }
  | { type: "update"; id: string; patch: Partial<Thread> }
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
      const title = event.item.kind === "user" && thread.title === NEW_CHAT_TITLE ? titleFrom(event.item.text) : thread.title;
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
      return { ...thread, activeModel: event.model };
    case "turn-started":
      return { ...thread, running: true };
    case "turn-ended":
      return { ...thread, running: false, usage: event.usage ?? thread.usage };
  }
}

export function reducer(state: ChatState, action: Action): ChatState {
  switch (action.type) {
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
    case "event": {
      const thread = state.threads[action.event.threadId];
      if (!thread) return state;
      return { ...state, threads: { ...state.threads, [thread.id]: applyEvent(thread, action.event) } };
    }
  }
}
