import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { MeResponse } from "@rendr/core";

import { failure, text } from "./result.ts";

/** What the tools that start a machine say about paying for it. */
export const BALANCE =
  "It's charged to the user's rendr balance by the second while the machine is on, and rendr starts one only when the " +
  "balance is $10 or more (account_status shows it). If rendr says the balance is too low, tell the user and give them " +
  "the top-up link it gives; don't try again until they say they've topped up.";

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
        "Who rendr is signed in as, the balance that pays for cloud GPU machines, and whether it's enough for rendr to " +
        "start one ($10 or more), with the link where the user tops up. Free to call. Check it before asking the user " +
        "to agree to a step that starts a machine.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => {
      try {
        const me = await account().whoami();
        // A website from before balances says nothing about starting: then say nothing either.
        const start =
          me.canStart === true
            ? " That's enough for rendr to start a GPU machine."
            : me.canStart === false && me.minimumToStart && me.topUpUrl
              ? ` rendr starts a GPU machine only with ${me.minimumToStart} or more. The user can top up at ${me.topUpUrl}.`
              : "";
        return text(`Signed in to rendr as ${me.email}. Balance: ${me.balance}.${start}`);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
