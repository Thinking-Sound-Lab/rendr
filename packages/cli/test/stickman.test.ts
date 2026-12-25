import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test, type TestContext } from "node:test";

const skill = join(import.meta.dirname, "../skills/stickman");
const scripts = join(skill, "scripts");
const python = (args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync("python3", ["-B", ...args], { encoding: "utf8", env: { ...process.env, ...env } });
const skip = python(["--version"]).status !== 0 ? "Python 3 unavailable" : false;

const PLAN = {
  balanceMicros: 0, subscription: { credits: 400, creditsPerHour: { "g6.xlarge": 60 } },
  audioRates: { unit: "credits", narrationPer600Characters: 5, effectPer5Seconds: 1, musicPer30Seconds: 6 },
};
const PREPAID = {
  balanceMicros: 25_000_000,
  audioRates: { unit: "USD", narrationPer600Characters: 0.1, effectPer5Seconds: 0.02, musicPer30Seconds: 0.12 },
};

/** A folder with a stand-in `rendr` that answers only `whoami --json`, and empty stand-ins for the video packages. */
function computer(t: TestContext, me: unknown): { root: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(join(tmpdir(), "rendr-stickman-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), packages = join(root, "packages");
  for (const folder of [bin, packages, join(packages, "PIL")]) mkdirSync(folder);
  writeFileSync(join(root, "me.json"), JSON.stringify(me));
  writeFileSync(join(bin, "rendr"), `#!/bin/sh\n[ "$*" = "whoami --json" ] && exec cat '${join(root, "me.json")}'\necho "unexpected: $*" >&2\nexit 1\n`, { mode: 0o755 });
  for (const name of ["cv2", "numpy", "soundfile", "librosa", "PIL/Image", "PIL/ImageDraw", "PIL/ImageFont", "PIL/__init__"]) writeFileSync(join(packages, `${name}.py`), "");
  return { root, env: { PATH: `${bin}${delimiter}${process.env.PATH}`, PYTHONPATH: packages } };
}

test("the skill names every script and guide it has, and keeps nobody's own folders in them", () => {
  const guide = readFileSync(join(skill, "SKILL.md"), "utf8");
  for (const folder of ["scripts", "references"]) {
    for (const file of readdirSync(join(skill, folder)).filter((name) => /\.(py|md)$/.test(name))) {
      assert.ok(guide.includes(`${folder}/${file}`), file);
      assert.ok(!readFileSync(join(skill, folder, file), "utf8").includes(homedir()), file);
    }
  }
});

test("scenes are timed on the narration's words, in the script's spelling", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-stickman-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const example = join(scripts, "example_data");
  cpSync(join(example, "words.json"), join(root, "words.json"));
  const timed = python([join(scripts, "scenes.py"), join(root, "words.json"), join(example, "plan.txt"), "--script", join(example, "script.txt"), "--out", join(root, "scenes.json")]);
  assert.equal(timed.status, 0, timed.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "scenes.json"), "utf8")), JSON.parse(readFileSync(join(example, "scenes.json"), "utf8")));
  const checked = python([join(scripts, "check_script.py"), join(example, "script.txt"), "--lines"]);
  assert.equal(checked.status, 0, checked.stderr);
});

test("the cloud render is priced in what the account pays in, and nothing starts without --pay", { skip }, (t) => {
  for (const [me, price] of [[PLAN, /7 credits to 8 credits .* Stops at 200 credits\. The account has 400 credits/], [PREPAID, /\$0\.16 to \$0\.19 .* Stops at \$5\.00\. The account has \$25\.00/]] as const) {
    const { root, env } = computer(t, me);
    const args = [join(scripts, "cloud_render.py"), join(scripts, "example_scene.py"), join(scripts, "example_data", "scenes.json"), join(root, "out")];
    const plan = python(args, env);
    assert.match(plan.stdout, price, plan.stderr);
    assert.match(plan.stderr, /Nothing started/);
    assert.match(python([...args, "--machine", "g9.huge"], env).stderr, /g9\.huge/);
  }
});

test("the voice is priced in what the account pays in, and nothing is sent without --pay", { skip }, (t) => {
  for (const [me, price] of [[PLAN, /10 credits\. Nothing sent/], [PREPAID, /\$0\.20\. Nothing sent/]] as const) {
    const { root, env } = computer(t, me);
    writeFileSync(join(root, "spoken.txt"), "He ran. ".repeat(100));
    assert.match(python([join(scripts, "rendr_audio.py"), "voice", join(root, "spoken.txt"), join(root, "out")], env).stderr, price);
  }
});
