import { useEffect, useReducer, useState } from "react";

import type { ApprovalDecision, ProviderStatus } from "../../shared/api.ts";
import { Composer, type ModelChoice } from "./components/chat/Composer.tsx";
import { Thread } from "./components/chat/Thread.tsx";
import { RightPanel } from "./components/layout/RightPanel.tsx";
import { Sidebar } from "./components/layout/Sidebar.tsx";
import { readable } from "./lib/errors.ts";
import { load, save } from "./lib/storage.ts";
import { initialState, NEW_CHAT_TITLE, reducer, type Thread as ThreadState } from "./state/chat.ts";

const PROJECT_KEY = "rendr.projectDir";
const CHOICE_KEY = "rendr.modelChoice";

/** The saved model if it's still available, otherwise the first available agent's default model. */
function defaultChoice(providers: ProviderStatus[]): ModelChoice | null {
  try {
    const saved = JSON.parse(load(CHOICE_KEY) ?? "null") as ModelChoice | null;
    const provider = providers.find((p) => p.id === saved?.provider && p.ready);
    if (saved && provider?.models.some((model) => model.id === saved.model)) return saved;
  } catch {
    // Fall through to the defaults.
  }
  for (const provider of providers) {
    const model = provider.models.find((m) => m.isDefault) ?? provider.models[0];
    if (provider.ready && model) return { provider: provider.id, model: model.id };
  }
  return null;
}

export function App() {
  const [projectDir, setProjectDir] = useState<string | null>(() => load(PROJECT_KEY));
  const [providers, setProviders] = useState<ProviderStatus[] | null>(null);
  const [choice, setChoice] = useState<ModelChoice | null>(null);
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => window.rendr.chat.onEvent((event) => dispatch({ type: "event", event })), []);
  useEffect(() => {
    let cancelled = false;
    void window.rendr.chat.providers().then((list) => {
      if (cancelled) return;
      setProviders(list);
      setChoice(defaultChoice(list));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const active = state.activeId ? (state.threads[state.activeId] ?? null) : null;
  // The picker shows the open chat's model, or the model the next new chat will use.
  const shownChoice = active ? { provider: active.provider, model: active.model } : choice;

  function addError(threadId: string, message: string) {
    dispatch({ type: "event", event: { type: "item", threadId, item: { kind: "error", id: crypto.randomUUID(), message } } });
  }

  function createThread(next: ModelChoice): ThreadState {
    const thread: ThreadState = {
      id: crypto.randomUUID(),
      title: NEW_CHAT_TITLE,
      provider: next.provider,
      model: next.model,
      items: [],
      connected: false,
      running: false,
    };
    dispatch({ type: "create", thread });
    return thread;
  }

  function newChat() {
    if (active && active.items.length === 0) return;
    if (choice) createThread(choice);
  }

  async function chooseProject() {
    const dir = await window.rendr.chooseProject();
    if (!dir) return;
    save(PROJECT_KEY, dir);
    setProjectDir(dir);
  }

  async function choose(next: ModelChoice) {
    setChoice(next);
    save(CHOICE_KEY, JSON.stringify(next));
    if (!active) return;
    if (!active.connected) {
      dispatch({ type: "update", id: active.id, patch: next });
    } else if (active.provider === next.provider) {
      dispatch({ type: "update", id: active.id, patch: { model: next.model } });
      await window.rendr.chat.setModel(active.id, next.model).catch((error) => addError(active.id, readable(error)));
    } else {
      // A different agent continues in a new chat; this one keeps its history.
      createThread(next);
    }
  }

  async function send(text: string) {
    if (!projectDir || !shownChoice) return;
    const thread = active ?? createThread(shownChoice);
    if (!thread.connected) {
      dispatch({ type: "update", id: thread.id, patch: { connected: true, running: true } });
      try {
        await window.rendr.chat.start({ threadId: thread.id, provider: thread.provider, model: thread.model, cwd: projectDir });
      } catch (error) {
        dispatch({ type: "update", id: thread.id, patch: { connected: false, running: false } });
        addError(thread.id, `Couldn't start the agent: ${readable(error)}`);
        return;
      }
    }
    await window.rendr.chat.send(thread.id, text);
  }

  function respond(approvalId: string, decision: ApprovalDecision) {
    if (active) void window.rendr.chat.respond(active.id, approvalId, decision);
  }

  if (!projectDir) {
    return (
      <div className="welcome">
        <div className="welcome-drag" />
        <h1>Choose a project folder</h1>
        <p>Claude and Codex work in this folder. Keep your .blend files and AGENTS.md here.</p>
        <button type="button" className="primary" onClick={chooseProject}>
          Choose folder…
        </button>
      </div>
    );
  }

  return (
    <div className="app">
      <Sidebar
        state={state}
        projectDir={projectDir}
        onNewChat={newChat}
        onSelect={(id) => dispatch({ type: "select", id })}
        onChangeProject={chooseProject}
      />
      <main className="main">
        <header className="main-header">
          <span className="main-title">{active?.title ?? NEW_CHAT_TITLE}</span>
        </header>
        {active && active.items.length > 0 ? (
          <Thread items={active.items} running={active.running} onRespond={respond} />
        ) : (
          <div className="empty-chat">
            <h1>What should we make?</h1>
            <p>Describe a what-if scene. The agent builds it in Blender, and you can check it before rendering.</p>
          </div>
        )}
        <Composer
          providers={providers}
          choice={shownChoice}
          running={active?.running ?? false}
          onChoose={choose}
          onSend={(text) => void send(text)}
          onStop={() => active && void window.rendr.chat.interrupt(active.id)}
        />
      </main>
      <RightPanel projectDir={projectDir} providers={providers} thread={active} />
    </div>
  );
}
