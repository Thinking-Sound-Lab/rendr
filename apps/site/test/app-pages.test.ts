import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { MACHINES } from "@rendr/core/catalog";

import { FILMS, film, KINDS, LOOKS, loop, shots, still } from "../components/app/films.ts";
import { gpuCard } from "../components/app/gpus.ts";
import { CATEGORIES, countOf, FILTERS, ITEMS, search, SKILLS, SOON } from "../components/app/skills.ts";
import { connection, WAYS } from "../lib/agents.ts";

const published = (path: string) => existsSync(fileURLToPath(new URL(`../public${path}`, import.meta.url)));

test("every film in the library has its files, and every kind and look has films", () => {
  for (const item of FILMS) {
    for (const file of [item.video, item.mobile, item.captions, loop(item), still(item), ...(item.wide ? [] : shots(item.name))]) if (file) assert.ok(published(file), `${item.title}: ${file}`);
    assert.equal(film(item.name), item);
  }
  assert.equal(new Set(FILMS.map(item => item.name)).size, FILMS.length);
  for (const kind of KINDS) assert.ok(FILMS.some(item => item.kind === kind), kind);
  for (const look of LOOKS) assert.ok(FILMS.some(item => item.look === look), look);
});

test("every skill has its pictures, and only a category without one says it's coming", () => {
  for (const { name, cover } of SKILLS) for (const file of [cover.loop, cover.still, ...(cover.sides ?? [])]) assert.ok(published(file), `${name}: ${file}`);
  for (const category of CATEGORIES) assert.equal(SOON.includes(category), !SKILLS.some(skill => skill.category === category), category);
});

test("each filter counts the cards it shows", () => {
  for (const { id, options } of FILTERS) {
    for (const option of options) {
      const count = countOf(id, option);
      assert.equal(search({ picked: { [id]: [option] } }).length, count, option);
      assert.equal(count === 0, SOON.some(category => category === option), option);
    }
  }
});

test("the library narrows by tab, filters and words together", () => {
  assert.equal(search({}).length, ITEMS.length);
  assert.equal(search({ show: "Skills" }).length, SKILLS.length);
  assert.equal(search({ show: "Films" }).length, FILMS.length);
  const either = search({ picked: { story: ["Fiction", "Scenes"] } }).length;
  assert.equal(either, countOf("story", "Fiction") + countOf("story", "Scenes"));
  assert.deepEqual(search({ picked: { story: ["Fiction"], look: ["Stick figures"] } }).map(item => item.id), ["burglars"]);
  assert.deepEqual(search({ query: "  PIZZA shop " }).map(item => item.id), ["daily-pizza"]);
  assert.ok(search({ query: "man's" }).length > 0, "a straight apostrophe finds a curly one");
  assert.deepEqual(search({ query: "pizza", show: "Skills" }), []);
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
