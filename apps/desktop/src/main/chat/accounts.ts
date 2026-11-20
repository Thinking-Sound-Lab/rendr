import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import type { AgentAccount, ProviderId } from "../../shared/api.ts";

/**
 * Each agent's accounts, as T3 Code has them. Besides its usual sign-in, an agent can have accounts that keep
 * their sign-in in a folder of their own: Claude's CLAUDE_CONFIG_DIR, or Codex's CODEX_HOME. Claude's login
 * command or Codex's own sign-in puts the sign-in there, so rendr never handles a password or token.
 */

const DEFAULTS: AgentAccount[] = [
  { id: "claude", provider: "claude", name: "Default" },
  { id: "codex", provider: "codex", name: "Default" },
];

/** Where added accounts' folders go. */
export const ACCOUNTS_DIR = join(homedir(), ".rendr", "accounts");

/** Codex's usual home, which added Codex accounts share. */
const CODEX_HOME = process.env.CODEX_HOME ?? join(homedir(), ".codex");
/** Folders Codex keeps conversations, settings and plugins in; made in the shared home first so they're linked. */
const CODEX_SHARED_FOLDERS = ["sessions", "archived_sessions", "sqlite", "shell_snapshots", "worktrees", "skills", "plugins", "cache", "logs"];
/** Each account's own: its sign-in, the lock that guards it, and the models that sign-in may use. */
const CODEX_PRIVATE = new Set(["auth.json", "auth.lock", "models_cache.json"]);
/** Left alone: per-folder scratch and Finder's metadata. */
const CODEX_LOCAL = new Set(["log", "memories", "tmp", ".DS_Store"]);

/**
 * Links everything in Codex's usual home into `dir` but each account's own files (after T3 Code's "shadow home").
 * Codex accounts then share conversations, settings, MCP servers and skills, so a chat can move between them,
 * while each keeps its own sign-in. Safe to run again: it only adds links that are missing.
 */
export function prepareCodexHome(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const folder of CODEX_SHARED_FOLDERS) mkdirSync(join(CODEX_HOME, folder), { recursive: true });
  for (const name of readdirSync(CODEX_HOME)) {
    if (CODEX_PRIVATE.has(name) || CODEX_LOCAL.has(name)) continue;
    const link = join(dir, name);
    if (exists(link)) continue;
    symlinkSync(join(CODEX_HOME, name), link);
  }
}

/** Claude's usual config folder; its `projects` folder holds the conversations, which added Claude accounts share. */
const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");

/**
 * Makes `dir`'s `projects` folder, where Claude keeps an account's conversations, a link to the usual one, so a
 * chat can move between Claude accounts. Conversations the account kept on its own move in first. Everything else
 * stays the account's own: its sign-in and settings. Safe to run again.
 */
export function prepareClaudeConfig(dir: string): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const shared = join(CLAUDE_HOME, "projects");
  const own = join(dir, "projects");
  mkdirSync(shared, { recursive: true });
  if (exists(own) && !lstatSync(own).isSymbolicLink()) {
    // Anything that couldn't move (the same file in both) stays where it was, under another name.
    if (moveInto(own, shared)) rmSync(own, { recursive: true });
    else renameSync(own, `${own}-not-shared`);
  }
  if (!exists(own)) symlinkSync(shared, own);
}

/** Moves what's in `from` into `to`, folder by folder, keeping what `to` already has. True if everything moved. */
function moveInto(from: string, to: string): boolean {
  let all = true;
  for (const name of readdirSync(from)) {
    const source = join(from, name);
    const target = join(to, name);
    if (!exists(target)) renameSync(source, target);
    else if (lstatSync(source).isDirectory() && lstatSync(target).isDirectory()) all = moveInto(source, target) && all;
    else all = false;
  }
  return all;
}

/** True for anything at `path`, including a link whose target is gone. */
function exists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** What to run in Terminal to sign an account in. */
export function signInCommand(account: AgentAccount): string {
  const login = account.provider === "claude" ? "claude auth login" : "codex login";
  if (!account.dir) return login;
  return `${account.provider === "claude" ? "CLAUDE_CONFIG_DIR" : "CODEX_HOME"}='${account.dir}' ${login}`;
}

/** The accounts rendr knows about, kept in a JSON file. */
export class AccountStore {
  #file: string;
  #accounts: AgentAccount[];

  constructor(file: string) {
    this.#file = file;
    try {
      const saved = JSON.parse(readFileSync(file, "utf8")) as { accounts?: AgentAccount[] };
      this.#accounts = Array.isArray(saved.accounts) ? saved.accounts : [];
    } catch {
      this.#accounts = [];
    }
  }

  list(): AgentAccount[] {
    return [...DEFAULTS, ...this.#accounts];
  }

  get(id: string): AgentAccount | undefined {
    return this.list().find((account) => account.id === id);
  }

  /** The agent's usual sign-in. */
  usual(provider: ProviderId): AgentAccount {
    return DEFAULTS.find((account) => account.provider === provider)!;
  }

  /** Makes the account and its folder; signing in comes next. */
  add(provider: ProviderId, name: string): AgentAccount {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "account";
    let id = `${provider}-${slug}`;
    for (let n = 2; this.get(id); n++) id = `${provider}-${slug}-${n}`;
    const dir = join(ACCOUNTS_DIR, id);
    // Only you can open it: the agent keeps this account's sign-in here.
    if (provider === "claude") prepareClaudeConfig(dir);
    else if (existsSync(CODEX_HOME)) prepareCodexHome(dir);
    else mkdirSync(dir, { recursive: true, mode: 0o700 });
    const account: AgentAccount = { id, provider, name: name.trim(), dir };
    this.#accounts.push(account);
    this.#write();
    return account;
  }

  remove(id: string): void {
    if (DEFAULTS.some((account) => account.id === id)) throw new Error("An agent's usual sign-in can't be removed");
    this.#accounts = this.#accounts.filter((account) => account.id !== id);
    this.#write();
  }

  #write(): void {
    mkdirSync(dirname(this.#file), { recursive: true });
    writeFileSync(`${this.#file}.tmp`, JSON.stringify({ accounts: this.#accounts }, null, 2));
    renameSync(`${this.#file}.tmp`, this.#file);
  }
}
