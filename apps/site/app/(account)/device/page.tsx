import { DeviceLogins, normalizeUserCode } from "@rendr/core/account";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { accountServices } from "../../../lib/accounts";
import { param } from "../../../lib/next-path";
import { clientAddress } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { approveDevice, denyDevice } from "./actions";

export const dynamic = "force-dynamic";

function Done({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="account-card">
      <h1>{title}</h1>
      <p className="note">{children}</p>
    </section>
  );
}

function ago(time: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  return minutes === 0 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
}

/**
 * Where `rendr login` sends its person: they approve (or deny) the command's sign-in for their account. One
 * click from the network the sign-in came from; from anywhere else, they type the code their own command shows,
 * and the page says never to type one someone gave them. Someone who sends a person a link knows its code, so
 * this guards against a click, not against a person told what to type (see DeviceLogins).
 */
export default async function DevicePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const typed = param(query.code);
  const result = param(query.result);
  const code = typed ? normalizeUserCode(typed) : undefined;
  const user = await currentUser();
  if (!user) redirect(`/login?${new URLSearchParams({ next: code ? `/device?code=${code}` : "/device" })}`);

  if (result === "approved") {
    return (
      <Done title="Signed in">
        rendr is signed in to {user.email}. Go back to your agent: it finishes by itself, or tell it you&apos;ve approved
        the sign-in.
      </Done>
    );
  }
  if (result === "denied") return <Done title="Denied">Nothing was signed in. You can close this page.</Done>;

  if (!code) {
    return (
      <section className="account-card">
        <h1>Approve a sign-in</h1>
        <p className="note">Enter the code the rendr command showed.</p>
        {typed && (
          <p className="form-error" role="alert">
            That isn&apos;t a rendr code. It looks like BCDF-GHJK.
          </p>
        )}
        <form method="get" action="/device" className="form">
          <label className="field">
            <span>Code</span>
            <input name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="BCDF-GHJK" />
          </label>
          <button type="submit" className="button">
            Continue
          </button>
        </form>
      </section>
    );
  }

  const login = await accountServices().logins.describe(code);
  if (!login) return <Done title="No such code">No sign-in has the code {code}. Run `rendr login` again for a new one.</Done>;
  if (login.status === "expired") return <Done title="Code expired">The code {code} has run out. Run `rendr login` again for a new one.</Done>;
  if (login.status !== "pending") return <Done title="Already decided">The sign-in with the code {code} was already approved or denied.</Done>;

  const oneClick = DeviceLogins.oneClick(login, await clientAddress());
  const deny = (
    <form action={denyDevice}>
      <input type="hidden" name="code" value={login.userCode} />
      <button type="submit" className="button button-quiet">
        Deny
      </button>
    </form>
  );

  return (
    <section className="account-card">
      <h1>Approve this sign-in?</h1>
      <p className="note">
        <strong>{login.client}</strong> asks to use rendr as {user.email}, spending its balance on cloud GPUs. It was
        started {ago(login.startedAt)}
        {login.requestedFrom ? ` from ${login.requestedFrom}` : ""}. Approve only if you just ran <code>rendr login</code>{" "}
        (or asked your agent to). If someone sent you this link, deny it: approving would let them spend your balance.
      </p>
      {result === "needs-code" && (
        <p className="form-error" role="alert">
          That code doesn&apos;t match. Type the code your rendr command shows.
        </p>
      )}
      {oneClick ? (
        <>
          <p className="note">It should show this code:</p>
          <p className="user-code">{login.userCode}</p>
          <div className="decide">
            <form action={approveDevice}>
              <input type="hidden" name="code" value={login.userCode} />
              <button type="submit" className="button">
                Approve
              </button>
            </form>
            {deny}
          </div>
        </>
      ) : (
        <>
          <p className="note">
            This sign-in came from another network than this browser. If it&apos;s yours, type the code your own rendr
            command printed, in your terminal or your agent&apos;s reply. Never type a code someone sent you or read out to
            you, even one who says they&apos;re from rendr.
          </p>
          <form action={approveDevice} className="form">
            <input type="hidden" name="code" value={login.userCode} />
            <label className="field">
              <span>Code from your rendr command</span>
              <input name="typed" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="BCDF-GHJK" />
            </label>
            <div className="decide">
              <button type="submit" className="button">
                Approve
              </button>
            </div>
          </form>
          {deny}
        </>
      )}
    </section>
  );
}
