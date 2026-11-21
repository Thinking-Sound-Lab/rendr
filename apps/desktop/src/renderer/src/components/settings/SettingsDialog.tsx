import { useEffect, useState } from "react";

import type { AccountStatus, ProviderId } from "../../../../shared/api.ts";
import { readable } from "../../lib/errors.ts";
import type { FollowUp } from "../chat/Composer.tsx";
import { CloseIcon, PlusIcon } from "../icons.tsx";
import { AddAccountDialog } from "./AddAccountDialog.tsx";
import { SignInCommand } from "./SignInCommand.tsx";

interface Props {
  accounts: AccountStatus[] | null;
  checking: boolean;
  onCheckAgain(): void;
  onRemove(account: AccountStatus): void;
  /** An account was added or signed in. */
  onChanged(): void;
  followUp: FollowUp;
  onFollowUp(followUp: FollowUp): void;
  onClose(): void;
}

const AGENTS: Array<{ id: ProviderId; label: string }> = [
  { id: "claude", label: "Claude" },
  { id: "codex", label: "Codex" },
];

const SECTIONS = [
  { id: "agents", label: "Agents" },
  { id: "chat", label: "Chat" },
] as const;

const FOLLOW_UPS: Array<{ id: FollowUp; label: string; description: string }> = [
  { id: "steer", label: "Steer", description: "The message joins the reply under way, at the agent's next step." },
  { id: "queue", label: "Queue", description: "The message waits, and goes when the agent's reply ends." },
];

/**
 * App settings, over the app (after T3 Code's settings dialog): sections on the left, the chosen one on the
 * right. Opened from the sidebar's footer; Escape or a click outside closes it.
 */
export function SettingsDialog({ accounts, checking, onCheckAgain, onRemove, onChanged, followUp, onFollowUp, onClose }: Props) {
  const [section, setSection] = useState<(typeof SECTIONS)[number]["id"]>("agents");
  const [adding, setAdding] = useState(false);

  // The add-account wizard, when open, takes Escape for itself.
  useEffect(() => {
    if (adding) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [adding, onClose]);

  return (
    <>
      <div className="dialog-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
        <div className="settings-dialog" role="dialog" aria-modal aria-label="Settings">
          <nav className="settings-nav">
            <div className="settings-nav-title">Settings</div>
            {SECTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={option.id === section ? "settings-nav-item settings-nav-current" : "settings-nav-item"}
                onClick={() => setSection(option.id)}
                aria-current={option.id === section}
              >
                {option.label}
              </button>
            ))}
          </nav>
          <div className="settings-content">
            <header className="settings-header">
              <h1>{SECTIONS.find((option) => option.id === section)!.label}</h1>
              <button type="button" className="icon-button" onClick={onClose} aria-label="Close settings">
                <CloseIcon />
              </button>
            </header>
            <div className="settings-body">
              {section === "agents" ? (
                <section className="settings-section">
                  <header className="settings-section-header">
                    <p>rendr runs Claude and Codex with your own sign-ins and never stores them. Pick a chat's account in the model menu.</p>
                    <div className="settings-section-actions">
                      <button type="button" onClick={onCheckAgain} disabled={checking}>
                        {checking ? "Checking…" : "Check again"}
                      </button>
                      <button type="button" className="settings-add" onClick={() => setAdding(true)}>
                        <PlusIcon size={14} />
                        Add account
                      </button>
                    </div>
                  </header>
                  {!accounts && <p className="hint">Checking Claude and Codex…</p>}
                  {accounts &&
                    AGENTS.map((agent) => (
                      <div key={agent.id} className="settings-card">
                        <div className="settings-row settings-card-header">
                          <div className="settings-title">{agent.label}</div>
                        </div>
                        {accounts
                          .filter((entry) => entry.account.provider === agent.id)
                          .map((entry) => (
                            <AccountRow key={entry.account.id} entry={entry} onRemove={onRemove} onSignedIn={onChanged} />
                          ))}
                      </div>
                    ))}
                </section>
              ) : (
                <section className="settings-section">
                  <div className="settings-card">
                    <div className="settings-row settings-card-header">
                      <div className="settings-text">
                        <div className="settings-title">Follow-up behavior</div>
                        <div className="settings-description">What a message you send while the agent works does. Hold ⌘ to do the other.</div>
                      </div>
                    </div>
                    <div role="radiogroup" aria-label="Follow-up behavior">
                      {FOLLOW_UPS.map((option) => (
                        <label key={option.id} className="settings-row settings-choice">
                          <input type="radio" name="follow-up" checked={followUp === option.id} onChange={() => onFollowUp(option.id)} />
                          <div className="settings-text">
                            <div className="settings-subtitle">{option.label}</div>
                            <div className="settings-description">{option.description}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      {adding && (
        <AddAccountDialog
          onClose={() => {
            setAdding(false);
            onChanged();
          }}
        />
      )}
    </>
  );
}

function AccountRow({ entry, onRemove, onSignedIn }: { entry: AccountStatus; onRemove(account: AccountStatus): void; onSignedIn(): void }) {
  const { account, status, signIn } = entry;
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithChatGpt() {
    setError(null);
    setWaiting(true);
    try {
      await window.rendr.accounts.signIn(account.id);
      onSignedIn();
    } catch (problem) {
      setError(readable(problem));
    } finally {
      setWaiting(false);
    }
  }

  return (
    <div className="settings-row account-row">
      <span className={status.ready ? "dot dot-ready" : "dot dot-problem"} aria-hidden />
      <div className="settings-text">
        <div className="settings-subtitle">{account.name}</div>
        {status.ready ? (
          <div className="settings-description">Signed in as {status.account}</div>
        ) : account.provider === "codex" ? (
          <div className="settings-description">{waiting ? "Finish signing in in your browser…" : "Not signed in."}</div>
        ) : (
          <div className="settings-description">
            Not signed in. Run this in Terminal, then choose Check again:
            <SignInCommand command={signIn} />
          </div>
        )}
        {error && <p className="problem account-problem">{error}</p>}
      </div>
      <div className="account-actions">
        {!status.ready && account.provider === "codex" && (
          <button type="button" className="primary" onClick={() => void signInWithChatGpt()} disabled={waiting}>
            Sign in with ChatGPT
          </button>
        )}
        {account.dir && (
          <button type="button" className="account-remove" onClick={() => onRemove(entry)}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
}
