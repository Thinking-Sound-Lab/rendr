import { useLayoutEffect, useRef } from "react";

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
  const column = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  // Keep the newest output in view until the user scrolls up, even a little; reaching the bottom again resumes it.
  // Watching sizes, not `items`, also follows tall approval cards, opened tool output and the composer growing.
  useLayoutEffect(() => {
    const element = scroller.current!;
    let lastTop = element.scrollTop;
    const onScroll = () => {
      if (element.scrollHeight - element.scrollTop - element.clientHeight < 4) follow.current = true;
      else if (element.scrollTop < lastTop) follow.current = false;
      lastTop = element.scrollTop;
    };
    const observer = new ResizeObserver(() => {
      if (follow.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    observer.observe(column.current!);
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", onScroll);
    };
  }, []);

  const last = items.at(-1);
  // Sending a message brings the user back down to it.
  useLayoutEffect(() => {
    if (last?.kind === "user") follow.current = true;
  }, [last]);
  const waiting = running && (!last || last.kind === "user" || (last.kind === "tool" && last.status !== "running"));

  return (
    <div className="thread" ref={scroller}>
      <div className="thread-column" ref={column}>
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
