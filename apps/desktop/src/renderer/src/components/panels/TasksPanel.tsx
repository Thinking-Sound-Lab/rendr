import type { BackgroundTask } from "../../../../shared/api.ts";
import { readable } from "../../lib/errors.ts";
import type { Thread } from "../../state/chat.ts";
import { SparkIcon, TerminalIcon } from "../icons.tsx";

const ENDINGS: Record<Exclude<BackgroundTask["status"], "running">, string> = { done: "Done", failed: "Failed", stopped: "Stopped" };

/** The agent's background work in this chat (after T3 Code's background work list), running ones first. */
export function TasksPanel({ thread }: { thread: Thread }) {
  const tasks = [...(thread.tasks ?? [])].sort((a, b) => Number(b.status === "running") - Number(a.status === "running"));

  function stop(task: BackgroundTask) {
    window.rendr.chat.stopTask(thread.id, task.id).catch((error) => alert(readable(error)));
  }

  return (
    <section>
      <h2>Background tasks</h2>
      {tasks.length === 0 && (
        <p className="hint">
          {thread.provider === "codex" ? "Codex doesn't list its background work." : "Nothing running in the background."}
        </p>
      )}
      {tasks.map((task) => (
        <div key={task.id} className={`panel-row task task-${task.status}`} title={task.title}>
          {task.kind === "agent" ? <SparkIcon /> : <TerminalIcon />}
          <span className="truncate">{task.title}</span>
          {task.status === "running" ? (
            <>
              <span className="dot dot-busy task-pulse" aria-label="Running" />
              <button type="button" className="text-button" onClick={() => stop(task)}>
                Stop
              </button>
            </>
          ) : (
            <span className="row-detail">{ENDINGS[task.status]}</span>
          )}
        </div>
      ))}
    </section>
  );
}
