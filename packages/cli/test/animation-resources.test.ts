import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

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
