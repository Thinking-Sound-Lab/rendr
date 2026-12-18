"use server";

import { normalizeUserCode } from "@rendr/core/account";
import { EVENTS } from "@rendr/core/analytics";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
import { track } from "../../../lib/posthog.ts";
import { clientAddress } from "../../../lib/site";
import { currentUser } from "../../../lib/user";

async function decide(form: FormData, approve: boolean): Promise<never> {
  const code = normalizeUserCode(String(form.get("code") ?? "")) ?? "";
  const user = await currentUser();
  if (!user) redirect(`/login?${new URLSearchParams({ next: `/device?code=${code}` })}`);
  const { logins } = accountServices();
  const typed = form.get("typed");
  const result = approve
    ? await logins.approve(code, user, { approverAddress: await clientAddress(), typedCode: typeof typed === "string" ? typed : undefined })
    : await logins.deny(code);
  // The rendr command is usually installed and signed in by an agent, following the dashboard's prompt.
  if (result === "approved") await track({ event: EVENTS.cliSignedIn, userId: user.id, set: { cli_signed_in: true } });
  redirect(`/device?${new URLSearchParams({ code, result })}`);
}

export async function approveDevice(form: FormData): Promise<void> {
  await decide(form, true);
}

export async function denyDevice(form: FormData): Promise<void> {
  await decide(form, false);
}
