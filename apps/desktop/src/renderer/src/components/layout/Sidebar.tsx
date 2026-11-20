import { useState } from "react";

import { folderName, loadCollapsed, saveCollapsed } from "../../lib/projects.ts";
import type { ChatState } from "../../state/chat.ts";
import { ChevronIcon, CloseIcon, FolderIcon, PlusIcon, SettingsIcon } from "../icons.tsx";

interface Props {
  state: ChatState;
  projects: string[];
  /** New chat in this project, or the current one. */
  onNewChat(projectDir?: string): void;
  onSelect(id: string): void;
  onDelete(id: string): void;
  onAddProject(): void;
  settingsOpen: boolean;
  /** An agent isn't signed in, so Settings has something to fix. */
  settingsAlert: boolean;
  onOpenSettings(): void;
}

const PROVIDER_LABELS = { claude: "Claude", codex: "Codex" } as const;

export function Sidebar({ state, projects, onNewChat, onSelect, onDelete, onAddProject, settingsOpen, settingsAlert, onOpenSettings }: Props) {
  const [collapsed, setCollapsed] = useState(loadCollapsed);

  function toggle(dir: string) {
    const next = new Set(collapsed);
    if (!next.delete(dir)) next.add(dir);
    setCollapsed(next);
    saveCollapsed(next);
  }

  return (
    <nav className="sidebar">
      <div className="sidebar-top" />
      <button
        type="button"
        className={!settingsOpen && state.activeId === null ? "sidebar-action sidebar-row-active" : "sidebar-action"}
        onClick={() => onNewChat()}
      >
        <PlusIcon />
        New chat
      </button>
      <button type="button" className="sidebar-action" onClick={onAddProject}>
        <FolderIcon />
        Add project
      </button>

      <div className="project-list">
        {projects.map((dir) => {
          const name = folderName(dir);
          const open = !collapsed.has(dir);
          const threads = state.order.map((id) => state.threads[id]!).filter((thread) => thread.projectDir === dir);
          return (
            <section key={dir} className="project">
              <div className="project-header">
                <button type="button" className="project-name" onClick={() => toggle(dir)} title={dir} aria-expanded={open}>
                  <span className="truncate">{name}</span>
                  <ChevronIcon open={open} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => onNewChat(dir)}
                  title={`New chat in ${name}`}
                  aria-label={`New chat in ${name}`}
                >
                  <PlusIcon />
                </button>
              </div>
              {open && (
                <ul className="chat-list">
                  {threads.map((thread) => (
                    <li key={thread.id} className="chat-row">
                      <button
                        type="button"
                        className={!settingsOpen && thread.id === state.activeId ? "chat-link sidebar-row-active" : "chat-link"}
                        onClick={() => onSelect(thread.id)}
                        title={`${PROVIDER_LABELS[thread.provider]} · ${thread.model}`}
                      >
                        <span className="chat-title">{thread.title}</span>
                        {thread.running && <span className="chat-working" aria-label="Working" />}
                      </button>
                      <button
                        type="button"
                        className="icon-button chat-delete"
                        onClick={() => onDelete(thread.id)}
                        title="Delete chat"
                        aria-label={`Delete ${thread.title}`}
                      >
                        <CloseIcon size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className={settingsOpen ? "sidebar-action sidebar-row-active" : "sidebar-action"}
          onClick={onOpenSettings}
        >
          <SettingsIcon />
          Settings
          {settingsAlert && <span className="dot dot-problem" title="An agent isn't signed in" />}
        </button>
      </div>
    </nav>
  );
}
