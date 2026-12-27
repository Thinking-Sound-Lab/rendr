import { formatUsd, PLANS } from "@rendr/core/account";

import { Icon } from "../../../components/icons";
import { signOut } from "./actions.ts";
import css from "./dashboard.module.css";
import { CreditsBar, monthly, whole } from "./plan.tsx";
import type { DashboardProps } from "./view.tsx";

/** The foot of the dashboard's sidebar: what's left to spend, the account's pages, and who is signed in. */
export function AccountFoot({ tab, email, name, balanceMicros, subscription }: DashboardProps) {
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className={css.foot}>
      <a className={css.left} href="/dashboard?tab=billing">
        {subscription ? (
          <>
            <b>{PLANS[subscription.plan].name}</b>
            <span>{whole(subscription.credits)}<i> of {whole(monthly(subscription))}</i> credits left</span>
            <CreditsBar subscription={subscription} />
          </>
        ) : (
          <><b>Prepaid</b><span>{formatUsd(balanceMicros)} left</span></>
        )}
      </a>
      <nav className={css.pages} aria-label="Account">
        <a href="/dashboard?tab=billing" aria-current={tab === "billing" ? "page" : undefined}><Icon name="card" size={19} />Billing</a>
        <a href="/dashboard?tab=devices" aria-current={tab === "devices" ? "page" : undefined}><Icon name="laptop" size={19} />Devices</a>
      </nav>
      <div className={css.person}>
        <b aria-hidden="true">{initial}</b>
        <span title={email}>{email}</span>
        <form action={signOut}><button type="submit" aria-label="Sign out" title="Sign out"><Icon name="exit" size={17} /></button></form>
      </div>
    </div>
  );
}
