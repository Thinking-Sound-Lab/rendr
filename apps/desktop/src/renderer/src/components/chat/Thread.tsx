import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";

import { imageUrl, type ApprovalDecision, type ChatItem } from "../../../../shared/api.ts";
import { liveLabel, summarize, toBlocks, type Step } from "../../lib/steps.ts";
import { ArrowUpIcon, ChevronIcon, FileIcon, ShieldIcon } from "../icons.tsx";
import { MarkdownText } from "./Markdown.tsx";

interface Props {
  items: ChatItem[];
  running: boolean;
  onRespond(approvalId: string, decision: ApprovalDecision): void;
}

/** The conversation: messages, with the steps between them folded into one line each, and open approvals. */
export function Thread({ items, running, onRespond }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  // Scrolled up from the newest output, so the button that goes back down shows.
  const [away, setAway] = useState(false);
  const [viewing, setViewing] = useState<Picture | null>(null);

  // Keep the newest output in view until the user scrolls up, even a little; reaching the bottom again resumes it.
  // Watching sizes, not `items`, also follows tall approval cards, opened tool output and the composer growing.
  useLayoutEffect(() => {
    const element = scroller.current!;
    let lastTop = element.scrollTop;
    const onScroll = () => {
      if (element.scrollHeight - element.scrollTop - element.clientHeight < 4) follow.current = true;
      else if (element.scrollTop < lastTop) follow.current = false;
      lastTop = element.scrollTop;
      setAway(!follow.current);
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

  function goToEnd() {
    const element = scroller.current!;
    follow.current = true;
    setAway(false);
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }

  const blocks = toBlocks(items);
  const lastBlock = blocks.at(-1);
  // Until the agent's first step or words; after that, its steps row shows what it's doing.
  const waiting = running && (!lastBlock || (lastBlock.kind === "item" && lastBlock.item.kind === "user"));

  return (
    <div className="thread-area">
      <div className="thread" ref={scroller}>
        <div className="thread-column" ref={column}>
          {blocks.map((block) =>
            block.kind === "steps" ? (
              <Fragment key={block.id}>
                <Steps steps={block.steps} live={running && block === lastBlock} />
                <StepPictures steps={block.steps} onOpen={setViewing} />
              </Fragment>
            ) : (
              <Row key={block.item.id} item={block.item} onRespond={onRespond} />
            ),
          )}
          {waiting && <div className="working">Working…</div>}
        </div>
      </div>
      {away && (
        <button type="button" className="scroll-down" onClick={goToEnd} title="Go to the newest message" aria-label="Go to the newest message">
          <ArrowUpIcon className="icon arrow-down" />
        </button>
      )}
      {viewing && <PictureViewer picture={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

/** An image a step looked at or made; `version` is the step, so a picture redone and looked at again is fresh. */
interface Picture {
  path: string;
  version: string;
}

function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

/** The pictures the agent looked at or made in these steps, shown without opening them (after T3 Code). */
function StepPictures({ steps, onOpen }: { steps: Step[]; onOpen(picture: Picture): void }) {
  const pictures = new Map<string, Picture>();
  for (const step of steps) if (step.kind === "tool" && step.image) pictures.set(step.image, { path: step.image, version: step.id });
  if (pictures.size === 0) return null;
  return (
    <div className="step-pictures">
      {[...pictures.values()].map((picture) => (
        <Thumbnail key={picture.path} picture={picture} onOpen={onOpen} />
      ))}
    </div>
  );
}

function Thumbnail({ picture, onOpen }: { picture: Picture; onOpen(picture: Picture): void }) {
  // Gone since (an agent's scratch file, say): nothing to show.
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    <button type="button" className="step-picture" onClick={() => onOpen(picture)} title={fileName(picture.path)}>
      <img
        src={imageUrl(picture.path, picture.version)}
        alt={fileName(picture.path)}
        loading="lazy"
        decoding="async"
        onError={() => setMissing(true)}
      />
    </button>
  );
}

/** One picture, as large as the window allows; a click or Escape closes it. */
function PictureViewer({ picture, onClose }: { picture: Picture; onClose(): void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return (
    <div className="picture-viewer" role="dialog" aria-modal aria-label={fileName(picture.path)} onClick={onClose}>
      <img src={imageUrl(picture.path, picture.version)} alt={fileName(picture.path)} />
      <div className="picture-viewer-name" title={picture.path}>
        {fileName(picture.path)}
      </div>
    </div>
  );
}

/** The steps between two messages, as one line that opens to list them. While under way, it names the current one. */
function Steps({ steps, live }: { steps: Step[]; live: boolean }) {
  const failed = steps.filter((step) => step.kind === "tool" && step.status === "failed").length;
  const current = live ? liveLabel(steps) : undefined;
  return (
    <details className={live ? "steps steps-live" : "steps"}>
      <summary>
        {live && <span className="steps-pulse" aria-hidden />}
        <span className="steps-label">{current ? `${current}…` : summarize(steps)}</span>
        {failed > 0 && <span className="steps-failed">{failed} failed</span>}
        <ChevronIcon open={false} />
      </summary>
      <div className="steps-list">
        {steps.map((step) => (
          <StepRow key={step.id} step={step} />
        ))}
      </div>
    </details>
  );
}

function StepRow({ step }: { step: Step }) {
  if (step.kind === "reasoning") {
    return (
      <details className="step">
        <summary>
          <span className="step-title">{step.streaming ? "Thinking…" : "Thought"}</span>
        </summary>
        <div className="reasoning-text">{step.text}</div>
      </details>
    );
  }
  return (
    <details className={`step step-${step.status}`}>
      <summary>
        <span className="step-dot" aria-hidden />
        <span className="step-title">{step.title}</span>
      </summary>
      {step.detail && <pre className="tool-pre">{step.detail}</pre>}
      {step.output && <pre className="tool-pre tool-output">{step.output}</pre>}
    </details>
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
      return (
        <div className="msg-assistant">
          <MarkdownText text={item.text} />
        </div>
      );
    case "approval":
      // Only open ones reach here; answered ones fold into their step.
      return (
        <div className="approval" role="group" aria-label={item.title}>
          <p className="approval-title">
            <ShieldIcon size={14} />
            {item.title}
          </p>
          {item.detail && <pre className="approval-detail">{item.detail}</pre>}
          {item.reason && <p className="approval-reason">{item.reason}</p>}
          <div className="approval-actions">
            <button type="button" className="primary" onClick={() => onRespond(item.id, "allow")}>
              Allow
            </button>
            <button type="button" onClick={() => onRespond(item.id, "allowForSession")}>
              Allow for this chat
            </button>
            <button type="button" onClick={() => onRespond(item.id, "deny")}>
              Deny
            </button>
          </div>
        </div>
      );
    case "error":
      return <div className="msg-error">{item.message}</div>;
    default:
      return null;
  }
}
