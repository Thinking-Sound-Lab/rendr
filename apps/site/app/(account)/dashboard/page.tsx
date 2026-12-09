import { formatUsd, MIN_BALANCE_TO_START_MICROS, type BalanceKind, type TopUp } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { CopyButton } from "../../../components/copy-button";
import { accountServices } from "../../../lib/accounts";
import { param } from "../../../lib/next-path";
import { agentPrompt } from "../../../lib/prompt";
import { siteOrigin } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { revokeDevice, signOut, startTopUp } from "./actions";
import { TOP_UP_ERRORS } from "./top-up-errors";

export const dynamic = "force-dynamic";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

const PRESETS = [10, 25, 50, 100];

const KINDS: Record<BalanceKind, string> = {
  "top-up": "Top-up",
  refund: "Refund",
  dispute: "Disputed payment",
  "dispute-restore": "Dispute closed",
  usage: "GPU time",
  adjustment: "Adjustment",
};

/** Like "+$25.00" or "−$0.08". */
function signed(micros: number): string {
  return micros < 0 ? `\u2212${formatUsd(-micros)}` : `+${formatUsd(micros)}`;
}

/** What the dashboard says about the top-up checkout just sent the person back for. */
function TopUpStatus({ topUp }: { topUp: TopUp }) {
  if (topUp.status === "paid") return <p className="form-status">{formatUsd(topUp.amountMicros)} added. Thank you.</p>;
  if (topUp.status === "mismatch") {
    return <p className="form-error">Something about this payment didn&apos;t match, so it hasn&apos;t been added yet. Reply to Dodo&apos;s receipt and we&apos;ll sort it out.</p>;
  }
  return <p className="form-status">Waiting for Dodo to confirm your payment of {formatUsd(topUp.amountMicros)}. Refresh in a moment.</p>;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  const query = await searchParams;
  const topUpId = param(query.top_up);
  const errorCode = param(query.top_up_error);
  const topUpError = errorCode !== undefined && Object.hasOwn(TOP_UP_ERRORS, errorCode) ? TOP_UP_ERRORS[errorCode] : undefined;

  const { store, keys } = accountServices();
  const [account, devices, origin, entries, returned] = await Promise.all([
    store.account(user.id),
    keys.list(user.id),
    siteOrigin(),
    store.balanceEntries(user.id, 8),
    topUpId && /^[0-9a-f-]{36}$/.test(topUpId) ? store.topUp(topUpId) : undefined,
  ]);
  const topUp = returned?.userId === user.id ? returned : undefined;
  const balance = account?.balanceMicros ?? 0;
  // Approving the first sign-in makes the account; until then the balance is $0.00. Written only on a first visit
  // or a changed email, so a page view isn't a write.
  if (user.email && account?.email !== user.email) await store.saveAccount(user.id, user.email);
  const prompt = agentPrompt(origin);

  return (
    <>
      <section className="account-step" aria-labelledby="step-title">
        <p className="step-label">Set up</p>
        <h1 id="step-title">Paste this into your agent</h1>
        <p className="note">
          Claude Code, Codex, or any agent that can run terminal commands. It installs rendr and signs it in to this
          account: approve the sign-in when the page opens in this browser.
        </p>
        <div className="prompt-box">
          <pre>{prompt}</pre>
          <div className="prompt-copy">
            <CopyButton value={prompt} label="Copy the prompt" />
          </div>
        </div>
      </section>

      <section className="account-grid">
        <div className="account-card">
          <h2>Balance</h2>
          <p className="balance">{formatUsd(balance)}</p>
          <p className="note">
            GPU time comes out of this by the second, while a machine is on. rendr starts a machine when the balance is{" "}
            {formatUsd(MIN_BALANCE_TO_START_MICROS)} or more.
          </p>
          {topUp && <TopUpStatus topUp={topUp} />}
          {topUpError && <p className="form-error">{topUpError}</p>}
          <form action={startTopUp} className="top-up">
            {PRESETS.map((dollars) => (
              <button key={dollars} type="submit" name="amount" value={dollars} className="button button-quiet button-small">
                Add ${dollars}
              </button>
            ))}
          </form>
          <form action={startTopUp} className="top-up-custom">
            <label className="field">
              Another amount, in dollars
              <input type="number" name="amount" min={10} max={1000} step={1} required inputMode="numeric" placeholder="10 to 1,000" />
            </label>
            <button type="submit" className="button button-small">
              Add funds
            </button>
          </form>
          <p className="device-meta">Paid through Dodo Payments, in US dollars. Tax is added at checkout where it applies.</p>
          {entries.length > 0 && (
            <ul className="activity" aria-label="Recent changes to your balance">
              {entries.map((entry) => (
                <li key={entry.ref}>
                  <span>
                    {KINDS[entry.kind]} <span className="device-meta">{date.format(entry.createdAt)}</span>
                  </span>
                  <span className="activity-amount">{signed(entry.amountMicros)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="account-card">
          <h2>Signed-in devices</h2>
          {devices.length === 0 ? (
            <p className="note">None yet. Your agent signs in with the prompt above.</p>
          ) : (
            <ul className="devices">
              {devices.map((device) => (
                <li key={device.id}>
                  <div>
                    <p className="device-name">{device.name}</p>
                    <p className="device-meta">
                      signed in {date.format(device.createdAt)}
                      {device.lastUsedAt !== undefined && ` · last used ${date.format(device.lastUsedAt)}`}
                    </p>
                  </div>
                  <form action={revokeDevice}>
                    <input type="hidden" name="id" value={device.id} />
                    <button type="submit" className="button button-quiet button-small">
                      Sign out
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <footer className="account-footer">
        <span>{user.email}</span>
        <form action={signOut}>
          <button type="submit" className="link-button">
            Sign out of the website
          </button>
        </form>
      </footer>
    </>
  );
}
