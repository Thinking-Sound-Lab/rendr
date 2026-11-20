import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { SavedChat } from "../../shared/api.ts";

const CHAT_ID = /^[0-9a-f-]{36}$/;
/** Plenty for a long chat: tool output is already clipped. */
const MAX_CHARS = 20_000_000;

export function isChatId(value: unknown): value is string {
  return typeof value === "string" && CHAT_ID.test(value);
}

export function isSavedChat(value: unknown): value is SavedChat {
  const chat = value as SavedChat;
  return (
    isChatId(chat?.id) &&
    typeof chat.title === "string" &&
    typeof chat.projectDir === "string" &&
    (chat.provider === "claude" || chat.provider === "codex") &&
    typeof chat.model === "string" &&
    typeof chat.createdAt === "number" &&
    Array.isArray(chat.items)
  );
}

/** Chats kept between launches: one JSON file each in `dir`. */
export class ChatHistory {
  #dir: string;

  constructor(dir: string) {
    this.#dir = dir;
  }

  /** Newest first. A damaged file loses only its own chat. */
  list(): SavedChat[] {
    let names: string[];
    try {
      names = readdirSync(this.#dir).filter((name) => name.endsWith(".json"));
    } catch {
      return [];
    }
    const chats: SavedChat[] = [];
    for (const name of names) {
      try {
        const chat: unknown = JSON.parse(readFileSync(join(this.#dir, name), "utf8"));
        if (isSavedChat(chat)) chats.push(chat);
      } catch {
        // Skip it.
      }
    }
    return chats.sort((a, b) => b.createdAt - a.createdAt);
  }

  save(chat: SavedChat): void {
    const text = JSON.stringify(chat);
    if (text.length > MAX_CHARS) throw new Error("This chat is too long to save");
    mkdirSync(this.#dir, { recursive: true });
    // Written beside the old copy and swapped in, so a crash part way never loses the chat.
    const file = join(this.#dir, `${chat.id}.json`);
    writeFileSync(`${file}.tmp`, text);
    renameSync(`${file}.tmp`, file);
  }

  /** A chat that was never saved is already gone. */
  delete(id: string): void {
    rmSync(join(this.#dir, `${id}.json`), { force: true });
  }
}
