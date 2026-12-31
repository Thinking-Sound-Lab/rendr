import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { MACHINES } from "@rendr/core/catalog";

import { FILMS, film, KINDS, LOOKS, loop, shots, still } from "../components/app/films.ts";
import { gpuCard } from "../components/app/gpus.ts";
import { byCategory, CATEGORIES, countOf, FILTERS, ITEMS, search, SHOWS, SKILLS } from "../components/app/skills.ts";
import { connection, WAYS } from "../lib/agents.ts";
import { PAGES } from "../lib/pages.ts";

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

test("every skill has its pictures, and every category has a skill, shown before its films", () => {
  for (const { name, cover } of SKILLS) for (const file of [cover.loop, cover.still, ...(cover.sides ?? [])]) assert.ok(published(file), `${name}: ${file}`);
  assert.deepEqual(CATEGORIES.map(({ name }) => name), ["Stickman", "3D", "Video editor"]);
  const row = byCategory(ITEMS, 4);
  assert.equal(row.length, CATEGORIES.length);
  for (const { name, all, items } of row) {
    assert.ok(items[0]!.skill, name);
    assert.ok(items.length <= 4 && items.every((item, index) => item === all[index]), name);
    assert.deepEqual(all, search({ show: name }));
    const firstFilm = all.findIndex(item => item.film);
    if (firstFilm >= 0) assert.ok(all.slice(firstFilm).every(item => item.film), name);
  }
});

test("the video editing skills are for videos people film themselves, so no animated film stands beside them", () => {
  assert.deepEqual(search({ show: "Video editor" }).map(({ skill }) => skill?.page), ["cobalt", "crimson", "cutalike"]);
  assert.ok(FILMS.every(({ look, name }) => ITEMS.find(({ id }) => id === name)!.category === (look === "Stick figures" ? "Stickman" : "3D")));
});

test("each video editing page names a skill the rendr command installs", () => {
  for (const { page, name } of SKILLS.filter(skill => skill.category === "Video editor")) {
    const source = readFileSync(new URL(`../app${PAGES[page].path}/page.tsx`, import.meta.url), "utf8");
    const folder = source.match(/folder="([a-z-]+)"/)?.[1];
    assert.ok(folder && existsSync(new URL(`../../../packages/cli/skills/${folder}/SKILL.md`, import.meta.url)), name);
  }
});

test("each filter counts the cards it shows", () => {
  for (const { id, options } of FILTERS) {
    for (const option of options) {
      const count = countOf(id, option);
      assert.ok(count > 0, option);
      assert.equal(search({ picked: { [id]: [option] } }).length, count, option);
      assert.equal(CATEGORIES.reduce((sum, { name }) => sum + countOf(id, option, name), 0), count, option);
    }
  }
});

test("the library narrows by tab, filters and words together", () => {
  assert.equal(search({}).length, ITEMS.length);
  assert.equal(SHOWS.slice(1).reduce((sum, show) => sum + search({ show }).length, 0), ITEMS.length);
  assert.equal(search({ picked: { type: ["Skills"] } }).length, SKILLS.length);
  assert.equal(search({ picked: { type: ["Films"] } }).length, FILMS.length);
  const either = search({ picked: { story: ["Fiction", "Scenes"] } }).length;
  assert.equal(either, countOf("story", "Fiction") + countOf("story", "Scenes"));
  assert.deepEqual(search({ picked: { story: ["Fiction"], look: ["Stick figures"] } }).map(item => item.id), ["burglars"]);
  assert.deepEqual(search({ query: "  PIZZA shop " }).map(item => item.id), ["daily-pizza"]);
  assert.ok(search({ query: "man's" }).length > 0, "a straight apostrophe finds a curly one");
  assert.deepEqual(search({ query: "pizza", show: "Video editor" }), []);
  assert.equal(search({ query: "talking head" }).length, 3);
  assert.deepEqual(search({ query: "talking pizza" }), [], "every word has to match");
  assert.equal(search({ query: "video editor" }).length, 3);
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
