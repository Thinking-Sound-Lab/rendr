import { folderName } from "../../lib/projects.ts";
import type { Thread } from "../../state/chat.ts";
import { FolderIcon, LaptopIcon } from "../icons.tsx";
import { GpuPanel } from "../panels/GpuPanel.tsx";
import { OutputsPanel } from "../panels/OutputsPanel.tsx";
import { TasksPanel } from "../panels/TasksPanel.tsx";

interface Props {
  projectDir: string;
  thread: Thread | null;
}

function tokens(count: number): string {
  return count >= 1000 ? `${Math.round(count / 1000)}k` : String(count);
}

/** Where the chat runs, how full it is, the cloud GPU, the agent's background work, and what the chat made. */
export function RightPanel({ projectDir, thread }: Props) {
  const shown = projectDir.replace(/^\/Users\/[^/]+/, "~");
  const parent = shown.slice(0, shown.lastIndexOf("/")) || "/";
  const context = thread?.context;
  return (
    <aside className="right-panel">
      <section>
        <h2>Environment</h2>
        <div className="panel-row">
          <LaptopIcon />
          <span>This computer</span>
        </div>
        <div className="panel-row" title={projectDir}>
          <FolderIcon />
          <span className="truncate">
            {folderName(projectDir)} <span className="muted">· {parent}</span>
          </span>
        </div>
      </section>

      {context && (
        <section>
          <div className="panel-row" title={`${tokens(context.usedTokens)} of ${tokens(context.windowTokens)} tokens`}>
            <span>Context</span>
            <span className="row-detail">{Math.round(context.percent)}%</span>
            <span className={context.percent >= 80 ? "meter meter-high" : "meter"} aria-hidden>
              <span style={{ width: `${Math.min(100, context.percent)}%` }} />
            </span>
          </div>
        </section>
      )}

      <GpuPanel />
      {thread && <TasksPanel thread={thread} />}
      {thread && <OutputsPanel projectDir={projectDir} since={thread.createdAt} running={thread.running} />}
    </aside>
  );
}
