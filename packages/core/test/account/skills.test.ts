import assert from "node:assert/strict";
import { test } from "node:test";

import { hasSkills, planSummary, SKILLS, type Account, type MeResponse, type Subscription } from "../../src/account/index.ts";
import { describeMe } from "../../src/account/routes.ts";
import { ApiKeys } from "../../src/account/api-keys.ts";
import { FakeClock } from "../cloud/fakes.ts";
import { MemoryAccountStore } from "./fakes.ts";

const NOW = 1_000;
const mia: Account = { userId: "mia", email: "mia@example.com", balanceMicros: 0 };
const plan: Subscription = {
  plan: "creator", status: "active", credits: 400, until: 2_000, cancelling: false, subscriptionId: "sub", customerId: "cus",
};

test("the skills come bought once, with a plan that stands, or with a prepaid balance from before plans", () => {
  assert.equal(SKILLS.amount, SKILLS.usd * 100);
  assert.equal(hasSkills(undefined, NOW), false);
  assert.equal(hasSkills(mia, NOW), false);
  assert.equal(hasSkills({ ...mia, ownsSkills: true }, NOW), true);
  assert.equal(hasSkills({ ...mia, balanceMicros: 1 }, NOW), true);
  assert.equal(hasSkills({ ...mia, subscription: plan }, NOW), true);
  assert.equal(hasSkills({ ...mia, subscription: { ...plan, status: "on_hold", until: 500 } }, NOW), true, "a renewal still settling");
  assert.equal(hasSkills({ ...mia, subscription: { ...plan, status: "cancelled", until: 500 } }, NOW), false, "a plan that ended");
  assert.equal(hasSkills({ ...mia, ownsSkills: true, subscription: { ...plan, status: "expired", until: 500 } }, NOW), true, "bought ones outlast it");
});

test("/api/me says whether the account has the skills, and the summary says what they do without a plan", async () => {
  const clock = new FakeClock();
  const store = new MemoryAccountStore();
  const keys = new ApiKeys({ store, clock });
  store.accounts.set("mia", { ...mia });
  const { token } = await keys.create("mia", "rendr on test");
  const me = async () => (await describeMe({ store, keys } as unknown as Parameters<typeof describeMe>[0], `Bearer ${token}`, "https://rendr.test", true)).body as MeResponse;
  const without = await me();
  assert.equal(without.skills, false);
  assert.match(planSummary(without)!, /plan, or buy rendr's skills once \(\$29\).*https:\/\/rendr\.test\/dashboard\?tab=billing/);
  store.accounts.get("mia")!.ownsSkills = true;
  const bought = await me();
  assert.equal(bought.skills, true);
  assert.match(planSummary(bought)!, /own Blender, with their own voice\. Cloud GPUs and rendr's narrator take a monthly plan/);
  assert.equal(planSummary({ ...bought, skills: undefined }), `Choose a monthly plan at ${bought.topUpUrl}.`, "a website from before the skills");
});
