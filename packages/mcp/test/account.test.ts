import assert from "node:assert/strict";
import { test } from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { CloudError, type MeResponse } from "@rendr/core";

import { registerAccountTools } from "../src/tools/account.ts";

const MIA: MeResponse = {
  email: "mia@example.com",
  balanceMicros: 4_000_000,
  balance: "$4.00",
  canStart: false,
  minimumToStart: "$10.00",
  topUpUrl: "https://rendr.test/dashboard",
};

/** An agent connected to a server with only the account tool, whose account answers `whoami`. */
async function agent(whoami: () => Promise<MeResponse>) {
  const server = new McpServer({ name: "rendr", version: "0.0.0" });
  registerAccountTools(server, () => ({ whoami }));
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await server.connect(ours);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(theirs);
  const call = async () => {
    const result = await client.callTool({ name: "account_status", arguments: {} });
    return { text: (result.content as { text: string }[])[0]!.text, isError: result.isError === true };
  };
  return { client, call };
}

test("account_status says the balance, whether rendr would start a GPU machine, and where to top up", async () => {
  const low = await agent(async () => MIA);
  const tools = await low.client.listTools();
  assert.equal(tools.tools.find((tool) => tool.name === "account_status")?.annotations?.readOnlyHint, true);
  assert.deepEqual(await low.call(), {
    text: "Signed in to rendr as mia@example.com. Balance: $4.00. rendr starts a GPU machine only with $10.00 or more. The user can top up at https://rendr.test/dashboard.",
    isError: false,
  });
  const enough = await agent(async () => ({ ...MIA, balanceMicros: 25_000_000, balance: "$25.00", canStart: true }));
  assert.match((await enough.call()).text, /Balance: \$25\.00\. That's enough for rendr to start a GPU machine\./);
});

test("against a website from before balances, it gives the balance and says nothing it doesn't know", async () => {
  const { canStart: _canStart, minimumToStart: _minimum, topUpUrl: _topUpUrl, ...older } = MIA;
  const old = await agent(async () => older as MeResponse);
  assert.equal((await old.call()).text, "Signed in to rendr as mia@example.com. Balance: $4.00.");
});

test("signed out, it says how to sign in", async () => {
  const signedOut = await agent(async () => {
    throw new CloudError("sign-in", "This computer isn't signed in to rendr (https://rendr.test). Run `rendr login`.");
  });
  assert.deepEqual(await signedOut.call(), { text: "This computer isn't signed in to rendr (https://rendr.test). Run `rendr login`.", isError: true });
});
