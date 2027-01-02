import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { MACHINES } from "@rendr/core/catalog";

import { SKILL_NAME, SOLD_SKILLS } from "../../../packages/cli/scripts/animation-skill.ts";
import { FILMS, film, KINDS, LOOKS, loop, shots, still } from "../components/app/films.ts";
import { GALLERIES } from "../components/app/galleries.ts";
import { gpuCard } from "../components/app/gpus.ts";
import { byOutput, pickedIn, search, SKILLS } from "../components/app/skills.ts";
import { connection, WAYS } from "../lib/agents.ts";
import { PAGES } from "../lib/pages.ts";

const published = (path: string) => existsSync(fileURLToPath(new URL(`../public${path}`, import.meta.url)));

test("every film has its files, and every kind and look has films", () => {
  for (const item of FILMS) {
    for (const file of [item.video, item.mobile, item.captions, loop(item), still(item), ...(item.wide ? [] : shots(item.name))]) if (file) assert.ok(published(file), `${item.title}: ${file}`);
    assert.equal(film(item.name), item);
  }
  assert.equal(new Set(FILMS.map(item => item.name)).size, FILMS.length);
  for (const kind of KINDS) assert.ok(FILMS.some(item => item.kind === kind), kind);
  for (const look of LOOKS) assert.ok(FILMS.some(item => item.look === look), look);
});

test("the library is the five skills, and each output has some", () => {
  assert.deepEqual(SKILLS.map(({ name, output }) => [name, output]), [
    ["3D animation", "3D animation"], ["Stickman stories", "Stickman"], ["Cobalt Reels", "Video"], ["Crimson Studio Reels", "Video"], ["Cutalike", "Video"],
  ]);
  assert.deepEqual(byOutput.map(({ name, skills }) => [name, skills.length]), [["3D animation", 1], ["Stickman", 1], ["Video", 3]]);
  for (const { name, cover } of SKILLS) for (const file of [cover.loop, cover.still, ...(cover.sides ?? [])]) assert.ok(published(file), `${name}: ${file}`);
});

test("each skill's page starts with a loop, then shows other things it made", () => {
  for (const { page, name, updated } of SKILLS) {
    const [first, ...others] = GALLERIES[page];
    assert.equal(first?.kind, "loop", name);
    assert.ok(others.length >= 3 && others.length <= 4 && others.every(shot => shot.kind !== "loop"), name);
    assert.equal(new Set(GALLERIES[page].map(shot => shot.still)).size, others.length + 1, `${name}: a picture twice`);
    for (const { kind, label, alt, still, video, captions } of GALLERIES[page]) {
      assert.ok(label && alt, name);
      assert.equal(Boolean(video), kind !== "picture", `${name}: ${label}`);
      for (const file of [still, video, captions]) if (file) assert.ok(published(file), `${name}: ${file}`);
    }
    assert.match(updated, /^20\d\d-\d\d-\d\d$/, name);
  }
});

test("the video skills are for videos people film themselves, so none shows an animated film", () => {
  const films = FILMS.flatMap(item => [loop(item), still(item), ...shots(item.name)]);
  for (const { name, cover, promise, page } of SKILLS.filter(skill => skill.output === "Video")) {
    assert.match(promise, /talking-head/, name);
    for (const file of [cover.loop, cover.still, ...(cover.sides ?? []), ...GALLERIES[page].flatMap(shot => [shot.still, shot.video ?? ""])]) assert.ok(!films.includes(file), `${name}: ${file}`);
  }
});

test("each video skill's page names a skill the rendr command installs", () => {
  for (const { page, name } of SKILLS.filter(skill => skill.output === "Video")) {
    const source = readFileSync(new URL(`../app${PAGES[page].path}/page.tsx`, import.meta.url), "utf8");
    const folder = source.match(/folder="([a-z-]+)"/)?.[1];
    assert.ok(folder && existsSync(new URL(`../../../packages/cli/skills/${folder}/SKILL.md`, import.meta.url)), name);
  }
});

test("the zip sold once holds every skill in the library, as the site says", () => {
  const folders = { skill: SKILL_NAME, stickman: "stickman", cobalt: "cobalt-reels", crimson: "crimson-studio-reels", cutalike: "cutalike" };
  assert.deepEqual(SKILLS.map(({ page }) => folders[page]), [...SOLD_SKILLS]);
});

test("the library narrows by output and words together", () => {
  const names = (asked: Parameters<typeof search>[0]) => search(asked).map(({ name }) => name);
  assert.equal(search({}).length, SKILLS.length);
  for (const { name, skills } of byOutput) assert.deepEqual(search({ outputs: [name] }), skills);
  assert.deepEqual(names({ outputs: ["Stickman", "3D animation"] }), ["3D animation", "Stickman stories"]);
  assert.deepEqual(names({ query: "  TALKING head " }), ["Cobalt Reels", "Crimson Studio Reels", "Cutalike"]);
  assert.deepEqual(names({ query: "blender topic" }), ["3D animation"], "every word has to match");
  assert.deepEqual(names({ query: "talking", outputs: ["Stickman"] }), []);
});

test("an address picks the outputs it names", () => {
  assert.deepEqual(pickedIn("?output=video"), ["Video"]);
  assert.deepEqual(pickedIn("?q=reel&output=stickman&output=3d-animation"), ["3D animation", "Stickman"]);
  assert.deepEqual(pickedIn("?output=slides"), []);
});

test("the landing page's rows of drawings are as wide as their styles say", () => {
  const styles = readFileSync(new URL("../components/app/tiles.module.css", import.meta.url), "utf8");
  for (const row of [1, 2]) {
    const [, width, height] = readFileSync(new URL(`../public/art/tiles-${row}.svg`, import.meta.url), "utf8").match(/viewBox="0 0 (\d+) (\d+)"/)!;
    assert.ok(styles.includes(`calc(var(--tile) * ${width} / ${height})`), `row ${row}`);
    assert.ok(styles.includes(`/art/tiles-${row}.svg`), `row ${row}`);
  }
});

test("every style uses the colors app/globals.css names", () => {
  const site = new URL("..", import.meta.url);
  const sheets = ["app", "components"].flatMap((folder) => (readdirSync(new URL(folder, site), { recursive: true }) as string[]).map((name) => `${folder}/${name}`))
    .filter((name) => name.endsWith(".css") && name !== "app/globals.css");
  assert.ok(sheets.length > 10);
  const names = readFileSync(new URL("app/globals.css", site), "utf8");
  for (const sheet of sheets) {
    // A mask's black is how much of something shows, not a color.
    const styles = readFileSync(new URL(encodeURI(sheet), site), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/mask-image:[^;]+;/g, "");
    assert.deepEqual(styles.match(/#[\da-f]{3,8}\b(?=[^{}]*[;}])|\b(?:rgb|hsl)a?\([^)]*\)/gi) ?? [], [], sheet);
    for (const [, name] of styles.matchAll(/var\((--(?:on-|orange|bright|backdrop|shadow|sale|good|bad)[\w-]*)\)/g)) assert.ok(names.includes(`  ${name}:`), `${sheet}: ${name}`);
  }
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
