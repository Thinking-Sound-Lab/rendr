import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { coreDir, setCoreDir } from "@rendr/core";

const packageDir = join(import.meta.dirname, "..");

test("core's files come from its own package, whatever the environment says", () => {
  // Earlier desktop builds exported RENDR_CORE_DIR, which reached the `rendr` command their agents ran: a newer
  // checkout then looked for cloud/project-machine.py in an older one that didn't have it.
  process.env.RENDR_CORE_DIR = join(packageDir, "no-such-folder");
  try {
    assert.equal(coreDir(), packageDir);
    assert.ok(existsSync(join(coreDir(), "cloud", "project-machine.py")));
  } finally {
    delete process.env.RENDR_CORE_DIR;
  }
});

test("a program that bundles core says where its files are", () => {
  setCoreDir("/Applications/rendr.app/Contents/Resources/core");
  assert.equal(coreDir(), "/Applications/rendr.app/Contents/Resources/core");
});
