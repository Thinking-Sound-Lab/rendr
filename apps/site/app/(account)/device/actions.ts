"use server";

import { normalizeUserCode } from "@rendr/core/account";
import { redirect } from "next/navigation";

import { accountServices } from "../../../lib/accounts";
import { currentUser } from "../../../lib/user";

async function decide(form: FormData, approve: boolean): Promise<never> {
  const code = normalizeUserCode(String(form.get("code") ?? "")) ?? "";
  const user = await currentUser();
  if (!user) redirect(`/login?${new URLSearchParams({ next: `/device?code=${code}` })}`);
  const { logins } = accountServices();
  const result = approve ? await logins.approve(code, user) : await logins.deny(code);
  redirect(`/device?${new URLSearchParams({ code, result })}`);
}

export async function approveDevice(form: FormData): Promise<void> {
  await decide(form, true);
}

export async function denyDevice(form: FormData): Promise<void> {
  await decide(form, false);
}
