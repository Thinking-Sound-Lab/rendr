import assert from "node:assert/strict";
import { test } from "node:test";

import { param, safeNext } from "../lib/next-path.ts";

test("after sign-in, people go only to paths on this site", () => {
  assert.equal(safeNext("/dashboard"), "/dashboard");
  assert.equal(safeNext("/device?code=BCDF-GHJK"), "/device?code=BCDF-GHJK");
  assert.equal(safeNext(undefined), "/dashboard");
  assert.equal(safeNext(null), "/dashboard");
  assert.equal(safeNext(""), "/dashboard");
  assert.equal(safeNext("/device/../dashboard"), "/dashboard");
  const away = [
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "https://evil.example/",
    "javascript:alert(1)",
    "\t//evil.example",
    // Dot segments that leave "//evil.example" once resolved.
    "/.//evil.example",
    "/..//evil.example",
    "/%2e//evil.example",
    "/%2E%2E//evil.example",
    "/a/..//evil.example",
    "/./\\evil.example",
  ];
  for (const next of away) {
    assert.equal(safeNext(next), "/dashboard", JSON.stringify(next));
    // Whatever it returns stays here once resolved, as the redirect resolves it.
    assert.equal(new URL(safeNext(next), "https://rendr.example").origin, "https://rendr.example");
  }
});

test("a repeated query parameter counts once", () => {
  assert.equal(param(["/a", "/b"]), "/a");
  assert.equal(param("/a"), "/a");
  assert.equal(param(undefined), undefined);
});
