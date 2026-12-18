import assert from "node:assert/strict";
import { test } from "node:test";
import { homePath, PAGE_CURRENCIES, pageCurrency, visitorCurrency } from "../lib/currency.ts";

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
