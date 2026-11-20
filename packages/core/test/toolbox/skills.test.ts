import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

import { prepareToolbox, type SkillSource } from "@rendr/core";

let dir = "";
let bundled = "";
const SOURCE: SkillSource = { repo: "video/skills", commit: "abc123", skills: ["skills/motion"] };
const FILES: Record<string, string> = { "SKILL.md": "---\nname: motion\n---\n", "references/easing.md": "ease out" };

/** GitHub as the toolbox sees it, serving SOURCE's one skill. Counts requests; `down` makes it fail. */
function github() {
  const stub = { requests: 0, down: false };
  const fetcher = async (input: string | URL | Request): Promise<Response> => {
    stub.requests++;
    if (stub.down) return new Response("", { status: 503 });
    const url = String(input);
    if (url === "https://api.github.com/repos/video/skills/git/trees/abc123:skills/motion?recursive=1") {
      const tree = [{ path: "SKILL.md", type: "blob" }, { path: "references", type: "tree" }, { path: "references/easing.md", type: "blob" }];
      return Response.json({ tree, truncated: false });
    }
    const file = url.replace("https://raw.githubusercontent.com/video/skills/abc123/skills/motion/", "");
    return file in FILES ? new Response(FILES[file]) : new Response("", { status: 404 });
  };
  return Object.assign(stub, { fetch: fetcher as typeof fetch });
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), "rendr-toolbox-"));
  bundled = join(dir, "rendr-skill");
  mkdirSync(bundled);
  writeFileSync(join(bundled, "SKILL.md"), "---\nname: rendr\n---\n");
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("the toolbox holds rendr's own skills and downloaded ones, as a Claude plugin and a skills folder", async () => {
  const stub = github();
  const toolbox = await prepareToolbox({ dir: join(dir, "toolbox"), bundled: { rendr: bundled }, sources: [SOURCE], fetch: stub.fetch });

  assert.deepEqual(toolbox.problems, []);
  assert.equal(JSON.parse(readFileSync(join(toolbox.pluginDir, ".claude-plugin", "plugin.json"), "utf8")).name, "rendr");
  assert.deepEqual(readdirSync(toolbox.skillsDir).sort(), ["motion", "rendr"]);
  assert.deepEqual(readdirSync(join(toolbox.pluginDir, "skills")).sort(), ["motion", "rendr"]);
  assert.equal(existsSync(join(toolbox.skillsDir, "..", ".claude-plugin")), false, "Codex skips a skills folder beside a plugin");
  assert.equal(realpathSync(join(toolbox.skillsDir, "rendr")), realpathSync(bundled));
  assert.equal(readFileSync(join(toolbox.skillsDir, "motion", "references", "easing.md"), "utf8"), "ease out");

  const again = await prepareToolbox({ dir: join(dir, "toolbox"), bundled: { rendr: bundled }, sources: [SOURCE], fetch: stub.fetch });
  assert.deepEqual(again.problems, []);
  assert.equal(stub.requests, 3, "nothing new, so nothing downloaded again");
});

test("when GitHub can't be reached, the earlier copy stays and the next launch tries again", async () => {
  const stub = github();
  const moved = { ...SOURCE, commit: "def456" };
  stub.down = true;
  const toolbox = await prepareToolbox({ dir: join(dir, "toolbox"), bundled: { rendr: bundled }, sources: [moved], fetch: stub.fetch });

  assert.match(toolbox.problems.join(), /Couldn't download video\/skills's skills: GitHub answered 503/);
  assert.equal(readFileSync(join(toolbox.skillsDir, "motion", "SKILL.md"), "utf8"), FILES["SKILL.md"]);
  assert.equal(existsSync(join(toolbox.skillsDir, "rendr", "SKILL.md")), true);

  const before = stub.requests;
  await prepareToolbox({ dir: join(dir, "toolbox"), bundled: { rendr: bundled }, sources: [moved], fetch: stub.fetch });
  assert.ok(stub.requests > before, "tried again");
  assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith("toolbox-")), [], "no half-built toolbox left behind");
});
