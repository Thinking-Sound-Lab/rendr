import assert from "node:assert/strict";
import { test } from "node:test";

import { looksSignedIn } from "../lib/signed-in.ts";

test("a session's cookie looks signed in, whole or in parts", () => {
  assert.equal(looksSignedIn("sb-abcdef-auth-token=base64-eyJ"), true);
  assert.equal(looksSignedIn("theme=dark; sb-abcdef-auth-token.0=base64-eyJ; sb-abcdef-auth-token.1=xyz"), true);
});

test("no cookie, an emptied one and a sign-in that wasn't finished don't", () => {
  for (const cookies of ["", "theme=dark", "sb-abcdef-auth-token=", "sb-abcdef-auth-token=; theme=dark", "sb-abcdef-auth-token-code-verifier=base64-abc", "not-sb-abcdef-auth-token=1"]) {
    assert.equal(looksSignedIn(cookies), false, cookies);
  }
});
