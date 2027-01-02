import { formatUsd, PLANS } from "@rendr/core/account";

import { Drop } from "../../../components/app/drop";
import { Icon } from "../../../components/icons";
import { PAGES } from "../../../lib/pages.ts";
import { signOut } from "./actions.ts";
import css from "./dashboard.module.css";
import { CreditsBar, monthly, whole } from "./plan.tsx";
import type { DashboardProps } from "./view.tsx";

/** The end of the dashboard's header: what's left to spend, and who is signed in, with signing out. */
export function AccountMenu({ email, name, balanceMicros, subscription }: DashboardProps) {
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();
  return (
    <>
      <a className={css.left} href="/dashboard?tab=billing">
        {subscription ? (
          <>
            <b>{whole(subscription.credits)}<i> credits left</i></b>
            <CreditsBar subscription={subscription} />
          </>
        ) : <b>{formatUsd(balanceMicros)}<i> left</i></b>}
      </a>
      <Drop className={css.person} label={<><b aria-hidden="true">{initial}</b><span className="visually-hidden">Your account</span></>}>
        <div className={css.account}>
          <p><b>{email}</b>{subscription ? `${PLANS[subscription.plan].name} plan, ${whole(subscription.credits)} of ${whole(monthly(subscription))} credits left` : `Prepaid, ${formatUsd(balanceMicros)} left`}</p>
          <a href="/dashboard?tab=billing"><Icon name="card" size={17} />Billing</a>
          <a href="/dashboard?tab=devices"><Icon name="laptop" size={17} />Devices</a>
          <a href="/dashboard?tab=gpu"><Icon name="gpu" size={17} />Cloud GPUs</a>
          <a href={PAGES.blog.path}><Icon name="info" size={17} />Guides</a>
          <form action={signOut}><button type="submit"><Icon name="exit" size={17} />Sign out</button></form>
        </div>
      </Drop>
    </>
  );
}
