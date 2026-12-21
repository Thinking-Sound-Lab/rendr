import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts.ts";
import { visitorCurrency } from "../../../lib/currency.ts";
import { param } from "../../../lib/next-path.ts";
import { onboardingPath, onboardingStep } from "../../../lib/onboarding.ts";
import { agentPrompt } from "../../../lib/prompt.ts";
import { siteOrigin } from "../../../lib/site.ts";
import { currentUser } from "../../../lib/user.ts";
import { DashboardView, type DashboardTab } from "./view.tsx";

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
  // Onboarding comes first, Devices included: where they heard of rendr, then a plan (lib/onboarding.ts). A checkout's
  // outcome goes along to the paywall.
  const step = onboardingStep(account);
  if (step) redirect(onboardingPath(step, { subscription: query.subscription, skills: query.skills, status: query.status }));

  return (
    <DashboardView
      tab={tab}
      email={user.email}
      name={user.name}
      balanceMicros={account?.balanceMicros ?? 0}
      subscription={account?.subscription}
      ownsSkills={Boolean(account?.ownsSkills)}
      currency={visitorCurrency(request)}
      paymentNotice={param(query.subscription)}
      skillsNotice={param(query.skills)}
      credits={tab === "billing" && account?.subscription ? await store.creditHistory(user.id) : []}
      mcpUrl={origin + "/mcp"}
      prompt={agentPrompt(origin)}
      installCommand={`curl -fsSL ${origin}/install | sh`}
      devices={devices}
    />
  );
}
