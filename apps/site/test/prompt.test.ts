import assert from "node:assert/strict";
import { test } from "node:test";
import { SHORTS } from "../components/renders.ts";
import { previewPrompt, shortPrompt } from "../lib/prompt.ts";

test("starter prompts work without installed slash commands and ask before spending", () => {
  for (const prompt of [previewPrompt, ...SHORTS.map(film => shortPrompt(film.prompt))]) {
    assert.doesNotMatch(prompt, /^\s*\//);
    assert.match(prompt, /Rendr/);
    assert.match(prompt, /Ask before spending/);
  }
  assert.match(previewPrompt, /local access/);
});
