import { useEffect, useRef } from "react";

import type { ApprovalDecision, ChatItem } from "../../../../shared/api.ts";
import { FileIcon } from "../icons.tsx";
import { MarkdownText } from "./Markdown.tsx";

interface Props {
  items: ChatItem[];
  running: boolean;
  onRespond(approvalId: string, decision: ApprovalDecision): void;
}

/** The conversation: messages, thinking, tool calls and approval requests, in order. */
export function Thread({ items, running, onRespond }: Props) {
  const scroller = useRef<HTMLDivElement>(null);

  // Follow new output, unless the user scrolled up to read.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 160;
    if (nearBottom) element.scrollTop = element.scrollHeight;
  }, [items]);

  const last = items.at(-1);
  const waiting = running && (!last || last.kind === "user" || (last.kind === "tool" && last.status !== "running"));

  return (
    <div className="thread" ref={scroller}>
      <div className="thread-column">
        {items.map((item) => (
          <Row key={item.id} item={item} onRespond={onRespond} />
        ))}
        {waiting && <div className="working">Working…</div>}
      </div>
    </div>
  );
}

function Row({ item, onRespond }: { item: ChatItem; onRespond: Props["onRespond"] }) {
  switch (item.kind) {
    case "user":
      return (
        <div className="msg-user">
          {item.text}
          {item.files && (
            <div className="msg-files">
              {item.files.map((file) => (
                <span key={file} className="file-chip" title={file}>
                  <FileIcon size={14} />
                  <span className="truncate">{file.split("/").pop()}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      );
    case "assistant":
      return item.text ? (
        <div className="msg-assistant">
          <MarkdownText text={item.text} />
        </div>
      ) : null;
    case "reasoning":
      if (!item.text && !item.streaming) return null;
      return (
        <details className="reasoning">
          <summary>{item.streaming ? "Thinking…" : "Thought"}</summary>
          <div className="reasoning-text">{item.text}</div>
        </details>
      );
    case "tool":
      return (
        <details className={`tool tool-${item.status}`}>
          <summary>
            <span className="tool-dot" aria-hidden />
            <span className="tool-title">{item.title}</span>
          </summary>
          {item.detail && <pre className="tool-pre">{item.detail}</pre>}
          {item.output && <pre className="tool-pre tool-output">{item.output}</pre>}
        </details>
      );
    case "approval":
      return (
        <div className={`approval approval-${item.status}`}>
          <p className="approval-title">{item.title}</p>
          {item.detail && <pre className="tool-pre">{item.detail}</pre>}
          {item.status === "pending" ? (
            <div className="approval-actions">
              <button type="button" className="primary" onClick={() => onRespond(item.id, "allow")}>
                Allow once
              </button>
              <button type="button" onClick={() => onRespond(item.id, "allowForSession")}>
                Allow for this chat
              </button>
              <button type="button" onClick={() => onRespond(item.id, "deny")}>
                Deny
              </button>
            </div>
          ) : (
            <p className="approval-result">{item.status === "approved" ? "Allowed" : "Denied"}</p>
          )}
        </div>
      );
    case "error":
      return <div className="msg-error">{item.message}</div>;
  }
}
