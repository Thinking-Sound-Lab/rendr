import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, scopeKey, unscopeKey } from "@rendr/core";

const UID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

test("a customer's keys go in their own folder of each top folder", () => {
  assert.equal(scopeKey(UID, "projects/p-1/scene.blend"), `projects/${UID}/p-1/scene.blend`);
  assert.equal(scopeKey(UID, "jobs/j-1/chunks/0.status"), `jobs/${UID}/j-1/chunks/0.status`);
  assert.equal(scopeKey(UID, "jobs/tasks/t-1/status"), `jobs/${UID}/tasks/t-1/status`);
  assert.equal(scopeKey(UID, "projects/p-1/runs/"), `projects/${UID}/p-1/runs/`, "a prefix");
  assert.equal(scopeKey(UID, "projects/"), `projects/${UID}/`, "the customer's whole folder");
  assert.equal(unscopeKey(UID, `projects/${UID}/p-1/scene.blend`), "projects/p-1/scene.blend");
  assert.equal(unscopeKey(UID, "projects/someone-else/p-1/scene.blend"), undefined);
});

test("nothing outside them, and nothing that could climb out", () => {
  for (const key of ["", "projects", "other/p-1", "projects//x", "projects/../x", "projects/./x", "projects/p-1/../../jobs/x", "/projects/x", "projects/a\\b", "projects/a\nb"]) {
    assert.throws(() => scopeKey(UID, key), (error) => error instanceof CloudError && error.code === "invalid", JSON.stringify(key));
  }
  assert.throws(() => scopeKey("not-a-uid", "projects/p-1"), /customer id/);
});
