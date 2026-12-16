import { formatAudioRates, planSummary } from "@rendr/core/account";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { MeResponse } from "@rendr/core";

import { failure, text } from "./result.ts";

/** What the tools that start a machine say about paying for it. */
export const BALANCE =
  "Check account_status before starting. Quote paid time including boot and idle in the account's units. " +
  "Use only eligible GPUs within the concurrency limit. If funds are low, direct the user to Billing and stop.";

/**
 * Who this computer is signed in to rendr as, and whether their balance lets rendr start a GPU machine. Only reads:
 * money is added on the website, never by an agent. `account` is made per request, so a sign-in applies at once.
 */
export function registerAccountTools(server: McpServer, account: () => { whoami(): Promise<MeResponse> }): void {
  server.registerTool(
    "account_status",
    {
      title: "Check the rendr account and balance",
      description:
        "Who rendr is signed in as, the balance that pays for cloud GPU machines and audio, and whether it's enough for rendr to " +
        "start one, with eligible machines, monthly credits and the Billing link. Free to call. Check it before asking the user " +
        "to agree to a step that starts a machine.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const me = await account().whoami();
        const plan = planSummary(me);
        // A website from before audio was charged to everyone doesn't send its rates.
        const audio = me.audioRates ? ` ${formatAudioRates(me.audioRates)}` : "";
        if (plan) return text(`Signed in to rendr as ${me.email}. ${plan}${audio}`);
        // A website from before balances says nothing about starting: then say nothing either.
        const start =
          me.canStart === true
            ? " That's enough for rendr to start a GPU machine."
            : me.canStart === false && me.minimumToStart && me.topUpUrl
              ? ` rendr starts a GPU machine only with ${me.minimumToStart} or more. The user can top up at ${me.topUpUrl}.`
              : "";
        return text(`Signed in to rendr as ${me.email}. Balance: ${me.balance}.${start}${audio}`);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
