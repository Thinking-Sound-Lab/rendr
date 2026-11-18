import type { ProviderStatus } from "../../../../shared/api.ts";
import { GpuPanel } from "../panels/GpuPanel.tsx";
import { ScenePanel } from "../panels/ScenePanel.tsx";
import type { Thread } from "../../state/chat.ts";

interface Props {
  projectDir: string;
  providers: ProviderStatus[] | null;
  thread: Thread | null;
}

function tokens(count: number | undefined): string {
  if (count === undefined) return "–";
  return count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count);
}

export function RightPanel({ projectDir, providers, thread }: Props) {
  const usage = thread?.usage;
  return (
    <aside className="right-panel">
      <section>
        <h2>Environment</h2>
        <div className="kv">
          <span>This computer</span>
        </div>
        <div className="kv" title={projectDir}>
          <span className="muted">Folder</span>
          <span className="truncate">{projectDir.replace(/^\/Users\/[^/]+/, "~")}</span>
        </div>
      </section>

      <section>
        <h2>Agents</h2>
        {!providers && <p className="muted">Checking Claude and Codex…</p>}
        {providers?.map((provider) => (
          <div key={provider.id} className="agent-status">
            <div className="agent-name">
              <span className={provider.ready ? "dot dot-ready" : "dot dot-problem"} aria-hidden />
              {provider.label}
            </div>
            <div className="agent-account truncate" title={provider.account}>
              {provider.ready ? provider.account : "Not available"}
            </div>
            {provider.problem && <p className="problem">{provider.problem}</p>}
          </div>
        ))}
      </section>

      {thread?.connected && (
        <section>
          <h2>This chat</h2>
          <div className="kv">
            <span className="muted">Model</span>
            <span className="truncate">{thread.activeModel ?? thread.model}</span>
          </div>
          <div className="kv">
            <span className="muted">Tokens in / out</span>
            <span>
              {tokens(usage?.inputTokens)} / {tokens(usage?.outputTokens)}
            </span>
          </div>
          {usage?.costUsd !== undefined && (
            <div className="kv" title="At API prices. On a subscription this is an estimate, not a charge.">
              <span className="muted">Est. cost</span>
              <span>${usage.costUsd.toFixed(3)}</span>
            </div>
          )}
        </section>
      )}

      <GpuPanel />
      <ScenePanel projectDir={projectDir} />
    </aside>
  );
}
