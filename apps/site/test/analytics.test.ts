import assert from "node:assert/strict";
import { test } from "node:test";

import type { CaptureResult } from "posthog-js";

import { pageOnly, postHogUpstream } from "../lib/analytics.ts";

const origin = "https://rendr.example";

function pageview(properties: Record<string, unknown>): CaptureResult {
  return { uuid: "u", event: "$pageview", properties };
}

for (const [description, input, expected] of [
  ["removes device codes", "/device?code=BCDF-GHJK", "/device"],
  ["removes nested sign-in links", "/login?next=%2Fdevice%3Fcode%3DBCDF-GHJK", "/login"],
  ["removes checkout details", "/dashboard?payment_id=pay_123&status=succeeded", "/dashboard"],
  ["removes fragments", "/#pricing", "/"],
  ["preserves plain paths", "/privacy", "/privacy"],
] as const) {
  test(`analytics ${description}`, () => {
    assert.deepEqual(pageOnly(pageview({ $current_url: origin + input, $pathname: "/x" })), pageview({
      $current_url: origin + expected,
      $pathname: "/x",
    }));
  });
}

test("analytics cleans every address, referrers and person properties included", () => {
  const event: CaptureResult = {
    ...pageview({ $referrer: `${origin}/device?code=BCDF-GHJK`, utm_source: "youtube", $browser: "Chrome", n: 3 }),
    $set_once: { $initial_current_url: `${origin}/dashboard?payment_id=pay_1` },
  };
  assert.deepEqual(pageOnly(event), {
    ...pageview({ $referrer: `${origin}/device`, utm_source: "youtube", $browser: "Chrome", n: 3 }),
    $set_once: { $initial_current_url: `${origin}/dashboard` },
  });
});

test("analytics passes a dropped event on", () => {
  assert.equal(pageOnly(null), null);
});

test("analytics forwards to PostHog's region", () => {
  assert.deepEqual(postHogUpstream(), { ingest: "https://us.i.posthog.com", assets: "https://us-assets.i.posthog.com" });
  assert.deepEqual(postHogUpstream(" https://eu.i.posthog.com/ "), {
    ingest: "https://eu.i.posthog.com",
    assets: "https://eu-assets.i.posthog.com",
  });
  assert.deepEqual(postHogUpstream(""), postHogUpstream());
});

test("analytics skips forwarding to a bad PostHog address instead of breaking the build", () => {
  for (const host of ["http://us.i.posthog.com", "us.i.posthog.com", "https://us.i.posthog.com/path", "https://a b"]) {
    assert.equal(postHogUpstream(host), undefined, host);
  }
});
