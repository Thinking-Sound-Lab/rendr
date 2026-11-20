import { folderName } from "../../lib/projects.ts";
import type { Thread } from "../../state/chat.ts";
import { FolderIcon, LaptopIcon } from "../icons.tsx";
import { GpuPanel } from "../panels/GpuPanel.tsx";
import { ScenePanel } from "../panels/ScenePanel.tsx";

interface Props {
  projectDir: string;
  thread: Thread | null;
}

function tokens(count: number | undefined): string {
  if (count === undefined) return "–";
  return count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count);
}

export function RightPanel({ projectDir, thread }: Props) {
  const usage = thread?.usage;
  const shown = projectDir.replace(/^\/Users\/[^/]+/, "~");
  const parent = shown.slice(0, shown.lastIndexOf("/")) || "/";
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

      {thread?.connected && (
        <section>
          <h2>This chat</h2>
          <div className="panel-row">
            <span>Model</span>
            <span className="row-detail">{thread.activeModel ?? thread.model}</span>
          </div>
          <div className="panel-row">
            <span>Tokens in / out</span>
            <span className="row-detail">
              {tokens(usage?.inputTokens)} / {tokens(usage?.outputTokens)}
            </span>
          </div>
          {usage?.costUsd !== undefined && (
            <div className="panel-row" title="At API prices. On a subscription this is an estimate, not a charge.">
              <span>Est. cost</span>
              <span className="row-detail">${usage.costUsd.toFixed(3)}</span>
            </div>
          )}
        </section>
      )}

      <GpuPanel />
      <ScenePanel projectDir={projectDir} />
    </aside>
  );
}
