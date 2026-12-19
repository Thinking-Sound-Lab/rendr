import { EVENTS } from "@rendr/core/analytics";
import { redirect } from "next/navigation";
import { currentUser } from "../../../../lib/user.ts";
import { accountStore } from "../../../../lib/accounts.ts";
import { onboardingPath, onboardingStep } from "../../../../lib/onboarding.ts";
import { track } from "../../../../lib/posthog.ts";
import { authorization } from "../../../../lib/remote-mcp.ts";
import { AuthShell } from "../../auth-shell.tsx";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const, robots: { index: false } };

export default async function Authorize({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) query.append(key, item);
  }
  const details = (await authorization()).inspect(query);
  if (!details) return <AuthShell title="Invalid connection"><p className="auth-lede">Start again from your agent’s MCP settings.</p></AuthShell>;
  const request = query.toString();
  const user = await currentUser();
  const here = "/oauth/authorize?" + request;
  if (!user) redirect("/login?" + new URLSearchParams({ next: here }));
  const userId = user.id;
  const client = details.client_name;

  async function decide(form: FormData) {
    "use server";
    const signedIn = await currentUser();
    if (!signedIn || signedIn.id !== userId) redirect("/dashboard");
    const approved = form.get("choice") === "allow";
    if (approved) {
      const now = onboardingStep(await accountStore().account(userId));
      if (now) redirect(onboardingPath(now, { next: here }));
    }
    if (approved) await accountStore().saveAccount(userId, signedIn.email);
    const auth = await authorization();
    const target = await auth.decide(new URLSearchParams(request), userId, approved);
    if (approved) {
      // An agent (Claude, ChatGPT, Cursor…) connected to rendr's remote MCP server; the name is the one it registered.
      // Sent only once its grant is saved, so a failed approval isn't counted.
      await track({
        event: EVENTS.agentConnected, userId,
        properties: { client, via: "remote-mcp" },
        set: { uses_agent: true, last_mcp_client: client },
      });
    }
    redirect(target);
  }

  // An agent connects only to an account with a plan, as a device signs in (`/device`): onboarding, then back here.
  // Denying never waits.
  const step = onboardingStep(await accountStore().account(userId));
  if (step) {
    return <AuthShell title="Choose a plan to connect">
      <p className="auth-lede">A client calling itself <strong>{client}</strong> wants to use <strong>{user.email}</strong>. Connecting an agent needs a monthly plan: choose one, and you’ll come back here to allow it. Deny a connection you didn’t start.</p>
      <div className="auth-stack">
        <a className="ui-button ui-button-primary ui-button-block" href={onboardingPath(step, { next: here })}>Choose a plan</a>
        <form action={decide}>
          <button className="ui-button ui-button-block" name="choice" value="deny">Deny</button>
        </form>
      </div>
    </AuthShell>;
  }

  return <AuthShell title="Connect to Rendr?">
    <p className="auth-lede">A client calling itself <strong>{details.client_name}</strong> wants to use <strong>{user.email}</strong>.</p>
    <div className="auth-stack">
      <p>It can read your balance and projects, change scenes, download files and spend your credits or prepaid balance on GPUs and audio.</p>
      <p>Only allow a connection you started. You’ll return to <strong>{new URL(details.redirect_uri).host}</strong>. You can revoke access in Dashboard → Devices.</p>
      <form action={decide} className="auth-stack">
        <button className="ui-button ui-button-primary ui-button-block" name="choice" value="allow">Allow access</button>
        <button className="ui-button ui-button-block" name="choice" value="deny">Deny</button>
      </form>
    </div>
  </AuthShell>;
}
