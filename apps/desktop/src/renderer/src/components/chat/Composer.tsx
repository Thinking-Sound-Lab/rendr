import { useEffect, useState, type KeyboardEvent } from "react";

import type { ApprovalMode, ChatAttachment, ProviderId, ProviderStatus } from "../../../../shared/api.ts";
import { ArrowUpIcon, CloseIcon, FileIcon, PlusIcon, QueueIcon, SteerIcon, StopIcon } from "../icons.tsx";
import { ApprovalMenu } from "./ApprovalMenu.tsx";
import { ModelMenu } from "./ModelMenu.tsx";
import { QueuedMessages, type QueuedAction } from "./QueuedMessages.tsx";
import { UsageMeter } from "./UsageMeter.tsx";

export interface ModelChoice {
  provider: ProviderId;
  /** The account the agent runs with; the agent's usual sign-in (its id equals `provider`) when left out. */
  account?: string;
  model: string;
  /** One of the model's effort levels; the agent's default when left out. */
  effort?: string;
  /** "ask" when left out; "auto" only for a model that can run in auto mode. */
  approvals?: ApprovalMode;
}

/**
 * What a message sent while the agent works does: joins the reply under way (steer), or waits for it to end
 * (queue). The other one is a ⌘ away (after T3 Code's follow-up behavior).
 */
export type FollowUp = "steer" | "queue";

/** "send" when the agent isn't working. */
export type SendMode = "send" | FollowUp;

/** A message waiting for the agent's reply to end. */
export interface QueuedMessage {
  id: string;
  text: string;
  attachments: ChatAttachment[];
}

/** Text and files put back in the composer: a queued message to edit, or the queue when the agent is stopped. */
export interface Restore {
  /** New for each restore. */
  id: number;
  text: string;
  attachments: ChatAttachment[];
}

interface Props {
  providers: ProviderStatus[] | null;
  choice: ModelChoice | null;
  /** The account the chat runs with, for its usage limits. */
  account: string | undefined;
  running: boolean;
  followUp: FollowUp;
  queued: QueuedMessage[];
  restore: Restore | null;
  onChoose(choice: ModelChoice): void;
  onSend(text: string, attachments: ChatAttachment[], mode: SendMode): void;
  onQueued(action: QueuedAction, id: string): void;
  /** `restore` is in the box, so it isn't put there again when the composer moves. */
  onRestored(): void;
  onStop(): void;
}

const isMac = navigator.platform.startsWith("Mac");
const KEY = isMac ? "⌘" : "Ctrl";

/** The most files one message takes; the main process checks the same. */
const MAX_FILES = 20;

interface Draft {
  key: string;
  name: string;
  attachment: ChatAttachment;
}

function fileName(path: string): string {
  return path.split("/").pop() || path;
}

export function Composer(props: Props) {
  const { providers, choice, account, running, followUp, queued, restore, onChoose, onSend, onQueued, onRestored, onStop } = props;
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [dragging, setDragging] = useState(false);
  const hasContent = Boolean(text.trim()) || drafts.length > 0;
  const canSend = hasContent && Boolean(choice);
  const other: FollowUp = followUp === "steer" ? "queue" : "steer";

  function add(next: Draft[]) {
    setDrafts((now) => [...now, ...next].slice(0, MAX_FILES));
  }

  async function choose() {
    const paths = await window.rendr.chooseFiles();
    add(paths.map((path) => ({ key: crypto.randomUUID(), name: fileName(path), attachment: { path } })));
  }

  /** Dropped or pasted files: by path when they're on disk, by their bytes when they aren't (a pasted screenshot). */
  async function addFiles(files: File[]) {
    const added = await Promise.all(
      files.map(async (file): Promise<Draft> => {
        const path = window.rendr.pathForFile(file);
        if (path) return { key: crypto.randomUUID(), name: fileName(path), attachment: { path } };
        const name = file.name || "pasted-image.png";
        return { key: crypto.randomUUID(), name, attachment: { name, data: new Uint8Array(await file.arrayBuffer()) } };
      }),
    );
    add(added);
  }

  // Files dropped anywhere in the window attach to the message, as in Claude's app.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setDragging(true);
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event) || --depth > 0) return;
      depth = 0;
      setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      depth = 0;
      setDragging(false);
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length) void addFiles(files);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // Put back in the box: what's already typed stays, above it.
  useEffect(() => {
    if (!restore) return;
    setText((now) => (now.trim() ? `${now.trimEnd()}\n\n${restore.text}` : restore.text));
    add(
      restore.attachments.map((attachment) => ({
        key: crypto.randomUUID(),
        name: "path" in attachment ? fileName(attachment.path) : attachment.name,
        attachment,
      })),
    );
    onRestored();
  }, [restore]);

  /** `alternate`: ⌘ was held, so a message sent while the agent works does the other follow-up. */
  function send(alternate: boolean) {
    if (!canSend) return;
    onSend(text.trim(), drafts.map((draft) => draft.attachment), !running ? "send" : alternate ? other : followUp);
    setText("");
    setDrafts([]);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(event.metaKey || event.ctrlKey);
    }
  }

  const followUpLabel = followUp === "steer" ? "Send into the reply under way" : "Queue for when the reply ends";
  const followUpHint = `${followUpLabel} (${KEY}-click or ${KEY}↩ to ${other})`;

  return (
    <div className="composer">
      {queued.length > 0 && <QueuedMessages queued={queued} onAction={onQueued} />}
      <div className={dragging ? "composer-box composer-dragging" : "composer-box"}>
        {drafts.length > 0 && (
          <div className="composer-files">
            {drafts.map((draft) => (
              <span key={draft.key} className="file-chip" title={"path" in draft.attachment ? draft.attachment.path : draft.name}>
                <FileIcon size={14} />
                <span className="truncate">{draft.name}</span>
                <button
                  type="button"
                  className="file-chip-remove"
                  onClick={() => setDrafts((now) => now.filter((other) => other.key !== draft.key))}
                  aria-label={`Remove ${draft.name}`}
                >
                  <CloseIcon size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="composer-row">
          <button type="button" className="attach" onClick={() => void choose()} title="Attach files" aria-label="Attach files">
            <PlusIcon />
          </button>
          <textarea
            className="composer-input"
            rows={1}
            placeholder={
              !choice
                ? "Waiting for Claude and Codex…"
                : running
                  ? followUp === "steer"
                    ? `Add to what the agent's doing (${KEY}↩ to queue)…`
                    : `Queue a message for when it's done (${KEY}↩ to steer)…`
                  : "Describe a scene, or ask for changes…"
            }
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={(event) => {
              const files = [...event.clipboardData.files];
              if (files.length === 0) return;
              event.preventDefault();
              void addFiles(files);
            }}
            autoFocus
          />
          {running && (
            <button type="button" className="send stop" onClick={onStop} title="Stop" aria-label="Stop">
              <StopIcon />
            </button>
          )}
          {/* While the agent works, typing a message brings back a send button that steers or queues it. */}
          {(!running || hasContent) && (
            <button
              type="button"
              className="send"
              onClick={(event) => send(event.metaKey || event.ctrlKey)}
              disabled={!canSend}
              title={running ? followUpHint : "Send"}
              aria-label={running ? followUpLabel : "Send"}
            >
              {!running ? <ArrowUpIcon /> : followUp === "steer" ? <SteerIcon /> : <QueueIcon />}
            </button>
          )}
        </div>
      </div>
      <div className="composer-footer">
        <ApprovalMenu providers={providers} choice={choice} onChoose={onChoose} />
        <ModelMenu providers={providers} choice={choice} onChoose={onChoose} />
        <UsageMeter provider={choice?.provider} account={account} running={running} />
      </div>
    </div>
  );
}
