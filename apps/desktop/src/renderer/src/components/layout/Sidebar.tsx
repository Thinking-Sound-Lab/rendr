import type { ChatState } from "../../state/chat.ts";

interface Props {
  state: ChatState;
  projectDir: string;
  onNewChat(): void;
  onSelect(id: string): void;
  onChangeProject(): void;
}

const PROVIDER_LABELS = { claude: "Claude", codex: "Codex" } as const;

export function Sidebar({ state, projectDir, onNewChat, onSelect, onChangeProject }: Props) {
  const projectName = projectDir.split("/").pop() || projectDir;
  return (
    <nav className="sidebar">
      <div className="sidebar-top" />
      <button type="button" className="sidebar-action" onClick={onNewChat}>
        <span className="plus" aria-hidden>
          +
        </span>
        New chat
      </button>

      <button type="button" className="sidebar-project" onClick={onChangeProject} title={`${projectDir}\nClick to change`}>
        <span className="label">Project</span>
        <span className="value">{projectName}</span>
      </button>

      <div className="sidebar-heading">Chats</div>
      <ul className="chat-list">
        {state.order.map((id) => {
          const thread = state.threads[id]!;
          return (
            <li key={id}>
              <button
                type="button"
                className={id === state.activeId ? "chat-link chat-link-active" : "chat-link"}
                onClick={() => onSelect(id)}
              >
                <span className="chat-title">{thread.title}</span>
                <span className="chat-meta">
                  {thread.running ? "Working…" : PROVIDER_LABELS[thread.provider]}
                </span>
              </button>
            </li>
          );
        })}
        {state.order.length === 0 && <li className="chat-empty">No chats yet</li>}
      </ul>
    </nav>
  );
}
