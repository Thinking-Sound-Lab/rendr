import { useState } from "react";

import type { AccountStatus, ProviderId } from "../../../../shared/api.ts";
import { readable } from "../../lib/errors.ts";
import { PlusIcon } from "../icons.tsx";
import { AddAccountDialog } from "./AddAccountDialog.tsx";
import { SignInCommand } from "./SignInCommand.tsx";

interface Props {
  accounts: AccountStatus[] | null;
  checking: boolean;
  onCheckAgain(): void;
  onRemove(account: AccountStatus): void;
  /** An account was added or signed in. */
  onChanged(): void;
}

const AGENTS: Array<{ id: ProviderId; label: string }> = [
  { id: "claude", label: "Claude" },
  { id: "codex", label: "Codex" },
];

/** App settings, opened from the sidebar's footer: for now, the agents and the accounts they run with. */
export function SettingsPage({ accounts, checking, onCheckAgain, onRemove, onChanged }: Props) {
  const [adding, setAdding] = useState(false);

  return (
    <div className="settings">
      <div className="settings-column">
        <h1>Settings</h1>

        <section className="settings-section">
          <header className="settings-section-header">
            <div>
              <h2>Agents</h2>
              <p>rendr runs Claude and Codex with your own sign-ins and never stores them. Pick a chat's account in the model menu.</p>
            </div>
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
      </div>

      {adding && (
        <AddAccountDialog
          onClose={() => {
            setAdding(false);
            onChanged();
          }}
        />
      )}
    </div>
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
