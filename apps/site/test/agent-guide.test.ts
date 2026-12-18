import assert from "node:assert/strict";
import { test } from "node:test";
import { GPU_CREDITS, PLAN_IDS, PLANS } from "@rendr/core/account";
import { MACHINES } from "@rendr/core/catalog";
import { agentGuide } from "../lib/agent-guide.ts";

const origin = "https://rendr.example";

test("both billing modes describe remote and local workflows for this deployment", () => {
  for (const monthly of [true, false]) {
    const text = agentGuide(origin, monthly);
    assert.ok(text.startsWith("# Rendr\n\n> "));
    assert.ok(text.includes(`[Rendr MCP server](${origin}/mcp)`));
    assert.ok(text.includes(`[Billing](${origin}/dashboard?tab=billing)`));
    assert.ok(text.includes(`[Devices](${origin}/dashboard?tab=devices)`));
    for (const command of ["account_status", "rendr_guide", "production_start", "project_plan", "project_stop", "download_file", "rendr check scene.blend"]) {
      assert.ok(text.includes(command), command);
    }
    for (const command of ["/rendr:animation", "/rendr:gpu"]) assert.ok(text.includes(command), command);
    assert.match(text, /explicit approval/);
    assert.doesNotMatch(text, /undefined|localhost|\/rendr-(animation|gpu)/);
  }
});

test("subscription guide lists each plan and its GPU credit rates without prepaid offers", () => {
  const text = agentGuide(origin, true);
  for (const id of PLAN_IDS) {
    const plan = PLANS[id];
    assert.ok(text.includes(`${plan.name} — $${plan.usd}/month, ${plan.credits.toLocaleString("en-US")} credits`));
    for (const type of plan.machines) {
      const rate = text.split("\n").find(line => line.includes(`(${type},`));
      assert.ok(rate?.includes(`${GPU_CREDITS[type]} credits/hour`));
    }
  }
  assert.ok(text.includes("In India, plans are in rupees before GST: Creator ₹849/month for 300 credits, Pro ₹2,099/month for 800 credits, Studio ₹4,999/month for 2,000 credits."));
  assert.ok(!text.includes("Prices are in USD"), "the monthly guide doesn't say every price is in dollars");
  assert.doesNotMatch(text, /Prepaid|\$[\d.]+\/hour/);
});

test("prepaid guide quotes only customer GPU dollar rates", () => {
  const text = agentGuide(origin, false);
  for (const machine of Object.values(MACHINES)) {
    const rate = text.split("\n").find(line => line.includes(`(${machine.instanceType},`));
    assert.ok(rate?.includes(`$${machine.usdPerHour.toFixed(2)}/hour`));
  }
  assert.match(text, /\$0\.10 per 600 characters of narration/);
  assert.doesNotMatch(text, /\/month|credits\/hour/);
});
