import { normalizeUserCode } from "@rendr/core/account";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { accountServices } from "../../../lib/accounts";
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

/** Where `rendr login` sends its person: they approve (or deny) the command's sign-in for their account. */
export default async function DevicePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { code: typed, result } = await searchParams;
  const code = typed ? normalizeUserCode(typed) : undefined;
  const user = await currentUser();
  if (!user) redirect(`/login?${new URLSearchParams({ next: code ? `/device?code=${code}` : "/device" })}`);

  if (result === "approved") {
    return (
      <Done title="signed in">
        rendr is signed in to {user.email}. Go back to your agent: it finishes by itself, or tell it you've approved
        the sign-in.
      </Done>
    );
  }
  if (result === "denied") return <Done title="denied">Nothing was signed in. You can close this page.</Done>;

  if (!code) {
    return (
      <section className="account-card">
        <h1>approve a sign-in</h1>
        <p className="note">Enter the code the rendr command showed.</p>
        {typed && (
          <p className="form-error" role="alert">
            That isn&apos;t a rendr code. It looks like BCDF-GHJK.
          </p>
        )}
        <form method="get" action="/device" className="form">
          <label className="field">
            <span>code</span>
            <input name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="BCDF-GHJK" />
          </label>
          <button type="submit" className="button">
            continue
          </button>
        </form>
      </section>
    );
  }

  const login = await accountServices().logins.describe(code);
  if (!login) return <Done title="no such code">No sign-in has the code {code}. Run `rendr login` again for a new one.</Done>;
  if (login.status === "expired") return <Done title="code expired">The code {code} has run out. Run `rendr login` again for a new one.</Done>;
  if (login.status !== "pending") return <Done title="already decided">The sign-in with the code {code} was already approved or denied.</Done>;

  return (
    <section className="account-card">
      <h1>approve this sign-in?</h1>
      <p className="note">
        <strong>{login.client}</strong> asks to use rendr as {user.email}, spending its balance on cloud GPUs. Approve
        only if you just ran <code>rendr login</code> (or asked your agent to), and it shows this code:
      </p>
      <p className="user-code">{login.userCode}</p>
      <div className="decide">
        <form action={approveDevice}>
          <input type="hidden" name="code" value={login.userCode} />
          <button type="submit" className="button">
            approve
          </button>
        </form>
        <form action={denyDevice}>
          <input type="hidden" name="code" value={login.userCode} />
          <button type="submit" className="button button-quiet">
            deny
          </button>
        </form>
      </div>
    </section>
  );
}
