import { useEffect, useState } from "react";

import type { AccountStatus, AgentAccount, ProviderId } from "../../../../shared/api.ts";
import { readable } from "../../lib/errors.ts";
import { CloseIcon } from "../icons.tsx";
import { SignInCommand } from "./SignInCommand.tsx";

const STEPS = ["Agent", "Name", "Sign in"] as const;

const AGENTS: Array<{ id: ProviderId; label: string; detail: string }> = [
  { id: "claude", label: "Claude", detail: "Signs in with Claude Code's own login, in Terminal." },
  { id: "codex", label: "Codex", detail: "Signs in with ChatGPT, in your browser. Shares your Codex setup and chats." },
];

/** Adds an account in three steps, as T3 Code does: the agent, a name, then signing in. */
export function AddAccountDialog({ onClose }: { onClose(): void }) {
  const [step, setStep] = useState(0);
  const [agent, setAgent] = useState<ProviderId>("codex");
  const [name, setName] = useState("");
  const [account, setAccount] = useState<AgentAccount | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function create() {
    setError(null);
    try {
      setAccount(await window.rendr.accounts.add(agent, name.trim()));
      setStep(2);
    } catch (problem) {
      setError(readable(problem));
    }
  }

  return (
    <div className="dialog-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal aria-label="Add account">
        <header className="dialog-header">
          <h2>Add account</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        <ol className="wizard-steps">
          {STEPS.map((label, index) => (
            <li key={label} className={index === step ? "wizard-step wizard-step-current" : index < step ? "wizard-step wizard-step-done" : "wizard-step"}>
              <span className="wizard-step-number">{index + 1}</span>
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <>
            <div className="agent-options" role="radiogroup" aria-label="Agent">
              {AGENTS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={agent === option.id}
                  className={agent === option.id ? "agent-option agent-option-chosen" : "agent-option"}
                  onClick={() => setAgent(option.id)}
                >
                  <span className="settings-title">{option.label}</span>
                  <span className="settings-description">{option.detail}</span>
                </button>
              ))}
            </div>
            <footer className="dialog-footer">
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="primary" onClick={() => setStep(1)}>
                Continue
              </button>
            </footer>
          </>
        )}

        {step === 1 && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) void create();
            }}
          >
            <label className="dialog-field">
              <span className="settings-subtitle">Name</span>
              <input
                className="settings-input"
                placeholder="e.g. Work"
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
                autoFocus
              />
              <span className="settings-description">Shown in the model menu, to tell this account from the others.</span>
            </label>
            {error && <p className="problem dialog-problem">{error}</p>}
            <footer className="dialog-footer">
              <button type="button" onClick={() => setStep(0)}>
                Back
              </button>
              <button type="submit" className="primary" disabled={!name.trim()}>
                Continue to sign-in
              </button>
            </footer>
          </form>
        )}

        {step === 2 && account && <SignInStep account={account} onDone={onClose} />}
      </div>
    </div>
  );
}

/** Codex signs in from the app, in the browser; Claude's login runs in Terminal, as Anthropic requires. */
function SignInStep({ account, onDone }: { account: AgentAccount; onDone(): void }) {
  const [state, setState] = useState<"idle" | "waiting" | "checking" | "signed-in" | "not-yet">("idle");
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    setState("checking");
    const found = (await window.rendr.accounts.list(true)).find((entry) => entry.account.id === account.id) ?? null;
    setStatus(found);
    setState(found?.status.ready ? "signed-in" : "not-yet");
  }

  async function signInWithChatGpt() {
    setError(null);
    setState("waiting");
    try {
      await window.rendr.accounts.signIn(account.id);
      await check();
    } catch (problem) {
      setError(readable(problem));
      setState("idle");
    }
  }

  useEffect(() => {
    // The account's status carries its Terminal command, for Claude.
    void window.rendr.accounts.list().then((list) => setStatus(list.find((entry) => entry.account.id === account.id) ?? null));
    // Closing the dialog mid-way stops the browser sign-in Codex is waiting for.
    return () => void window.rendr.accounts.cancelSignIn(account.id).catch(() => {});
  }, [account.id]);

  const signedIn = state === "signed-in" && status;
  return (
    <>
      <div className="dialog-body">
        {signedIn ? (
          <p className="dialog-success">
            <span className="dot dot-ready" /> {account.name} is signed in as {status.status.account}.
          </p>
        ) : account.provider === "codex" ? (
          <>
            <p className="settings-description">Sign in with the ChatGPT account you want for {account.name}.</p>
            {state === "waiting" ? (
              <p className="dialog-waiting">Finish signing in in your browser…</p>
            ) : (
              <button type="button" className="primary dialog-action" onClick={() => void signInWithChatGpt()} disabled={state === "checking"}>
                Open ChatGPT sign-in
              </button>
            )}
          </>
        ) : (
          <>
            <p className="settings-description">Run this in Terminal and sign in with the Claude account you want for {account.name}:</p>
            {status && <SignInCommand command={status.signIn} />}
            <button type="button" className="dialog-action" onClick={() => void check()} disabled={state === "checking"}>
              {state === "checking" ? "Checking…" : "Check sign-in"}
            </button>
            {state === "not-yet" && <p className="hint">Not signed in yet. Finish the login in Terminal, then check again.</p>}
          </>
        )}
        {error && <p className="problem dialog-problem">{error}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className={signedIn ? "primary" : undefined} onClick={onDone}>
          {signedIn ? "Done" : "Skip for now"}
        </button>
      </footer>
    </>
  );
}
