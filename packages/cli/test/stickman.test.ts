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

/** A stand-in rendr with one project, kept in state.json: runs end as `plan` says, and frames appear when status asks. */
const FAKE = String.raw`#!/usr/bin/env python3
import json, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); path = os.path.join(root, 'state.json')
S = json.load(open(path)); q = [x for x in sys.argv[1:] if x != '--json']; S['calls'].append(q)
opt = lambda k: q[q.index(k) + 1] if k in q else None
def end(v, code=0):
    json.dump(S, open(path, 'w'))
    if v is not None: print(json.dumps(v))
    sys.exit(code)
def run(action, **more):
    r = dict(runId='r%d' % len(S['runs']), projectId='p-20261225-000000-abcd', action=action, done=True, ok=True, **more); S['runs'].append(r); return r
if q[0] == 'whoami': end(S['me'])
if q[1] == 'init': end(run('init'))
if q[1] == 'upload':
    S['uploads'] += 1; end(dict(pending=['a.py'] if S['uploads'] < 3 else []))
if q[1] == 'exec':
    r = run('exec'); s = os.path.basename(opt('--script'))[:-3]; r.update(stdout='BUILT ' + s, done=False); S['runs'][-1] = dict(r, done=True); end(r)
if q[1] == 'render':
    a, b = map(int, opt('--frames').split('-')); stopped = S['stop_renders'] > 0; S['stop_renders'] -= 1
    r = run('render', frames=[a, (a + b) // 2 if stopped else b])
    if stopped: r.update(ok=False, failure='cancelled')
    end(r)
if q[1] == 'status':
    r = next(x for x in S['runs'] if x['runId'] == opt('--run')) if opt('--run') else S['runs'][-1]
    if opt('--out') and r.get('frames'):
        os.makedirs(opt('--out'), exist_ok=True)
        here = lambda f: os.path.join(opt('--out'), '%04d.jpg' % f)
        left = [f for f in range(r['frames'][0], r['frames'][1] + 1) if not os.path.exists(here(f))]
        for f in left[:10]: open(here(f), 'w').close()
        # As rendr: a finished render isn't done until its frames are here, but a stopped one is.
        r = dict(r, done=not r['ok'] or len(left) <= 10, render=dict(downloadsPending=len(left) > 10))
    end(r, 0 if r['ok'] else 1)
if q[1] == 'stop': end(dict(machines=['i-1']))
end(None, 1)
`;

test("a cloud render finishes its upload, replaces a stopped run, keeps to its machine and always switches it off", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  const state = join(root, "state.json"), out = join(root, "out");
  writeFileSync(join(root, "bin", "rendr"), FAKE, { mode: 0o755 });
  writeFileSync(join(root, "packages", "cv2.py"), "class _I:\n    shape = (1920, 1080, 3)\n    def mean(self): return 90\ndef imread(p): return _I()\n");
  writeFileSync(state, JSON.stringify({ me: PLAN, calls: [], runs: [], uploads: 0, stop_renders: 1 }));
  const calls = (name: string) => (JSON.parse(readFileSync(state, "utf8")).calls as string[][]).filter((call) => call[1] === name);
  const render = (...more: string[]) => python([join(scripts, "cloud_render.py"), join(scripts, "example_scene.py"), join(scripts, "example_data", "scenes.json"), out, "--only", "laugh", ...more], env);

  const first = render("--pay");
  assert.equal(first.status, 1, first.stdout + first.stderr);
  assert.match(first.stdout, /FAILED: cancelled[\s\S]*machine off[\s\S]*MISSING/);
  assert.equal(calls("upload").length, 3, "the upload goes on until nothing is pending");
  assert.equal(calls("exec").length, 1, "a slow build is waited for, not paid for again");

  assert.equal(readdirSync(join(out, "raw", "laugh")).length, 28, "every frame it rendered is downloaded, a few a call");
  for (const frame of ["0110", "0127"]) rmSync(join(out, "raw", "laugh", `${frame}.jpg`));

  // A crash can leave the machine on: past the cap it goes off before anything else, downloads included.
  const before = JSON.parse(readFileSync(state, "utf8")).calls.length;
  assert.match(render("--pay", "--cap", "0").stdout, /CAP of 0 credits reached[\s\S]*machine off/);
  const since = (JSON.parse(readFileSync(state, "utf8")).calls as string[][]).slice(before).map((call) => call[1] ?? call[0]);
  assert.deepEqual(since.slice(0, 3), ["whoami", "stop", "status"]);

  const second = render("--pay");
  assert.equal(second.status, 0, second.stdout + second.stderr);
  assert.deepEqual(calls("render").map((call) => call[call.indexOf("--frames") + 1]), ["100-154", "128-154"]);
  for (const call of [...calls("init"), ...calls("exec"), ...calls("render")]) assert.equal(call[call.indexOf("--machine") + 1], "g6.xlarge");
  assert.equal(calls("init").length, 1);
  assert.equal(calls("stop").length, 3);

  // Asking what a redo costs leaves the finished frames where assemble.py finds them.
  const quote = render("--again");
  assert.match(quote.stdout, /1 scenes, 55 frames/);
  assert.equal(readdirSync(join(out, "film", "laugh")).length, 55);
  assert.equal(readFileSync(join(out, "film", "laugh", "00154.png"), "utf8"), "");

  // Nothing paid starts once the cap is reached, and the machine still goes off.
  const capped = render("--again", "--pay", "--cap", "0");
  assert.match(capped.stdout, /CAP of 0 credits reached[\s\S]*machine off/);
  assert.equal(calls("render").length, 2);
});

test("music that couldn't be made or fitted is refused before anything is paid", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  const example = join(scripts, "example_data"), out = join(root, "out");
  writeFileSync(join(root, "score.txt"), "Playful celesta.");
  const music = (...more: string[]) => python([join(scripts, "rendr_audio.py"), "music", join(root, "score.txt"), out, "--scenes", join(example, "scenes.json"), "--words", join(example, "words.fixed.json"), ...more], env);
  writeFileSync(join(root, "packages", "numpy.py"), "from math import ceil\n");
  assert.match(music("--stop", "laughing", "--pay").stderr, /last scene/);
  assert.match(music("--stop", "island").stderr, /6 credits\. Nothing sent/);

  // A new film is at its first step, whose claim is kept so it can be handed in.
  writeFileSync(join(root, "bin", "rendr"), `#!/bin/sh
case "$2" in
  start|status) echo '{"productionId":"prod-1","revision":0,"phase":"ready","next":{"stage":"script","checkpoints":[{"stage":"script"},{"stage":"narration"}]}}' ;;
  claim) echo '{"productionId":"prod-1","revision":1,"claim":"token-1"}' ;;
  *) echo "sent $*" >&2; exit 1 ;;
esac
`, { mode: 0o755 });
  assert.match(music("--pay").stderr, /Nothing sent\. Rendr makes music at the sound step; this film is at script/);
  writeFileSync(join(root, "spoken.txt"), "He ran.");
  assert.match(python([join(scripts, "rendr_audio.py"), "voice", join(root, "spoken.txt"), out, "--pay"], env).stderr, /sent audio narration prod-1/);
  assert.equal(JSON.parse(readFileSync(join(out, "claim.json"), "utf8")).claim, "token-1");
});
