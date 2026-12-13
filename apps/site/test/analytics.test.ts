import assert from "node:assert/strict";
import { test } from "node:test";

import { pageOnly } from "../lib/analytics.ts";

const origin = "https://rendr.example";

for (const [description, input, expected] of [
  ["removes device codes", "/device?code=BCDF-GHJK", "/device"],
  ["removes nested sign-in links", "/login?next=%2Fdevice%3Fcode%3DBCDF-GHJK", "/login"],
  ["removes checkout details", "/dashboard?payment_id=pay_123&status=succeeded", "/dashboard"],
  ["removes fragments", "/#pricing", "/"],
  ["preserves plain paths", "/privacy", "/privacy"],
] as const) {
  test(`analytics ${description}`, () => {
    assert.deepEqual(pageOnly({ type: "pageview", url: origin + input }), {
      type: "pageview",
      url: origin + expected,
    });
  });
}
