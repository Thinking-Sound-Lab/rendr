import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { ProviderId, ProviderStatus } from "../../../../shared/api.ts";

export interface ModelChoice {
  provider: ProviderId;
  model: string;
}

interface Props {
  providers: ProviderStatus[] | null;
  choice: ModelChoice | null;
  running: boolean;
  onChoose(choice: ModelChoice): void;
  onSend(text: string): void;
  onStop(): void;
}

export function choiceKey({ provider, model }: ModelChoice): string {
  return `${provider}:${model}`;
}

function parseChoice(key: string): ModelChoice {
  const [provider, ...model] = key.split(":");
  return { provider: provider as ProviderId, model: model.join(":") };
}

export function Composer({ providers, choice, running, onChoose, onSend, onStop }: Props) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, up to a limit.
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 240)}px`;
  }, [text]);

  const canSend = Boolean(text.trim()) && Boolean(choice) && !running;

  function send() {
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  return (
    <div className="composer">
      <div className="composer-box">
        <textarea
          ref={input}
          className="composer-input"
          rows={1}
          placeholder={choice ? "Describe a scene, or ask for changes…" : "Waiting for Claude and Codex…"}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          autoFocus
        />
        <div className="composer-bar">
          <select
            className="model-picker"
            aria-label="Model"
            value={choice ? choiceKey(choice) : ""}
            onChange={(event) => onChoose(parseChoice(event.target.value))}
            disabled={!providers}
          >
            {!providers && <option value="">Checking agents…</option>}
            {providers?.map((provider) => (
              <optgroup key={provider.id} label={provider.ready ? provider.label : `${provider.label} (not available)`}>
                {provider.models.map((model) => (
                  <option key={model.id} value={choiceKey({ provider: provider.id, model: model.id })} disabled={!provider.ready}>
                    {provider.label} · {model.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {running ? (
            <button type="button" className="send stop" onClick={onStop} aria-label="Stop">
              Stop
            </button>
          ) : (
            <button type="button" className="send primary" onClick={send} disabled={!canSend} aria-label="Send">
              Send
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
