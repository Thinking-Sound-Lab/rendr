import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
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
const skipPackages = skipFfmpeg || missing("python3", "-c", "import cv2, scipy");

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

test("Cobalt Reels says when a preview couldn't be written", { skip: process.platform === "win32" }, (t) => {
  const root = temporary(t);
  for (const name of ["motion", "node_modules/puppeteer-core"]) mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, "motion/render.mjs"), read("cobalt-reels", "scripts/stage/render.mjs"));
  // A stand-in for the browser, which sends one tiny frame for each still.
  writeFileSync(join(root, "node_modules/puppeteer-core/index.js"), `let url;
    const evaluate = async (ask, ...args) => args.length === 3 ? { W: 2, H: 2 } : void await (await fetch(url, { method: "POST", body: Buffer.alloc(6) })).text();
    exports.launch = async () => ({ newPage: async () => ({ on() {}, goto: async (to) => { url = to; }, waitForFunction: async () => {}, evaluate }), close: async () => {} });`);
  const still = (ends: number) => {
    writeFileSync(join(root, "ffmpeg"), `#!/bin/sh\ncat > /dev/null\nexit ${ends}\n`, { mode: 0o755 });
    return spawnSync(process.execPath, ["motion/render.mjs", "still", "tools", "0,60"], { cwd: root, encoding: "utf8", timeout: 30_000, env: { ...process.env, CHROME: process.execPath, FFMPEG: join(root, "ffmpeg"), PUPPETEER_ROOT: join(root, "package.json") } });
  };
  assert.equal(still(0).status, 0);
  const failed = still(1);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /ffmpeg 1/);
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

/* A Cutalike working folder with a one-second reel that's already rendered, and a stand-in for HyperFrames that answers what `hf` says. */
function reel(t: TestContext) {
  const root = temporary(t);
  for (const name of ["hf/assets", "build", "qa", "tools/venv/bin"]) mkdirSync(join(root, name), { recursive: true });
  const write = (name: string, text: string) => writeFileSync(join(root, name), text, { mode: 0o755 });
  const spec = {
    name: "Reel", source: "take.mp4", crop: "320:320:0:0", canvas: [320, 568], picture: [0, 124, 320, 320], grade: "null", segments: [[0, 30]],
    shots: [{ id: "a", type: "face", at: [0, 30] }] as Record<string, unknown>[],
  };
  const setSpec = (changes: Partial<typeof spec>) => write("spec.json", JSON.stringify({ ...spec, ...changes }));
  const ffmpeg = (...args: string[]) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { cwd: root }).status, 0, args.join(" "));
  const picture = (frames: number, file = "build/picture.mp4") => ffmpeg("-f", "lavfi", "-i", "testsrc2=s=320x568:r=30", "-frames:v", String(frames), "-pix_fmt", "yuv420p", file);
  const hf = (answer: { ok: boolean; [part: string]: unknown }, render: string) =>
    write("hyperframes", `#!/bin/sh\nif [ "$1" = check ]; then echo '${JSON.stringify(answer)}'; ${answer.ok ? "exit 0" : "exit 1"}; fi\necho rendered >> ../build/renders\n${render}\n`);
  setSpec({});
  write("style.css", "");
  write("tools/venv/bin/python", '#!/bin/sh\nexec python3 -B "$@"\n');
  picture(30);
  ffmpeg("-f", "lavfi", "-i", "sine=f=300:d=1", "build/master.wav");
  for (const shape of ["9x16", "1x1"]) write(`Reel - ${shape}.mp4`, "approved");
  const scripts = join(folder, "cutalike/scripts");
  const call = (command: string, ...args: string[]) => {
    const made = spawnSync(command, args, { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONPATH: join(root, "modules"), REEL_TOOLS: join(root, "tools"), HF_BIN: join(root, "hyperframes"), HYPERFRAMES_BROWSER_PATH: "/bin/true" } });
    return { status: made.status, said: made.stdout + made.stderr };
  };
  return {
    root, write, setSpec, ffmpeg, picture, hf,
    python: (script: string, ...args: string[]) => call("python3", "-B", join(scripts, script), ...args),
    render: (...args: string[]) => call("bash", join(scripts, "render.sh"), ...args),
    approved: () => ["9x16", "1x1"].every((shape) => readFileSync(join(root, `Reel - ${shape}.mp4`), "utf8") === "approved"),
    frames: (file: string) => Number(spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file], { cwd: root, encoding: "utf8" }).stdout.replace(/\D/g, "")),
  };
}

test("Cutalike replaces an approved reel only with one that was checked", { skip: skipFfmpeg }, (t) => {
  const { root, write, python, picture, approved, frames } = reel(t);
  const checked = (problems: string[]) => {
    const files = readdirSync(join(root, "build/new")).filter((name) => name.endsWith(".mp4")).map((name) => {
      const { size, mtimeNs } = statSync(join(root, "build/new", name), { bigint: true });
      return `"${name}":[${size},${mtimeNs}]`;
    });
    write("build/new/checked.json", `{"files":{${files.join()}},"problems":${JSON.stringify(problems)}}`);
  };
  assert.match(python("export.py", "deliver").said, /Nothing new to deliver/);
  assert.equal(python("export.py").status, 0);
  assert.deepEqual(readdirSync(join(root, "build/new")).sort(), ["Reel - 1x1.mp4", "Reel - 9x16.mp4"]);
  assert.match(python("export.py", "deliver").said, /check\.py hasn't checked these files/);
  checked(["peaks too hot"]);
  assert.match(python("export.py", "deliver").said, /Not delivered[\s\S]*peaks too hot/);
  assert.ok(approved());

  // Made again after the check, or only partly rendered: neither gets past.
  checked([]);
  assert.equal(python("export.py").status, 0);
  assert.equal(python("export.py", "deliver").status, 1);
  picture(12);
  assert.match(python("export.py").said, /RENDER FAILED: build\/picture\.mp4 has 12 frames and the edit has 30/);
  assert.ok(approved());

  checked([]);
  assert.equal(python("export.py", "deliver").status, 0);
  assert.deepEqual([frames("Reel - 9x16.mp4"), frames("Reel - 1x1.mp4"), existsSync(join(root, "build/new"))], [30, 30, false]);
});

test("Cutalike's check looks at and listens to the files it approves, not a draft made since", { skip: skipPackages }, (t) => {
  const { root, write, ffmpeg, python, frames } = reel(t);
  // A stand-in for the speech model, which "hears" the pitch of a sound as its one word.
  mkdirSync(join(root, "modules"));
  write("modules/faster_whisper.py", `import numpy as np
from types import SimpleNamespace as S
class WhisperModel:
    def __init__(self, *a, **k): pass
    def transcribe(self, y, **k): return [S(words=[S(word=f"{np.argmax(np.abs(np.fft.rfft(y))) * 16000 / len(y):.0f}Hz", start=0)])], None
`);
  const check = () => {
    const { status, said } = python("check.py", "en");
    assert.equal(status, 0, said);
    return { heard: said.match(/\d+Hz/)?.[0], stills: ["opening", "shots1"].map((name) => readFileSync(join(root, `qa/${name}.jpg`)).toString("base64")) };
  };
  assert.equal(python("export.py").status, 0);
  const final = check();
  assert.ok(Math.abs(parseInt(final.heard!) - 300) < 5, final.heard);

  // A draft of the same length replaces the picture and the sound, and leaves the waiting final alone.
  ffmpeg("-f", "lavfi", "-i", "color=red:s=320x568:r=30", "-frames:v", "30", "-pix_fmt", "yuv420p", "build/picture.mp4");
  ffmpeg("-f", "lavfi", "-i", "sine=f=1200:d=1", "build/master.wav");
  assert.equal(python("export.py", "draft").status, 0);
  assert.deepEqual(check(), final);
  assert.equal(python("export.py", "deliver").status, 0);

  // With nothing new, it's the delivered files that are checked.
  assert.deepEqual(check(), final);
  assert.equal(frames("Reel - 9x16.mp4"), 30);
});

test("Cutalike stops when a check or a render fails", { skip: skipFfmpeg }, (t) => {
  const { root, hf, render, picture, approved } = reel(t);
  const made = (file: string) => existsSync(join(root, file));
  picture(30, "whole.mp4");
  picture(12, "part.mp4");
  const error = (code: string) => ({ findings: [{ severity: "error", code, message: "why" }] });

  hf({ ok: false, runtime: error("page_error") }, "cp ../whole.mp4 ../build/picture.mp4");
  for (const how of [[], ["draft"], ["anyway"]]) {
    const { status, said } = render(...how);
    assert.equal(status, 1);
    assert.match(said, /page_error: why[\s\S]*CHECK FAILED/);
  }
  hf({ ok: false, layout: error("text_occluded") }, "cp ../whole.mp4 ../build/picture.mp4");
  assert.match(render().said, /text_occluded: why[\s\S]*render\.sh anyway/);
  assert.ok(!made("build/renders") && !made("build/picture.mp4"));
  // An error in the design can be looked at in a draft.
  render("draft");
  assert.ok(made("build/renders"));

  hf({ ok: true }, "cp ../part.mp4 ../build/picture.mp4; echo out of memory; exit 3");
  const failed = render();
  assert.equal(failed.status, 1);
  assert.match(failed.said, /out of memory[\s\S]*RENDER FAILED/);
  assert.ok(approved() && !made("build/new"));
});

test("Cutalike plays a clip for as long as asked, and uses the recording it's given", { skip: skipPackages }, (t) => {
  const { root, setSpec, ffmpeg, frames, python } = reel(t);
  // Every frame of this clip is lighter than the last, so the first one that repeats is where it stopped.
  ffmpeg("-f", "lavfi", "-i", "color=black:s=320x320:r=30:d=3,geq=lum='16+N*2':cb=128:cr=128", "-pix_fmt", "yuv420p", "-crf", "5", "demo.mp4");
  setSpec({ segments: [[0, 150]], shots: [{ id: "a", type: "screen", at: [0, 150], src: "demo.mp4", from: 0, play: 20, vf: "scale=320:320" }] });
  assert.equal(python("media.py").status, 0);
  assert.equal(frames("hf/assets/a.mp4"), 150);
  const light = [...spawnSync("ffmpeg", ["-v", "error", "-i", "hf/assets/a.mp4", "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { cwd: root }).stdout];
  assert.ok(light[19]! - light[0]! >= 30 && light.slice(20).every((value) => Math.abs(value - light[19]!) <= 1), light.join());

  setSpec({});
  ffmpeg("-f", "lavfi", "-i", "sine=f=300:d=2", "one.wav");
  ffmpeg("-f", "lavfi", "-i", "sine=f=1200:d=2", "two.wav");
  // The second recording is older than what was decoded from the first.
  utimesSync(join(root, "two.wav"), 1e9, 1e9);
  const decoded = (source: string) => {
    setSpec({ source });
    const mixed = python("mix.py");
    assert.equal(mixed.status, 0, mixed.said);
    return readFileSync(join(root, "build/mic.wav"));
  };
  const first = decoded("one.wav");
  assert.ok(!decoded("two.wav").equals(first));
  assert.ok(decoded("one.wav").equals(first));
});
