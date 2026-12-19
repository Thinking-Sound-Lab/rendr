import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
import { visitorCurrency } from "../../../lib/currency.ts";
import { param } from "../../../lib/next-path";
import { onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { agentPrompt } from "../../../lib/prompt";
import { siteOrigin } from "../../../lib/site";
import { currentUser } from "../../../lib/user";
import { DashboardView, type DashboardTab } from "./view";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await currentUser();
  if (!user) redirect("/login?next=/dashboard");
  const query = await searchParams;
  const asked = param(query.tab);
  const tab: DashboardTab = asked === "billing" || asked === "devices" ? asked : "home";

  const { store, keys } = accountServices();
  const [account, devices, origin, request] = await Promise.all([store.account(user.id), keys.list(user.id), siteOrigin(), headers()]);
  // Approving the first sign-in makes the account; until then the balance is $0.00. Written only on a first visit
  // or a changed email, so a page view isn't a write.
  if (user.email && account?.email !== user.email) await store.saveAccount(user.id, user.email);
  // Onboarding comes first: where they heard of rendr, then a plan (lib/onboarding.ts).
  const step = onboardingStep(account);
  if (step) redirect(onboardingPath(step));

  return (
    <DashboardView
      tab={tab}
      email={user.email}
      name={user.name}
      balanceMicros={account?.balanceMicros ?? 0}
      subscription={account?.subscription}
      currency={visitorCurrency(request)}
      paymentNotice={param(query.subscription)}
      credits={tab === "billing" && account?.subscription ? await store.creditHistory(user.id) : []}
      mcpUrl={origin + "/mcp"}
      prompt={agentPrompt(origin)}
      installCommand={`curl -fsSL ${origin}/install | sh`}
      devices={devices}
    />
  );
}
