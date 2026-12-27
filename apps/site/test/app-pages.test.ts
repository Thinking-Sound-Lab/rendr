import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { MACHINES } from "@rendr/core/catalog";

import { FILMS, film, KINDS, loop, still } from "../components/app/films.ts";
import { gpuCard } from "../components/app/gpus.ts";
import { connection, WAYS } from "../lib/agents.ts";

const published = (path: string) => existsSync(fileURLToPath(new URL(`../public${path}`, import.meta.url)));

test("every film in the grid has its files, and every chip has films", () => {
  for (const item of FILMS) {
    for (const file of [item.video, item.mobile, item.captions, loop(item), still(item)]) if (file) assert.ok(published(file), `${item.title}: ${file}`);
    assert.equal(film(item.name), item);
  }
  assert.equal(new Set(FILMS.map(item => item.name)).size, FILMS.length);
  for (const kind of KINDS) assert.ok(FILMS.some(item => item.kind === kind), kind);
});

test("every GPU has its card, turning and still", () => {
  for (const machine of Object.values(MACHINES)) for (const kind of ["mp4", "webp"]) assert.ok(published(`${gpuCard(machine)}.${kind}`), `${machine.gpu}: ${kind}`);
});

test("each way to connect adds Rendr's own server", () => {
  const url = "https://rendr.example/mcp";
  for (const { id } of WAYS) {
    const { link, paste, open, chat } = connection(id, url);
    assert.ok((link?.byHand.text ?? paste)?.includes(url), id);
    assert.ok(open ?? chat, id);
  }
  assert.equal(new URL(connection("claude", url).link!.href).searchParams.get("connectorUrl"), url);
  assert.deepEqual(JSON.parse(atob(new URL(connection("cursor", url).link!.href).searchParams.get("config")!)), { url });
});

test("a link that opens a chat carries the whole prompt", () => {
  const prompt = "Use Rendr & ask: what's 100% + 1?";
  assert.equal(new URL(connection("claude", "").open!(prompt)).searchParams.get("q"), prompt);
  assert.equal(new URL(connection("cursor", "").open!(prompt)).searchParams.get("text"), prompt);
});
