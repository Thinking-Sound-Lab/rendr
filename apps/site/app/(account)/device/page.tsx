import { DeviceLogins, normalizeUserCode } from "@rendr/core/account";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { Message } from "../../../components/app/shell";
import { accountServices } from "../../../lib/accounts";
import { param } from "../../../lib/next-path";
import { onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { clientAddress } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { AuthShell, CodeField, PRIMARY, SECONDARY } from "../auth-shell";
import css from "../auth-shell.module.css";
import { approveDevice, denyDevice } from "./actions";

export const dynamic = "force-dynamic";

function Done({ title, children }: { title: string; children: ReactNode }) {
  return <AuthShell title={title} lede={children} />;
}

function ago(time: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  return minutes === 0 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
}

/**
 * Where `rendr login` sends its person: they approve (or deny) the command's sign-in for their account. One
 * click from the network the sign-in came from; from anywhere else, they type the code their own command shows,
 * and the page says never to type one someone gave them. Someone who sends a person a link knows its code, so
 * this guards against a click, not against a person told what to type (see DeviceLogins). Approving waits for
 * onboarding, as the dashboard does: an account signs in a device only once it has a plan, then comes back here.
 * Denying never waits.
 */
export default async function DevicePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const typed = param(query.code);
  const result = param(query.result);
  const code = typed ? normalizeUserCode(typed) : undefined;
  const user = await currentUser();
  const here = code ? `/device?code=${code}` : "/device";
  if (!user) redirect(`/login?${new URLSearchParams({ next: here })}`);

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
      <AuthShell title="Approve a sign-in" lede="Enter the code the rendr command showed.">
        {typed && <Message tone="bad">That isn&apos;t a rendr code. It looks like BCDF-GHJK.</Message>}
        <form method="get" action="/device">
          <CodeField label="Code" name="code" />
          <button type="submit" className={PRIMARY}>Continue</button>
        </form>
      </AuthShell>
    );
  }

  const { logins, store } = accountServices();
  const [login, account] = await Promise.all([logins.describe(code), store.account(user.id)]);
  if (!login) return <Done title="No such code">No sign-in has the code {code}. Run `rendr login` again for a new one.</Done>;
  if (login.status === "expired") return <Done title="Code expired">The code {code} has run out. Run `rendr login` again for a new one.</Done>;
  if (login.status !== "pending") return <Done title="Already decided">The sign-in with the code {code} was already approved or denied.</Done>;

  const oneClick = DeviceLogins.oneClick(login, await clientAddress());
  const deny = (
    <form action={denyDevice}>
      <input type="hidden" name="code" value={login.userCode} />
      <button type="submit" className={SECONDARY}>Deny</button>
    </form>
  );

  const step = onboardingStep(account);
  if (step) {
    return (
      <AuthShell title="Choose a plan to approve" lede={
        <>
          <strong>{login.client}</strong> asks to use rendr as {user.email}. It was started {ago(login.startedAt)}
          {login.requestedFrom ? ` from ${login.requestedFrom}` : ""}. Signing in a device needs a monthly plan: choose one,
          and you&apos;ll come back here to approve it. If you didn&apos;t just run <code>rendr login</code> (or ask your agent to),
          deny it.
        </>
      }>
        <a className={PRIMARY} href={onboardingPath(step, { next: here })}>Choose a plan</a>
        {deny}
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Approve this sign-in?" lede={
      <>
        <strong>{login.client}</strong> asks to use rendr as {user.email}, spending its balance on cloud GPUs. It was
        started {ago(login.startedAt)}
        {login.requestedFrom ? ` from ${login.requestedFrom}` : ""}. Approve only if you just ran <code>rendr login</code>{" "}
        (or asked your agent to). If someone sent you this link, deny it: approving would let them spend your balance.
      </>
    }>
      {result === "needs-code" && <Message tone="bad">That code doesn&apos;t match. Type the code your rendr command shows.</Message>}
      {oneClick ? (
        <>
          <p>It should show this code:</p>
          <p className={css.code}>{login.userCode}</p>
          <div className={css.decide}>
            {deny}
            <form action={approveDevice}>
              <input type="hidden" name="code" value={login.userCode} />
              <button type="submit" className={PRIMARY}>Approve</button>
            </form>
          </div>
        </>
      ) : (
        <>
          <Message>
            This sign-in came from another network than this browser. If it&apos;s yours, type the code your own rendr
            command printed, in your terminal or your agent&apos;s reply. Never type a code someone sent you or read out
            to you, even one who says they&apos;re from rendr.
          </Message>
          <form action={approveDevice}>
            <input type="hidden" name="code" value={login.userCode} />
            <CodeField label="Code from your rendr command" name="typed" />
            <button type="submit" className={PRIMARY}>Approve</button>
          </form>
          {deny}
        </>
      )}
    </AuthShell>
  );
}
