import { useEffect, useState } from "react";

import type { GpuStatus } from "../../../../shared/api.ts";
import { useGpu } from "../../hooks/useGpu.ts";
import { withCode } from "../../lib/text.tsx";

const STATE_LABELS: Record<GpuStatus["state"], string> = {
  "not-set-up": "Not set up",
  "setting-up": "Setting up…",
  off: "Off",
  starting: "Starting…",
  running: "On",
  stopping: "Switching off…",
};

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function duration(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Re-render every `ms`, so running time and cost move without asking AWS. */
function useNow(ms: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

function dotClass(status: GpuStatus | null, error: string | null): string {
  if (error || status?.state === "not-set-up") return "dot dot-problem";
  if (status?.state === "setting-up" || status?.state === "starting" || status?.state === "stopping") return "dot dot-busy";
  if (status?.state === "running") return "dot dot-ready";
  return "dot";
}

/** The cloud GPU machine: whether it's on, what this run has cost, and buttons to start and stop it. */
export function GpuPanel() {
  const { status, error, sending, start, stop } = useGpu();
  const now = useNow(10_000);

  const startedAt = status?.startedAt?.getTime();
  const runningMs = startedAt === undefined ? undefined : now - startedAt;
  const cost = runningMs !== undefined && status?.usdPerHour !== undefined ? (runningMs / 3_600_000) * status.usdPerHour : undefined;
  const canStart = status?.state === "off";
  const canStop = status?.state === "running" || status?.state === "starting";

  return (
    <section className="gpu-panel">
      <h2>Cloud GPU</h2>
      <div className="panel-row" title={status?.machineId}>
        <span className="row-icon">
          <span className={dotClass(status, error)} aria-hidden />
        </span>
        <span>{status ? STATE_LABELS[status.state] : error ? "Can't check" : "Checking…"}</span>
        {status && (
          <span className="row-detail">
            {status.gpu ?? status.machineType}
            {status.usdPerHour !== undefined && ` · ${usd(status.usdPerHour)}/h`}
          </span>
        )}
      </div>

      {status?.state === "running" && runningMs !== undefined && (
        <div className="panel-row">
          <span className="row-icon" />
          <span className="muted">This run</span>
          <span className="row-detail">
            {duration(runningMs)}
            {cost !== undefined && ` · ${usd(cost)}`}
          </span>
        </div>
      )}
      {status?.state === "running" && (
        <p className="hint">Switches itself off after {status.idleStopMinutes} minutes without a render.</p>
      )}
      {status?.state === "off" && <p className="hint">Start makes a fresh machine from rendr's image; Stop deletes it.</p>}
      {status?.state === "setting-up" && <p className="hint">{withCode("Making the GPU image. Follow it with `rendr gpu setup`.")}</p>}
      {status?.state === "not-set-up" && (
        <p className="hint">
          Make the GPU image once with <code>rendr gpu setup</code>.
        </p>
      )}
      {error && <p className="problem">{withCode(error)}</p>}

      {(canStart || canStop) && (
        <div className="panel-actions">
          {canStart && (
            <button type="button" className="primary" onClick={start} disabled={sending}>
              Start
            </button>
          )}
          {canStop && (
            <button type="button" onClick={stop} disabled={sending}>
              Stop
            </button>
          )}
        </div>
      )}
    </section>
  );
}
