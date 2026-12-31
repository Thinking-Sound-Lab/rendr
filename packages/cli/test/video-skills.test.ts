import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

/* The skills that edit a talking-head video the user filmed. They run on the user's own computer, whoever they are. */
const SKILLS = ["cobalt-reels", "crimson-studio-reels", "cutalike"];
const folder = join(import.meta.dirname, "../skills");
const files = (skill: string) => (readdirSync(join(folder, skill), { recursive: true }) as string[]).filter((name) => /\.\w+$/.test(name));
const read = (skill: string, file: string) => readFileSync(join(folder, skill, file), "utf8");
const run = (command: string, args: string[]) => spawnSync(command, args, { encoding: "utf8" });
const missing = (command: string, ...args: string[]) => (run(command, args).status !== 0 ? `${[command, ...args].join(" ")} unavailable` : false);
const skipPython = missing("python3", "--version");
const skipFfmpeg = skipPython || missing("ffmpeg", "-version");

function temporary(t: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), "rendr-video-skill-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("every video editing skill loads, and is linked by each way of installing the command", () => {
  for (const skill of SKILLS) {
    const header = read(skill, "SKILL.md").match(/^---\nname: ([a-z0-9-]{1,64})\ndescription: (.+)\n---\n/);
    assert.equal(header?.[1], skill);
    assert.ok(header![2]!.length <= 1024, `${skill}: ${header![2]!.length}`);
    for (const script of ["link.ts", "install.sh"]) assert.ok(readFileSync(join(import.meta.dirname, "../scripts", script), "utf8").includes(skill), `${skill} in ${script}`);
  }
});

test("their guides link only to files that ship, and name every script and reference", () => {
  for (const skill of SKILLS) {
    const guides = files(skill).filter((name) => name.endsWith(".md"));
    const text = guides.map((name) => read(skill, name)).join("\n");
    for (const guide of guides) {
      for (const [, target] of read(skill, guide).matchAll(/\]\((?!https?:|#)([^)#]+)/g)) assert.ok(existsSync(join(folder, skill, guide, "..", target!)), `${skill}/${guide}: ${target}`);
    }
    for (const name of files(skill).filter((file) => /^(scripts|references)\/[^/]+\.(py|sh|md)$/.test(file))) {
      const file = name.split("/").at(-1)!;
      const called = files(skill).some((other) => other !== name && /\.(py|sh|md)$/.test(other) && read(skill, other).includes(file.replace(/\.py$/, "")));
      assert.ok(text.includes(file) || called, `${skill}/${name}`);
    }
  }
});

test("nobody's own folders, accounts or apps are left in them", () => {
  for (const skill of SKILLS) {
    for (const file of files(skill).filter((name) => /\.(md|py|sh|js|mjs|json|toml|ya?ml|html|css)$/.test(name) && !name.includes("vendor"))) {
      const text = read(skill, file);
      assert.doesNotMatch(text, /\/Users\/\w|Voyager\.app|CODEX_HOME|pinterest\.|~\/\.claude\/skills/i, `${skill}/${file}`);
      assert.ok(!text.includes(homedir()), `${skill}/${file}`);
    }
  }
});

test("their fonts, icons and libraries come with their licences", () => {
  for (const [skill, licences] of [
    ["cobalt-reels", ["assets/OFL.txt", "assets/icons/LICENSE", "scripts/stage/vendor/three-LICENSE.txt"]],
    ["crimson-studio-reels", ["assets/greatvibes-OFL.txt", "assets/montserrat-OFL.txt"]],
    ["cutalike", ["assets/fonts/Figtree-OFL.txt", "assets/fonts/InstrumentSerif-OFL.txt", "assets/fonts/Inter-OFL.txt"]],
  ] as const) for (const file of licences) assert.ok(read(skill, file).length > 300, `${skill}/${file}`);
  // GSAP may be used, but not passed on as part of a tool like this one: the skill has the user install it.
  assert.ok(!files("cutalike").some((name) => name.includes("gsap")));
});

test("their scripts are valid Python, JavaScript and shell", { skip: skipPython }, () => {
  const paths = (extension: string) => SKILLS.flatMap((skill) => files(skill).filter((name) => name.endsWith(extension)).map((name) => join(folder, skill, name)));
  const python = run("python3", ["-B", "-c", "import ast,sys\nfor f in sys.argv[1:]: ast.parse(open(f,encoding='utf-8').read(),f)", ...paths(".py")]);
  assert.equal(python.status, 0, python.stderr);
  for (const file of paths(".mjs")) assert.equal(run(process.execPath, ["--check", file]).status, 0, file);
  for (const file of paths(".sh")) assert.equal(run("bash", ["-n", file]).status, 0, file);
});

test("Crimson Studio Reels joins shots, graphics and sound into one file of the right length", { skip: skipFfmpeg }, (t) => {
  const root = temporary(t);
  const ffmpeg = (...args: string[]) => assert.equal(run("ffmpeg", ["-v", "error", "-y", ...args]).status, 0);
  ffmpeg("-f", "lavfi", "-i", "testsrc2=s=360x640:r=24:d=2", "-f", "lavfi", "-i", "sine=f=300:d=2", "-pix_fmt", "yuv420p", join(root, "take.mp4"));
  ffmpeg("-f", "lavfi", "-i", "color=red:s=360x640:r=30:d=0.4", "-pix_fmt", "yuv420p", join(root, "number.mp4"));
  ffmpeg("-f", "lavfi", "-i", "color=white@0.5:s=360x640:r=30:d=0.3,format=yuva444p10le", "-c:v", "prores_ks", "-profile:v", "4444", join(root, "line.mov"));
  const edit = {
    shots: [
      { file: "take.mp4", from: 0.2, frames: 15, speed: 1.125, zoom: [1.6, 1.15], ease: 10, grade: "studio" },
      { file: "number.mp4", frames: 12, under: { file: "take.mp4", from: 0.8, speed: 1.125 } },
      { file: "take.mp4", from: 1.2, frames: 13, sound: false },
    ],
    layers: [{ file: "line.mov", at: 4 }],
    music: { file: "take.mp4", db: -20 },
  };
  const assemble = (spec: unknown, name: string) => {
    writeFileSync(join(root, "edit.json"), JSON.stringify(spec));
    return run("python3", ["-B", join(folder, "crimson-studio-reels/scripts/assemble.py"), join(root, "edit.json"), join(root, name), "--draft"]);
  };
  const made = assemble(edit, "reel.mp4");
  assert.equal(made.status, 0, made.stderr);
  const probe = JSON.parse(run("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames", "-of", "json", join(root, "reel.mp4")]).stdout) as { streams: { codec_type: string; width: number; height: number; nb_read_frames: string }[] };
  const picture = probe.streams.find((stream) => stream.codec_type === "video")!;
  assert.deepEqual([picture.width, picture.height, picture.nb_read_frames], [540, 960, "40"]);
  assert.ok(probe.streams.some((stream) => stream.codec_type === "audio"));

  // What's wrong with an edit is said before anything is made.
  const wrong = assemble({ shots: [{ file: "nowhere.mp4", frames: 10 }], layers: [{ file: "line.mov", at: 99 }] }, "wrong.mp4");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /shot 1: no file at .*nowhere\.mp4[\s\S]*layer 1: at must be a frame from 0 to 9/);
  assert.ok(!existsSync(join(root, "wrong.mp4")));
});

test("Cutalike says what a computer is missing, and starts a folder once it's there", (t) => {
  const root = temporary(t);
  const scripts = join(folder, "cutalike/scripts");
  const shell = (command: string) => spawnSync("bash", ["-c", command], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: root, REEL_TOOLS: join(root, "tools") } });
  assert.match(shell(`source "${scripts}/env.sh"`).stdout, /MISSING: HyperFrames and GSAP\. Ask the user/);
  const early = shell(`bash "${scripts}/start.sh" "${root}/reel"`);
  assert.equal(early.status, 1);
  assert.ok(!existsSync(join(root, "reel")));
  assert.equal(shell(`cd "$HOME" && mkdir -p tools/node_modules/gsap/dist && echo gsap > tools/node_modules/gsap/dist/gsap.min.js && bash "${scripts}/start.sh" reel`).status, 0);
  for (const file of ["hf/assets/gsap.min.js", "hf/assets/fonts/figtree-latin-400-normal.woff2", "style.css", "spec.example.json"]) assert.ok(existsSync(join(root, "reel", file)), file);
});
