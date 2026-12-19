import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

import { homePath, homeRoute, PAGE_CURRENCIES, pageCurrency, visitorCurrency } from "../lib/currency.ts";

const from = (country?: string) => new Headers(country ? { "x-vercel-ip-country": country } : {});

test("on Vercel, only visitors in India are shown rupees, on the home page and the dashboard alike", () => {
  process.env.VERCEL = "1";
  try {
    for (const country of ["IN", "in"]) {
      assert.equal(visitorCurrency(from(country)), "INR");
      assert.equal(homePath(from(country)), "/home/inr");
    }
    for (const country of ["US", "GB", "NP", undefined]) {
      assert.equal(visitorCurrency(from(country)), "USD");
      assert.equal(homePath(from(country)), "/home/usd");
    }
  } finally {
    delete process.env.VERCEL;
  }
});

test("off Vercel, where anyone could write the country header, everyone is shown dollars", () => {
  const vercel = process.env.VERCEL;
  delete process.env.VERCEL;
  try {
    assert.equal(visitorCurrency(from("IN")), "USD");
    assert.equal(homePath(from("IN")), "/home/usd");
  } finally {
    if (vercel !== undefined) process.env.VERCEL = vercel;
  }
});

test("the home page is built in each currency a visitor can be sent to", () => {
  assert.deepEqual(PAGE_CURRENCIES.map(pageCurrency), ["USD", "INR"]);
  assert.equal(pageCurrency("anything"), "USD");
});

test("the home and pricing pages are served in the visitor's currency, and /home/... sends people back to them", () => {
  process.env.VERCEL = "1";
  try {
    assert.deepEqual(homeRoute("/", from("IN")), { rewrite: "/home/inr" });
    assert.deepEqual(homeRoute("/", from("US")), { rewrite: "/home/usd" });
    assert.deepEqual(homeRoute("/", from()), { rewrite: "/home/usd" });
    for (const path of ["/home", "/home/inr", "/home/usd"]) assert.deepEqual(homeRoute(path, from("IN")), { redirect: "/" }, path);
    assert.deepEqual(homeRoute("/pricing", from("IN")), { rewrite: "/home/inr/pricing" });
    assert.deepEqual(homeRoute("/pricing", from()), { rewrite: "/home/usd/pricing" });
    for (const path of ["/pricing/", "/home/inr/pricing", "/home/usd/pricing/"]) assert.deepEqual(homeRoute(path, from("IN")), { redirect: "/pricing" }, path);
    for (const path of ["/homes", "/dashboard", "/privacy", "/pricing/more"]) assert.equal(homeRoute(path, from("IN")), undefined, path);
  } finally {
    delete process.env.VERCEL;
  }
  // There's no app/page.tsx or app/pricing, so without the middleware seeing these addresses there are no such pages.
  const middleware = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
  const matcher = /matcher:\s*(\[[^\]]*\])/.exec(middleware)?.[1];
  assert.ok(matcher, "middleware.ts has a matcher");
  for (const path of ['"/"', '"/pricing"', '"/home/:path*"']) assert.ok(matcher.includes(path), path);
  assert.match(middleware, /homeRoute\(request\.nextUrl\.pathname/);
});
