import { formatUsd } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { CopyButton } from "../../../components/copy-button";
import { accountServices } from "../../../lib/accounts";
import { agentPrompt } from "../../../lib/prompt";
import { siteOrigin } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { revokeDevice, signOut } from "./actions";

export const dynamic = "force-dynamic";

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export default async function DashboardPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");

  const { store, keys } = accountServices();
  const [account, devices, origin] = await Promise.all([store.account(user.id), keys.list(user.id), siteOrigin()]);
  // Approving the first sign-in makes the account; until then the balance is $0.00. Written only on a first visit
  // or a changed email, so a page view isn't a write.
  if (user.email && account?.email !== user.email) await store.saveAccount(user.id, user.email);
  const prompt = agentPrompt(origin);

  return (
    <>
      <section className="account-step" aria-labelledby="step-title">
        <p className="step-label">set up</p>
        <h1 id="step-title">paste this into your agent</h1>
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
          <h2>balance</h2>
          <p className="balance">{formatUsd(account?.balanceMicros ?? 0)}</p>
          <p className="note">GPU time comes out of this by the second, while a machine is on. Adding funds is coming soon.</p>
        </div>

        <div className="account-card">
          <h2>signed-in devices</h2>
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
                      sign out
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
            sign out of the website
          </button>
        </form>
      </footer>
    </>
  );
}
