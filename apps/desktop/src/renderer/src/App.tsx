import { useCallback, useEffect, useReducer, useState } from "react";

import type { AccountStatus, ApprovalDecision, ApprovalMode, ChatAttachment, ProviderId, ProviderStatus } from "../../shared/api.ts";
import { Composer, type FollowUp, type ModelChoice, type QueuedMessage, type Restore, type SendMode } from "./components/chat/Composer.tsx";
import { keepApprovals } from "./components/chat/ModelMenu.tsx";
import type { QueuedAction } from "./components/chat/QueuedMessages.tsx";
import { Thread } from "./components/chat/Thread.tsx";
import { RightPanel } from "./components/layout/RightPanel.tsx";
import { Sidebar } from "./components/layout/Sidebar.tsx";
import { SettingsDialog } from "./components/settings/SettingsDialog.tsx";
import { useSaveChats } from "./hooks/useSaveChats.ts";
import { readable } from "./lib/errors.ts";
import { folderName, loadProjects, saveProjects } from "./lib/projects.ts";
import { load, save } from "./lib/storage.ts";
import { initialState, NEW_CHAT_TITLE, reducer, type Thread as ThreadState } from "./state/chat.ts";

const CHOICE_KEY = "rendr.modelChoice";
const FOLLOW_UP_KEY = "rendr.followUp";

/** The account a choice or chat runs with: each agent's usual sign-in has the agent's own id. */
function accountOf(choice: { provider: ProviderId; account?: string }): string {
  return choice.account ?? choice.provider;
}

function approvalsOf(choice: { approvals?: ApprovalMode }): ApprovalMode {
  return choice.approvals ?? "ask";
}

/** The saved model if its account still offers it, otherwise the first signed-in account's default model. */
function defaultChoice(providers: ProviderStatus[]): ModelChoice | null {
  try {
    const saved = JSON.parse(load(CHOICE_KEY) ?? "null") as ModelChoice | null;
    const account = saved && providers.find((p) => p.accountId === accountOf(saved) && p.ready);
    const model = account?.models.find((m) => m.id === saved?.model);
    if (saved && account && model) {
      return {
        ...saved,
        account: account.accountId,
        effort: saved.effort && model.efforts.includes(saved.effort) ? saved.effort : undefined,
        approvals: keepApprovals(model, saved.approvals),
      };
    }
  } catch {
    // Fall through to the defaults.
  }
  for (const provider of providers) {
    const model = provider.models.find((m) => m.isDefault) ?? provider.models[0];
    if (provider.ready && model) return { provider: provider.id, account: provider.accountId, model: model.id };
  }
  return null;
}

export function App() {
  const [{ projects, current }, setProjects] = useState(loadProjects);
  const [providers, setProviders] = useState<ProviderStatus[] | null>(null);
  const [choice, setChoice] = useState<ModelChoice | null>(null);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const [followUp, setFollowUp] = useState<FollowUp>(() => (load(FOLLOW_UP_KEY) === "queue" ? "queue" : "steer"));
  /** Messages waiting for each chat's reply to end, by chat id. */
  const [queues, setQueues] = useState<Record<string, QueuedMessage[]>>({});
  const [restore, setRestore] = useState<Restore | null>(null);
  const [checking, setChecking] = useState(false);
  const [accounts, setAccounts] = useState<AccountStatus[] | null>(null);

  useEffect(() => window.rendr.chat.onEvent((event) => dispatch({ type: "event", event })), []);
  useSaveChats(state.threads);
  useEffect(() => {
    window.rendr.history.list().then(
      (chats) => {
        dispatch({ type: "load", chats });
        // A saved chat brings its project back to the sidebar if it had dropped out.
        const missing = [...new Set(chats.map((chat) => chat.projectDir))].filter((dir) => !projects.includes(dir));
        if (missing.length === 0) return;
        const next = [...projects, ...missing];
        setProjects({ projects: next, current: current ?? next[0]! });
        saveProjects(next, current ?? next[0]!);
      },
      () => {},
    );
    // Once, at launch: later project changes are the user's own.
  }, []);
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
  // The open chat's project, or the one a new chat goes in.
  const projectDir = active?.projectDir ?? current;
  // The picker shows the open chat's model, or the model the next new chat will use.
  const shownChoice: ModelChoice | null = active
    ? { provider: active.provider, account: accountOf(active), model: active.model, effort: active.effort, approvals: active.approvals }
    : choice;

  // Settings lists every account; read when it opens.
  useEffect(() => {
    if (!settingsOpen) return;
    let cancelled = false;
    window.rendr.accounts.list().then(
      (list) => {
        if (!cancelled) setAccounts(list);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [settingsOpen]);

  // Each chat's next queued message goes when its reply ends.
  useEffect(() => {
    for (const [id, queue] of Object.entries(queues)) {
      const thread = state.threads[id];
      const next = queue[0];
      if (!thread || !next || thread.running) continue;
      setQueues((now) => ({ ...now, [id]: (now[id] ?? []).filter((message) => message.id !== next.id) }));
      void sendTo(thread, next.text, next.attachments);
    }
  }, [queues, state.threads]);

  /** After an account changes: the accounts, and each agent as new chats now use it. `refresh` asks the agents again. */
  async function reloadAgents(refresh: boolean) {
    const [list, agents] = await Promise.all([window.rendr.accounts.list(refresh), window.rendr.chat.providers(refresh)]);
    setAccounts(list);
    setProviders(agents);
    // A choice whose account is gone, or no longer offers its model, gives way to the default.
    setChoice((now) => {
      const account = now && agents.find((provider) => provider.accountId === accountOf(now));
      return now && account?.models.some((model) => model.id === now.model) ? now : defaultChoice(agents);
    });
  }

  /** Asks Claude and Codex again, e.g. after signing in from Terminal. */
  async function checkAgents() {
    setChecking(true);
    try {
      await reloadAgents(true);
    } finally {
      setChecking(false);
    }
  }

  function removeAccount({ account }: AccountStatus) {
    const message = `Remove ${account.name} from rendr? Chats running on it stop; their history stays. Its sign-in stays in ${account.dir}.`;
    if (!confirm(message)) return;
    window.rendr.accounts.remove(account.id).then(
      () => reloadAgents(false),
      (error) => alert(readable(error)),
    );
  }

  function select(id: string) {
    dispatch({ type: "select", id });
  }

  function addError(threadId: string, message: string) {
    dispatch({ type: "event", event: { type: "item", threadId, item: { kind: "error", id: crypto.randomUUID(), message } } });
  }

  function createThread(next: ModelChoice, dir: string): ThreadState {
    const thread: ThreadState = {
      id: crypto.randomUUID(),
      title: NEW_CHAT_TITLE,
      projectDir: dir,
      provider: next.provider,
      model: next.model,
      effort: next.effort,
      approvals: next.approvals,
      // A chat stays with the account it started on, even after new chats switch to another.
      account: accountOf(next),
      createdAt: Date.now(),
      items: [],
      connected: false,
      running: false,
    };
    dispatch({ type: "create", thread });
    return thread;
  }

  /** Opens a new chat in `dir`; it joins the sidebar when its first message is sent. */
  function newChat(dir = projectDir) {
    if (!dir) return;
    setSettingsOpen(false);
    setProjects({ projects, current: dir });
    saveProjects(projects, dir);
    dispatch({ type: "select", id: null });
  }

  async function addProject() {
    const dir = await window.rendr.chooseProject();
    if (!dir) return;
    const next = [dir, ...projects.filter((project) => project !== dir)];
    setProjects({ projects: next, current: dir });
    saveProjects(next, dir);
    dispatch({ type: "select", id: null });
  }

  async function choose(next: ModelChoice) {
    setChoice(next);
    save(CHOICE_KEY, JSON.stringify(next));
    if (!active) return;
    // A chat that has talked to an agent, now or in an earlier launch, stays with that agent.
    const started = active.connected || active.agentSessionId !== undefined;
    const otherAccount = accountOf(active) !== accountOf(next);
    if (started && active.provider !== next.provider) {
      // The other agent can't continue this conversation, so the next message starts a new chat with it.
      newChat(active.projectDir);
    } else if (!active.connected) {
      dispatch({ type: "update", id: active.id, patch: next });
    } else if (otherAccount) {
      // An agent's accounts share their conversations, so this chat moves: its next message continues it on the other account.
      void window.rendr.chat.close(active.id);
      dispatch({
        type: "update",
        id: active.id,
        patch: { account: accountOf(next), model: next.model, effort: next.effort, approvals: next.approvals, connected: false },
      });
    } else {
      dispatch({ type: "update", id: active.id, patch: { model: next.model, effort: next.effort, approvals: next.approvals } });
      try {
        if (next.model !== active.model) await window.rendr.chat.setModel(active.id, next.model);
        if (next.effort && next.effort !== active.effort) await window.rendr.chat.setEffort(active.id, next.effort);
      } catch (error) {
        addError(active.id, readable(error));
      }
      if (approvalsOf(next) !== approvalsOf(active)) {
        try {
          await window.rendr.chat.setApprovals(active.id, approvalsOf(next));
        } catch (error) {
          // The agent kept its mode, so the chat shows that one.
          dispatch({ type: "update", id: active.id, patch: { approvals: active.approvals } });
          addError(active.id, readable(error));
        }
      }
    }
  }

  /** While the agent works, a message steers it or joins the chat's queue, as `mode` says. */
  async function send(text: string, attachments: ChatAttachment[], mode: SendMode) {
    if (mode === "queue" && active?.running) {
      const message = { id: crypto.randomUUID(), text, attachments };
      setQueues((now) => ({ ...now, [active.id]: [...(now[active.id] ?? []), message] }));
      return;
    }
    if (!projectDir || !shownChoice) return;
    await sendTo(active ?? createThread(shownChoice, projectDir), text, attachments);
  }

  /** Sends to `thread`, starting its agent first if it isn't yet. While the agent works, the message steers it. */
  async function sendTo(thread: ThreadState, text: string, attachments: ChatAttachment[]) {
    // Working from now, so the chat's queue waits for this message's reply.
    dispatch({ type: "update", id: thread.id, patch: { connected: true, running: true } });
    if (!thread.connected) {
      try {
        await window.rendr.chat.start({
          threadId: thread.id,
          provider: thread.provider,
          model: thread.model,
          effort: thread.effort,
          approvals: thread.approvals,
          account: thread.account,
          cwd: thread.projectDir,
          // A saved chat continues the agent's own conversation, so it remembers everything above.
          resume: thread.agentSessionId,
        });
      } catch (error) {
        dispatch({ type: "update", id: thread.id, patch: { connected: false, running: false } });
        addError(thread.id, `Couldn't start the agent: ${readable(error)}`);
        return;
      }
    }
    await window.rendr.chat.send(thread.id, text, attachments);
  }

  function queuedAction(action: QueuedAction, messageId: string) {
    if (!active) return;
    const message = queues[active.id]?.find((queued) => queued.id === messageId);
    if (!message) return;
    setQueues((now) => ({ ...now, [active.id]: (now[active.id] ?? []).filter((queued) => queued.id !== messageId) }));
    if (action === "send-now") void sendTo(active, message.text, message.attachments);
    else if (action === "edit") setRestore({ id: Date.now(), text: message.text, attachments: message.attachments });
  }

  /** Stops the reply under way. Messages queued behind it go back in the composer rather than out. */
  function stop() {
    if (!active) return;
    const queued = queues[active.id] ?? [];
    if (queued.length > 0) {
      setQueues((now) => ({ ...now, [active.id]: [] }));
      setRestore({
        id: Date.now(),
        text: queued.map((message) => message.text).filter(Boolean).join("\n\n"),
        attachments: queued.flatMap((message) => message.attachments),
      });
    }
    void window.rendr.chat.interrupt(active.id);
  }

  function chooseFollowUp(next: FollowUp) {
    setFollowUp(next);
    save(FOLLOW_UP_KEY, next);
  }

  /** Stops its agent and forgets the chat; the agent's own copy of the conversation stays. */
  function deleteChat(id: string) {
    const thread = state.threads[id];
    if (!thread) return;
    setQueues(({ [id]: _dropped, ...rest }) => rest);
    // A chat with nothing in it was never saved, and goes without asking.
    if (thread.items.length === 0) return dispatch({ type: "delete", id });
    if (!confirm(`Delete “${thread.title}”? This can't be undone.`)) return;
    dispatch({ type: "delete", id });
    void (async () => {
      try {
        await window.rendr.chat.close(id);
        await window.rendr.history.delete(id);
      } catch (error) {
        alert(`Couldn't delete the saved copy of this chat, so it comes back next launch: ${readable(error)}`);
      }
    })();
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
        <button type="button" className="primary" onClick={addProject}>
          Choose folder…
        </button>
      </div>
    );
  }

  const composer = (
    <Composer
      providers={providers}
      choice={shownChoice}
      account={shownChoice ? accountOf(shownChoice) : undefined}
      running={active?.running ?? false}
      followUp={followUp}
      queued={active ? (queues[active.id] ?? []) : []}
      restore={restore}
      onChoose={choose}
      onSend={(text, attachments, mode) => void send(text, attachments, mode)}
      onQueued={queuedAction}
      onRestored={() => setRestore(null)}
      onStop={stop}
    />
  );

  return (
    <div className="app">
      <Sidebar
        state={state}
        projects={projects}
        onNewChat={newChat}
        onSelect={select}
        onDelete={deleteChat}
        onAddProject={addProject}
        settingsOpen={settingsOpen}
        settingsAlert={providers?.some((provider) => !provider.ready) ?? false}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <main className="main">
        <header className="main-header">
          <span className="main-title">{active?.title ?? NEW_CHAT_TITLE}</span>
          <span className="main-project" title={projectDir}>
            {folderName(projectDir)}
          </span>
        </header>
        {active && active.items.length > 0 ? (
          <>
            <Thread key={active.id} items={active.items} running={active.running} onRespond={respond} />
            {composer}
          </>
        ) : (
          // A new chat starts in the middle; the composer moves to the bottom once there's a conversation.
          <div className="empty-chat">
            <h1>What should we make?</h1>
            <p>Describe a what-if scene. The agent builds it in Blender, and you can check it before rendering.</p>
            {composer}
          </div>
        )}
      </main>
      <RightPanel projectDir={projectDir} thread={active} />
      {settingsOpen && (
        <SettingsDialog
          accounts={accounts}
          checking={checking}
          onCheckAgain={() => void checkAgents()}
          onRemove={removeAccount}
          onChanged={() => void reloadAgents(false)}
          followUp={followUp}
          onFollowUp={chooseFollowUp}
          onClose={closeSettings}
        />
      )}
    </div>
  );
}
