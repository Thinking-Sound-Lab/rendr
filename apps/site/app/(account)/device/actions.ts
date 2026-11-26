"use server";

import { normalizeUserCode } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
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
  redirect(`/device?${new URLSearchParams({ code, result })}`);
}

export async function approveDevice(form: FormData): Promise<void> {
  await decide(form, true);
}

export async function denyDevice(form: FormData): Promise<void> {
  await decide(form, false);
}
