import { CloseIcon, PencilIcon, SteerIcon } from "../icons.tsx";
import type { QueuedMessage } from "./Composer.tsx";

/** Send now: into the reply under way. Edit: back to the composer. Remove: drop it. */
export type QueuedAction = "send-now" | "edit" | "remove";

/**
 * Messages waiting for the agent's reply to end, above the composer (after T3 Code's queue). The first goes
 * when the reply ends, then the next when that one's does.
 */
export function QueuedMessages({ queued, onAction }: { queued: QueuedMessage[]; onAction(action: QueuedAction, id: string): void }) {
  return (
    <div className="queued" aria-label="Queued messages">
      <div className="queued-heading">{queued.length} queued</div>
      {queued.map((message) => {
        const label = message.text || (message.attachments.length === 1 ? "1 file" : `${message.attachments.length} files`);
        return (
          <div key={message.id} className="queued-row">
            <span className="queued-text">{label}</span>
            <button type="button" className="text-button" onClick={() => onAction("send-now", message.id)} title="Send into the reply under way">
              <SteerIcon size={13} />
              Send now
            </button>
            <button type="button" className="icon-button" onClick={() => onAction("edit", message.id)} title="Edit in the composer" aria-label="Edit queued message">
              <PencilIcon size={14} />
            </button>
            <button type="button" className="icon-button" onClick={() => onAction("remove", message.id)} title="Remove from the queue" aria-label="Remove queued message">
              <CloseIcon size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
