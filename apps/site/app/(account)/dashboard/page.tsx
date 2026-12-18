import { headers } from "next/headers";
import { subscriptionsEnabled } from "../../../lib/subscriptions.ts";
import { visitorCurrency } from "../../../lib/currency.ts";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
import { param } from "../../../lib/next-path";
import { agentPrompt } from "../../../lib/prompt";
import { siteOrigin } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { TOP_UP_ERRORS } from "./top-up-errors";
import { DashboardView, type DashboardTab } from "./view";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  const query = await searchParams;
  const topUpId = param(query.top_up);
  const errorCode = param(query.top_up_error);
  const topUpError = errorCode !== undefined && Object.hasOwn(TOP_UP_ERRORS, errorCode) ? TOP_UP_ERRORS[errorCode] : undefined;
  const asked = param(query.tab);
  // Coming back from a checkout, or from a top-up that couldn't start, opens Billing.
  const tab: DashboardTab = asked === "billing" || asked === "devices" ? asked : topUpId || topUpError ? "billing" : "home";

  const { store, keys } = accountServices();
  const [account, devices, origin, entries, returned, request] = await Promise.all([
    store.account(user.id),
    keys.list(user.id),
    siteOrigin(),
    store.balanceEntries(user.id, 8),
    topUpId && /^[0-9a-f-]{36}$/.test(topUpId) ? store.topUp(topUpId) : undefined,
    headers(),
  ]);
  // Approving the first sign-in makes the account; until then the balance is $0.00. Written only on a first visit
  // or a changed email, so a page view isn't a write.
  if (user.email && account?.email !== user.email) await store.saveAccount(user.id, user.email);

  return (
    <DashboardView
      tab={tab}
      email={user.email}
      name={user.name}
      balanceMicros={account?.balanceMicros ?? 0}
      subscription={account?.subscription}
      selling={subscriptionsEnabled()}
      currency={visitorCurrency(request)}
      paymentNotice={param(query.subscription)}
      credits={tab === "billing" && account?.subscription ? await store.creditHistory(user.id) : []}
      mcpUrl={origin + "/mcp"}
      prompt={agentPrompt(origin)}
      installCommand={`curl -fsSL ${origin}/install | sh`}
      // A dispute settled before it was opened is recorded at $0 (supabase/migrations/*_dispute_order.sql): nothing to show.
      entries={entries.filter((entry) => entry.amountMicros !== 0)}
      devices={devices}
      topUp={returned?.userId === user.id ? returned : undefined}
      topUpError={topUpError}
    />
  );
}
