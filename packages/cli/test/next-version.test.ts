import assert from "node:assert/strict";
import { test } from "node:test";

import { nextVersion } from "../scripts/next-version.ts";

test("each release raises the newest tag's patch", () => {
  assert.equal(nextVersion("0.1.0", ["v0.1.0"]), "0.1.1");
  assert.equal(nextVersion("0.1.0", ["v0.1.0", "v0.1.9", "v0.1.10", "v0.1.2"]), "0.1.11", "compared as numbers, not text");
});

test("a major or minor raised by hand in package.json is the next release, once", () => {
  assert.equal(nextVersion("0.2.0", ["v0.1.0", "v0.1.7"]), "0.2.0");
  assert.equal(nextVersion("0.2.0", ["v0.1.7", "v0.2.0"]), "0.2.1");
  assert.equal(nextVersion("1.0.0", ["v0.9.3"]), "1.0.0");
});

test("with no release tags yet, package.json's version; other tags don't count", () => {
  assert.equal(nextVersion("0.1.0", []), "0.1.0");
  assert.equal(nextVersion("0.1.0", ["desktop-1", "v1.2", "v0.3.0-beta"]), "0.1.0");
  assert.throws(() => nextVersion("one", []), /isn't a release version/);
});
