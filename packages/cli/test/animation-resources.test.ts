import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { ANIMATION_RESOURCES, findBlender, readGuide } from "@rendr/core";
import { audioRates } from "@rendr/core/account";

const skill = join(import.meta.dirname, "../skills/rendr-animation");
const python = (args: string[]) => spawnSync("python3", ["-B", ...args], { encoding: "utf8" });
const skip = python(["--version"]).status !== 0 ? "Python 3 unavailable" : false;

test("every animation reference and script is discoverable from the director and readable through the guide", () => {
  const resources = ["references", "scripts"].flatMap((folder) =>
    readdirSync(join(skill, folder)).filter((name) => /\.(md|py)$/.test(name)).map((name) => folder + "/" + name));
  assert.deepEqual(resources.sort(), [...ANIMATION_RESOURCES].sort());
  const director = readGuide("animation");
  for (const name of ANIMATION_RESOURCES) {
    assert.ok(director.includes(`(${name})`), name);
    assert.equal(readGuide("animation", undefined, name), readFileSync(join(skill, name), "utf8"));
  }
});

test("every skill quotes audio at the prices the server charges, in credits on a plan and dollars without one", () => {
  const credits = audioRates({ subscription: { plan: "creator", status: "active", credits: 400, until: 0, cancelling: false, subscriptionId: "sub", customerId: "cus" } });
  const dollars = audioRates({});
  const usd = (amount: number) => `$${amount.toFixed(2)}`;
  for (const file of ["../skill/SKILL.md", "../skills/rendr-gpu/SKILL.md", "../skills/rendr-animation/SKILL.md"]) {
    const text = readFileSync(join(import.meta.dirname, file), "utf8");
    assert.ok(text.includes(`narration at ${credits.narrationPer600Characters} credits per 600 characters, music at ${credits.musicPer30Seconds} per 30 seconds and effects at ${credits.effectPer5Seconds} per 5 seconds`), file);
    assert.ok(text.includes(`narration at ${usd(dollars.narrationPer600Characters)} per 600 characters, music at ${usd(dollars.musicPer30Seconds)} per 30 seconds and effects at ${usd(dollars.effectPer5Seconds)} per 5 seconds`), file);
  }
});

test("MakeHuman staging reuses a system pack, follows shared materials and rejects incomplete actors", { skip }, () => {
  const result = python(["-c", String.raw`
import json, pathlib, runpy, sys, tempfile, zipfile
prepare = runpy.run_path(sys.argv[1])
compile(pathlib.Path(sys.argv[2]).read_text(), sys.argv[2], 'exec')
with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    pack = root / prepare['PACK'].split('/')[-1]
    with zipfile.ZipFile(pack, 'w') as z:
        z.writestr('data/packs/makehuman_system_assets.json', json.dumps({
            'eyes01': {'license': 'CC0'}, 'skin01': {'license': 'CC0'}, 'other': {'license': 'unknown'}}))
        z.writestr('data/eyes/eyes01/eyes01.mhclo', 'uuid 04a0718e-aaa4-4480-a013-ad51703bef6b\nmaterial ../materials/brown.mhmat')
        z.writestr('data/eyes/materials/brown.mhmat', 'diffuseTexture brown.png')
        z.writestr('data/eyes/materials/brown.png', b'eye')
        z.writestr('data/skins/skin01/skin01.mhmat', '')
        z.writestr('data/unrelated.py', '')
    with zipfile.ZipFile(prepare['download'](root)) as z:
        data = prepare['pack_root'](z)
        dest = root / 'actor'
        prepare['stage'](data, dest, 'Rowan', [('eyes', 'eyes01')], 'skin01')
        assert (dest / 'data/eyes/materials/brown.png').read_bytes() == b'eye'
        assert 'eyes eyes01 04a0718e-aaa4-4480-a013-ad51703bef6b' in (dest / 'actor.mhm').read_text()
        assert not (dest / 'data/unrelated.py').exists()
        for name in ('other', 'missing', '../escape'):
            try:
                prepare['stage'](data, root / 'invalid', 'Rowan', [('eyes', name)], 'skin01')
            except ValueError:
                continue
            raise AssertionError(name)
`, join(skill, "scripts/prepare-human.py"), join(skill, "scripts/build-human.py")]);
  assert.equal(result.status, 0, result.stderr);
});

test("speech alignment and effect peaks share the final picture clock", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-cues-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const wordFile = join(root, "words.json");
  const events = join(root, "events.json");
  const script = join(skill, "scripts/cue-sheet.py");
  writeFileSync(events, JSON.stringify([{ name: "click", frame: 13, peak_seconds: 0.04 }]));
  const args = [script, "--fps", "24", "--frames", "24", "--words", wordFile, "--events", events];
  const words = [{ w: "turn", start: 0, end: 0.5 }];
  for (const data of [words, { words }, [["turn", 0, 0.5]]]) {
    writeFileSync(wordFile, JSON.stringify(data));
    const result = python(args);
    assert.equal(result.status, 0, result.stderr);
    const cues = JSON.parse(result.stdout);
    assert.deepEqual([cues.words[0].first, cues.words[0].last], [1, 12]);
    assert.equal(cues.events[0].clip_start_seconds, 0.46);
  }
  writeFileSync(wordFile, JSON.stringify([["first", 0, 0.5], ["second", 0.4, 0.6]]));
  assert.match(python(args).stderr, /overlapping/);
});

test("spoken script lines expose measured gaps, preserving paragraph breaks and split words", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-lines-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const words = join(root, "words.json");
  const script = join(root, "spoken.txt");
  writeFileSync(words, JSON.stringify([["It", 0.1, 0.2], ["'s", 0.2, 0.3], ["quiet.", 0.4, 0.8], ["Click!", 1.5, 1.8]]));
  const args = [join(skill, "scripts/cue-sheet.py"), "--fps", "24", "--frames", "48", "--words", words, "--transcript", script];
  writeFileSync(script, "It’s quiet.\n\nClick!");
  const result = python(args);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).lines, [
    { line: 1, text: "It’s quiet.", start: 0.1, end: 0.8, duration_seconds: 0.7, gap_before_seconds: 0.1 },
    { line: 3, text: "Click!", start: 1.5, end: 1.8, duration_seconds: 0.3, gap_before_seconds: 0.7 },
  ]);
  writeFileSync(script, "It’s quiet.\nBang!");
  assert.match(python(args).stderr, /differs/);
});

test("zero- and one-based cut lists allow reversed sources but reject output gaps", {
  skip: skip || (python(["-c", "import PIL"]).status !== 0 && "Pillow unavailable"),
}, () => {
  const result = python(["-c", `
import runpy, sys
sections = runpy.run_path(sys.argv[1])['sections']
for base in (0, 1):
    rows = [{"start_frame": base, "end_exclusive": base + 2, "source_first": 7, "source_last": 6},
            {"start_frame": base + 2, "end_exclusive": base + 4}]
    edit = {"frames": 4, "timeline": rows}
    assert sections(edit)[0] == base
    for change in (-1, 1):
        rows[1]["start_frame"] = base + 2 + change
        try:
            sections(edit)
        except ValueError:
            continue
        raise AssertionError("accepted an overlap or gap")
`, join(skill, "scripts/review-edit.py")]);
  assert.equal(result.status, 0, result.stderr);
});

test("the documented Blender camera take bakes motion, aim, lens and roll on the shot clock", (t) => {
  const blender = findBlender();
  if (spawnSync(blender, ["--version"]).status !== 0) return t.skip("Blender unavailable");
  const guide = readFileSync(join(skill, "references/cinematography.md"), "utf8");
  const take = guide.match(/bake_take\("Key reveal v1",[\s\S]*?aperture=5\.6\)/)?.[0];
  assert.ok(take);
  const script = readFileSync(join(skill, "scripts/camera-take.py"), "utf8");
  const result = spawnSync(blender, ["-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python-expr", `
${script}
scene = bpy.context.scene
scene.frame_set(7)
camera = ${take}
assert scene.frame_current == 7 and scene.camera == camera
assert scene.timeline_markers["Key reveal v1"].camera == camera
scene.frame_set(18)
assert (camera.location - Vector((0.18, -1.35, 1.10))).length < 1e-5
aim = Vector((0, 0, 1)) - camera.location
rotation = aim.to_track_quat("-Z", "Y") @ Quaternion((0, 0, 1), radians(2))
assert abs(abs(camera.rotation_quaternion.dot(rotation)) - 1) < 1e-5
assert abs(camera.data.dof.focus_distance - aim.length) < 1e-5
assert abs(camera.data.lens - 46) < 1e-5
scene.frame_set(26)
assert 46 < camera.data.lens < 48
scene.frame_set(36)
assert abs(camera.data.lens - 48) < 1e-5
`], { encoding: "utf8", timeout: 30000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("a user's own recording is timed with the script's words, which cue-sheet.py accepts", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-voice-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const spoken = join(root, "spoken.txt");
  const heard = join(root, "heard.json");
  const words = join(root, "words.json");
  writeFileSync(spoken, "It’s quiet.\nOne more turn — still nothing.\n\nThen the stage spins!\n");
  // "more" wasn't heard, "turn" was heard as "tern", and the user added "um".
  writeFileSync(heard, JSON.stringify({ segments: [{ words: [
    { word: " It's", start: 0.1, end: 0.3 }, { word: " quiet.", start: 0.32, end: 0.8 }, { word: " One", start: 1.1, end: 1.3 },
    { word: " tern.", start: 1.6, end: 1.9 }, { word: " um", start: 2, end: 2.1 }, { word: " Still", start: 2.2, end: 2.5 },
    { word: " nothing.", start: 2.52, end: 3 }, { word: " Then", start: 3.6, end: 3.8 }, { word: " the", start: 3.8, end: 3.9 },
    { word: " stage", start: 3.9, end: 4.3 }, { word: " spins!", start: 4.3, end: 4.9 },
  ] }] }));
  const aligned = python([join(skill, "scripts/align-voice.py"), "--recognized", heard, "--transcript", spoken, "--out", words]);
  assert.equal(aligned.status, 0, aligned.stderr);
  assert.match(aligned.stderr, /9 heard as written\. 2 weren't.*: more turn\./);
  assert.match(aligned.stderr, /words the script doesn't: um\./);
  const timed = JSON.parse(readFileSync(words, "utf8")) as { w: string; start: number; end: number }[];
  assert.deepEqual(timed.map((word) => word.w), ["It’s", "quiet.", "One", "more", "turn", "still", "nothing.", "Then", "the", "stage", "spins!"]);
  assert.deepEqual(timed.slice(2, 5).map((word) => [word.start, word.end]), [[1.1, 1.3], [1.3, 1.6], [1.6, 1.9]]);
  const cues = python([join(skill, "scripts/cue-sheet.py"), "--fps", "24", "--frames", "120", "--words", words, "--transcript", spoken]);
  assert.equal(cues.status, 0, cues.stderr);
  assert.deepEqual(JSON.parse(cues.stdout).lines.map((line: { start: number; end: number }) => [line.start, line.end]),
    [[0.1, 0.8], [1.1, 3], [3.6, 4.9]]);

  // A word missing at the end shares its neighbour's time rather than running past the recording.
  writeFileSync(spoken, "So twenty keys turned, finally.");
  writeFileSync(heard, JSON.stringify([["20", 0.5, 0.9], ["keys", 0.9, 1.2], ["turned", 1.2, 1.6]]));
  assert.equal(python([join(skill, "scripts/align-voice.py"), "--recognized", heard, "--transcript", spoken, "--out", words]).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(words, "utf8")).map((word: { start: number; end: number }) => [word.start, word.end]),
    [[0.5, 0.6], [0.6, 0.9], [0.9, 1.2], [1.2, 1.385], [1.385, 1.6]]);
  assert.equal(python([join(skill, "scripts/cue-sheet.py"), "--fps", "24", "--frames", "48", "--words", words, "--transcript", spoken]).status, 0);

  // Words split differently keep the whole time they were spoken: "It's" heard as two, "every one" heard as one.
  writeFileSync(spoken, "It's quiet, and every one left.");
  writeFileSync(heard, JSON.stringify([["It", 0.1, 0.2], ["'s", 0.2, 0.3], ["quiet,", 0.4, 0.8], ["and", 0.9, 1],
    ["everyone", 1, 1.6], ["left.", 1.6, 2]]));
  const split = python([join(skill, "scripts/align-voice.py"), "--recognized", heard, "--transcript", spoken, "--out", words]);
  assert.equal(split.status, 0, split.stderr);
  assert.match(split.stderr, /6 heard as written\.$/m, "nothing reported as missing or extra");
  assert.deepEqual(JSON.parse(readFileSync(words, "utf8")).map((word: { start: number; end: number }) => [word.start, word.end]),
    [[0.1, 0.3], [0.4, 0.8], [0.9, 1], [1, 1.375], [1.375, 1.6], [1.6, 2]]);
});

test("local Blender says what to do when this computer has none", { skip }, () => {
  const result = spawnSync("python3", ["-B", join(skill, "scripts/local-blender.py"), "check"],
    { encoding: "utf8", env: { ...process.env, RENDR_BLENDER: "/nonexistent/blender" } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /RENDR_BLENDER is \/nonexistent\/blender, which isn't there/);
});

test("local Blender builds, previews and renders a scene as a project machine would, carrying on a stopped render", { skip }, (t) => {
  const blender = findBlender();
  if (spawnSync(blender, ["--version"]).status !== 0) return t.skip("Blender unavailable");
  const root = mkdtempSync(join(tmpdir(), "rendr-local-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const local = (...args: string[]) => spawnSync("python3", ["-B", join(skill, "scripts/local-blender.py"), ...args],
    { encoding: "utf8", timeout: 120000, env: { ...process.env, RENDR_BLENDER: blender } });
  const scene = join(root, "film", "scene.blend");
  const next = join(root, "film", "scene-v2.blend");
  const shot = join(root, "shot.py");
  writeFileSync(shot, `import bpy
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 2
scene.render.resolution_x, scene.render.resolution_y = 32, 24
scene.frame_start, scene.frame_end = 1, 4
cube = bpy.data.objects["Cube"]
cube.keyframe_insert("location", frame=1)
cube.location.x = 2
cube.keyframe_insert("location", frame=4)
print("built the shot")
`);
  const broken = join(root, "broken.py");
  writeFileSync(broken, "import bpy\nbpy.context.scene.frame_end = 99\nraise RuntimeError('broken on purpose')\n");

  // The factory scene uses Eevee: the check asks Cycles all the same.
  const checked = local("check");
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  assert.match(checked.stdout, /Cycles renders on: (OPTIX|CUDA|METAL|HIP|ONEAPI)|Cycles found no GPU/);
  assert.equal(local("init", scene).status, 0);
  assert.equal(local("init", scene).status, 1, "init never overwrites a scene");
  const built = local("exec", scene, "--script", shot, "--out", next);
  assert.equal(built.status, 0, built.stdout + built.stderr);
  assert.match(built.stdout, /built the shot/);
  assert.equal(local("exec", next, "--script", shot, "--out", scene).status, 1, "--out never overwrites a version");
  const failed = local("exec", next, "--script", broken);
  assert.equal(failed.status, 1);
  assert.match(failed.stdout + failed.stderr, /broken on purpose[\s\S]*wasn't saved/);
  const check = local("exec", next, "--script", join(skill, "scripts/validate-scene.py"), "--no-save");
  assert.equal(check.status, 0, check.stdout + check.stderr);
  const report = JSON.parse(check.stdout.match(/^RENDR_SCENE_CHECK (.*)$/m)![1]!);
  assert.deepEqual([report.ok, report.range], [true, [1, 4, 1]], "the failed script saved nothing");

  const png = join(root, "qa", "f2.png");
  const still = local("still", next, "--frame", "2", "--out", png);
  assert.equal(still.status, 0, still.stdout + still.stderr);
  assert.deepEqual([...readFileSync(png).subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const frames = join(root, "frames");
  const log = join(root, "render.log");
  const rendered = local("render", next, "--frames", "1-4", "--out", frames, "--log", log);
  assert.equal(rendered.status, 0, rendered.stdout + rendered.stderr);
  assert.match(rendered.stdout, /Rendered 4 of 4 frames in .*\. The 4 frames rendered now took [\d.]+ s each on average/);
  // An agent watching a render in the background reads the log: its last line is the summary.
  assert.match(readFileSync(log, "utf8"), /\nRendered 4 of 4 frames in [^\n]*\n$/);
  assert.deepEqual(readdirSync(frames).sort(), ["0001.png", "0002.png", "0003.png", "0004.png"]);
  // A stopped render leaves a missing frame and an empty placeholder; the same command renders just those.
  rmSync(join(frames, "0004.png"));
  writeFileSync(join(frames, "0003.png"), "");
  const kept = readFileSync(join(frames, "0001.png"));
  const resumed = local("render", next, "--frames", "1-4", "--out", frames);
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.ok(readFileSync(join(frames, "0003.png")).length > 0 && readFileSync(join(frames, "0004.png")).length > 0);
  assert.deepEqual(readFileSync(join(frames, "0001.png")), kept);
});

test("stopping the local Blender helper stops its Blender, and the log says so", {
  skip: skip || (process.platform === "win32" ? "No SIGTERM on Windows" : false),
}, async (t) => {
  const blender = findBlender();
  if (spawnSync(blender, ["--version"]).status !== 0) return t.skip("Blender unavailable");
  const root = mkdtempSync(join(tmpdir(), "rendr-local-stop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, RENDR_BLENDER: blender };
  const helper = join(skill, "scripts/local-blender.py");
  const scene = join(root, "slow.blend");
  const slow = join(root, "slow.py");
  writeFileSync(slow, `import bpy
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 4096
scene.cycles.use_adaptive_sampling = False
scene.render.resolution_x, scene.render.resolution_y = 320, 240
scene.frame_start, scene.frame_end = 1, 50
`);
  assert.equal(spawnSync("python3", ["-B", helper, "init", scene], { env }).status, 0);
  assert.equal(spawnSync("python3", ["-B", helper, "exec", scene, "--script", slow], { env }).status, 0);
  const log = join(root, "render.log");
  const render = spawn("python3", ["-B", helper, "render", scene, "--out", join(root, "frames"), "--log", log],
    { env, stdio: "ignore" });
  const exited = new Promise<number | null>((resolve) => render.on("exit", resolve));
  for (let wait = 0; wait < 240 && !(existsSync(log) && /^Fra:/m.test(readFileSync(log, "utf8"))); wait++) await delay(250);
  // As a shell tool's timeout or an agent's kill does: SIGTERM to the helper alone, not to Blender.
  render.kill("SIGTERM");
  assert.equal(await exited, 1);
  assert.match(readFileSync(log, "utf8"), /\nStopped\. Run the same command again to carry on\.\n$/);
  assert.equal(spawnSync("pgrep", ["-f", scene]).status, 1, "no Blender is left rendering the scene");
});
