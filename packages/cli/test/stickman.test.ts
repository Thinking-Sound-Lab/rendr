import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";

const skill = join(import.meta.dirname, "../skills/stickman");
const scripts = join(skill, "scripts");
const example = join(skill, "example");
const python = (args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync("python3", ["-B", ...args], { encoding: "utf8", env: { ...process.env, ...env } });
const skip = python(["--version"]).status !== 0 ? "Python 3 unavailable" : false;
const skipSound = python(["-c", "import numpy"]).status !== 0 ? "numpy unavailable" : false;

const PLAN = {
  balanceMicros: 0, subscription: { credits: 400 },
  audioRates: { unit: "credits", narrationPer600Characters: 5, effectPer5Seconds: 1, musicPer30Seconds: 6 },
};
const PREPAID = {
  balanceMicros: 25_000_000,
  audioRates: { unit: "USD", narrationPer600Characters: 0.1, effectPer5Seconds: 0.02, musicPer30Seconds: 0.12 },
};

/** A folder with a stand-in `rendr` that answers only `whoami --json`, and empty stand-ins for the sound packages. */
function computer(t: TestContext, me: unknown): { root: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(join(tmpdir(), "rendr-stickman-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin"), packages = join(root, "packages");
  for (const folder of [bin, packages]) mkdirSync(folder);
  writeFileSync(join(root, "me.json"), JSON.stringify(me));
  writeFileSync(join(bin, "rendr"), `#!/bin/sh\n[ "$*" = "whoami --json" ] && exec cat '${join(root, "me.json")}'\necho "unexpected: $*" >&2\nexit 1\n`, { mode: 0o755 });
  for (const name of ["numpy", "soundfile", "librosa"]) writeFileSync(join(packages, `${name}.py`), "");
  return { root, env: { PATH: `${bin}${delimiter}${process.env.PATH}`, PYTHONPATH: packages } };
}

test("the skill names every script and guide it has, and keeps nobody's own folders in them", () => {
  const guide = readFileSync(join(skill, "SKILL.md"), "utf8");
  for (const folder of ["scripts", "references"]) {
    for (const file of readdirSync(join(skill, folder)).filter((name) => /\.(py|md)$/.test(name))) {
      assert.ok(guide.includes(`${folder}/${file}`), file);
      const text = readFileSync(join(skill, folder, file), "utf8");
      assert.ok(!text.includes(homedir()), file);
      // One way to find FFmpeg, so that a computer that can draw a film can also check it.
      assert.equal(text.includes("which('ffmpeg')"), file === "film.py", file);
    }
  }
});

test("scenes are timed on the narration's words, in the script's spelling", { skip }, (t) => {
  const root = mkdtempSync(join(tmpdir(), "rendr-stickman-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(example, "words.json"), join(root, "words.json"));
  const timed = python([join(scripts, "scenes.py"), join(root, "words.json"), join(example, "plan.txt"), "--script", join(example, "script.txt"), "--out", join(root, "scenes.json")]);
  assert.equal(timed.status, 0, timed.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "scenes.json"), "utf8")), JSON.parse(readFileSync(join(example, "scenes.json"), "utf8")));
  const checked = python([join(scripts, "check_script.py"), join(example, "script.txt"), "--lines"]);
  assert.equal(checked.status, 0, checked.stderr);
});

test("the voice is priced in what the account pays in, and nothing is sent without --pay", { skip }, (t) => {
  for (const [me, price] of [[PLAN, /10 credits\. Nothing sent/], [PREPAID, /\$0\.20\. Nothing sent/]] as const) {
    const { root, env } = computer(t, me);
    writeFileSync(join(root, "spoken.txt"), "He ran. ".repeat(100));
    assert.match(python([join(scripts, "rendr_audio.py"), "voice", join(root, "spoken.txt"), join(root, "out")], env).stderr, price);
  }
});

test("music that couldn't be made or fitted is refused before anything is paid", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  const out = join(root, "out");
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

const load = (file: string): Promise<Record<string, any>> => import(pathToFileURL(join(skill, "kit", file)).href);
const guide = () => readFileSync(join(skill, "references", "kit.md"), "utf8");
const names = (text: string, name: string) => new RegExp(`(?<![A-Za-z])${name}(?![A-Za-z])`).test(text);

test("a camera key with `cut` begins a new shot, seen together with the old one for a few frames", async () => {
  const { shots } = await load("world/shots.js");
  const flown: any[] = [];
  const fly = (keys: any[], options: any) => { flown.push([keys.length, options.on]); return (t: number) => `${keys[0].name}@${t}`; };
  const keys = [{ t: 0, name: "a" }, { t: 5, name: "a2" }, { t: 5, name: "b", cut: 5, mood: "gold" }, { t: 8 }, { t: 8, name: "c", cut: 0 }, { t: 9 }];
  const film = shots(keys, fly);
  assert.deepEqual(flown, [[2, 0.3], [2, 0.3], [2, 0.3]]);
  assert.deepEqual(film.cuts, [{ t: 5, melt: 5 }, { t: 8, melt: 0 }]);
  const seen = Array.from({ length: 270 }, (_, i) => film.seen(i / 30));
  assert.deepEqual(seen.flatMap((s, i) => (s.length > 1 ? [i] : [])), [148, 149, 150, 151, 152]); // five frames round second 5, none at 8
  assert.deepEqual(seen[150], [0, 1, 0.5]);
  assert.deepEqual([seen[239], seen[240]], [[1], [2]]);
  assert.equal(film.at(5.02, 0), "a@5.02"); // the old shot flies on while it goes
  assert.deepEqual([film.mood(0), film.mood(1), film.mood(2)], [undefined, "gold", "gold"]);
  assert.throws(() => shots([{ t: 0 }, { t: 5 }, { t: 5, cut: 5 }], fly), /second one/);
  assert.throws(() => shots([{ t: 0 }, { t: 5 }, { t: 5, cut: 5 }, { t: 2 }], fly), /a camera key at 2 s comes after one at 5 s .* said twice/);
  shots([{ t: 0 }, { t: 5 }], fly);
  assert.deepEqual(flown.at(-1), [2, 0]); // a film without cuts flies as before
});

/** The page's import map, for Node: where the kit finds three.js. */
function withThree(t: TestContext) {
  const vendor = (file: string) => pathToFileURL(join(skill, "kit/vendor", file)).href;
  const hooks = registerHooks({ resolve: (name, context, next) => name === "three" ? next(vendor("three.module.js"), context) : name.startsWith("three/addons/") ? next(vendor(name.split("/").at(-1)!), context) : next(name, context) });
  t.after(() => hooks.deregister());
}

test("a scene that goes on in another one's flight keeps its own name, and one camera key is enough", async (t) => {
  withThree(t);
  const { film, view } = await load("stage.js");
  const timing = { fps: 30, scenes: [{ id: "hook", start: 0, end: 2 }, { id: "guards", start: 2, end: 5 }, { id: "end", start: 5, end: 7 }, { id: "later", start: 7, end: 8 }] };
  for (const more of [{}, { t: 5.5 }, { t: 5.5, cut: 5 }]) {
    const made = film({ timing, scenes: { hook: { camera: [view([0, 1, 0], 8, 0, 5), view([0, 1, 0], 6, 20, 5)] }, guards: "hook", end: { camera: { ...view([0, 1, 0], 8, 0, 5), ...more } } } });
    assert.deepEqual(made.scenes.map((s: any) => [s.id, s.start, s.end, s.on, s.missing]), [["hook", 0, 2, false, false], ["guards", 2, 5, true, false], ["end", 5, 7, false, false], ["later", 7, 8, false, true]]);
    assert.ok(made.speeds().every((v: number) => Number.isFinite(v)));
    assert.deepEqual(made.cuts, []);
  }
});

test("a film of shots takes what the user changed at the desk, and says what is wrong in it", async (t) => {
  withThree(t);
  const { MOTIONS, directed } = await load("direct.js");
  const { man } = await load("people.js");
  const key = (az: number, more = {}) => [[0, 1.6, 0], 8, az, 5, more];
  const film = (direction: unknown, more: any = {}, last: any = {}) => directed({
    end: 6, words: [], people: { hero: man(), boss: man() }, direction, set: () => [], ...more,
    shots: [
      { id: "one", at: 0, cam: [key(0)], cast: { him: { who: "hero", act: "stand", at: [0, 0], dir: 90 } } },
      { id: "two", at: 2, hard: true, cam: [key(0), key(90)], move: { wait: 1, motion: "out" }, cast: { him: { who: "hero", act: [[2, "walk"]], at: (s: number) => [s, 0], dir: 180 } } },
      { id: "three", at: 4, cam: [key(0), key(40)], ...last },
    ],
  });
  const plain = film(null), { list, along, pace, place, side, now } = plain.direct;
  assert.deepEqual(plain.scenes.map((s: any) => [s.id, s.start, s.end]), [["one", 0, 2], ["two", 2, 4], ["three", 4, 6]]);
  assert.deepEqual([plain.frames, plain.journey.trips.map((q: any) => q.melt)], [180, [0, 0.1]]);
  assert.ok(Object.values(plain.direct.flight(list[0])(1).p).every(Number.isFinite), "a shot with one camera key stands still");
  // The camera waits, goes off at once and comes softly to rest.
  assert.deepEqual([along(list[1], 2.9), along(list[1], 4)], [0, 1]);
  assert.ok(along(list[1], 3.5) > 0.75 && MOTIONS.in(0.5) < 0.25);
  // Which side of somebody is seen follows from where they face and where the camera is.
  assert.deepEqual([side(list[0], "him", 1).flip, side(list[1], "him", 2).back, side(list[1], "him", 4).back], [false, true, false]);

  assert.ok(["gold", "night"].every((mood) => plain.direct.lights.includes(mood)));
  assert.deepEqual(film(null, { moods: { dusk: {} } }).direct.lights.slice(0, 1), ["dusk"]);

  const changed = film({ comments: [], shots: {
    one: { cast: { him: { who: "boss", pos: [[0, 0, 0], [2, 0, 0]] } }, added: [{ key: "g0", who: "boss", act: "laugh", at: [1, 1] }] },
    two: { shift: -0.5, cut: "soft", move: { speed: 2 } }, three: { shift: -9 },
  } });
  assert.deepEqual(changed.scenes.map((s: any) => s.start), [0, 1.5, 1.9]); // a shot keeps .4 s
  assert.deepEqual(changed.direct.list[0].who, ["him", "g0"]);
  assert.deepEqual([changed.direct.now(changed.direct.list[0], "him").who, changed.direct.place(changed.direct.list[0], "him", 1.5)[0]], ["boss", 2]);
  assert.deepEqual(changed.direct.pace(changed.direct.list[1]), { wait: 1, speed: 2, motion: "out" });
  assert.deepEqual([pace(list[2]), place(list[1], "him", 3), now(list[0], "nobody")], [{ wait: 0, speed: 1, motion: "even" }, [3, 0, 0], null]);

  for (const [last, says] of [
    [{ id: "two" }, /"two" again/], [{ at: 1 }, /shot "three": it begins at 1/], [{ cam: [] }, /no camera/], [{ mood: "sunny" }, /no mood "sunny"; there are .*gold/],
    [{ move: { motion: "fast" } }, /goes even, out, in, both, not "fast"/], [{ cam: [key(0), key(1, { ease: "slow" })] }, /not "slow"/],
    [{ cast: { her: { who: "queen", act: "stand" } } }, /"her" is nobody: who is one of hero, boss/], [{ cast: { him: { who: "hero", act: [[0, "fly"]] } } }, /"him" can't "fly"; there are .*walk/],
  ] as const) assert.throws(() => film(null, {}, last), says);
  assert.throws(() => film(null, { end: undefined }), /`shots` and `end`/);
});

test("somebody who walks round a corner gets there at their own speed and turns the short way", async () => {
  const { route } = await load("moves.js");
  const walk = route([[0, 0], [0, 4], [-4, 4]], 10, 2, { then: 180 });
  assert.deepEqual([walk.there, walk.end, walk.at(9), walk.at(11), walk.at(12), walk.at(13), walk.at(20)], [[10, 12, 14], 14, [0, 0], [0, 2], [0, 4], [-2, 4], [-4, 4]]);
  assert.deepEqual([walk.dir(11), walk.dir(12), walk.dir(13), walk.dir(15)], [0, -45, -90, -180]); // left round the corner, and on to 180, never back through the front
});

test("the guide to the kit names everything a film can use", async () => {
  const text = guide();
  const [{ MOVES }, { FACES }, { HATS }, props] = await Promise.all(["moves.js", "stick.js", "people.js", "props.js"].map(load)) as [any, any, any, any];
  const things = Object.keys(props).filter((name) => typeof props[name] === "function");
  // The rest needs a browser, so its names are read from the source.
  const exported = (file: string) => [...readFileSync(join(skill, "kit", file), "utf8").matchAll(/^export (?:const|function|class) (\w+)/gm)].map((match) => match[1]!);
  const moods = [...readFileSync(join(skill, "kit/world/mood.js"), "utf8").matchAll(/^ {2}(\w+): mood\(/gm)].map((match) => match[1]!);
  assert.ok(moods.length > 5);
  for (const name of [...Object.keys(MOVES), ...Object.keys(FACES), ...Object.keys(HATS), ...things, ...moods, ...exported("people.js").filter((name) => name !== "HATS"), ...exported("world/effects.js")]) {
    assert.ok(names(text, name), `${name} is not in references/kit.md`);
  }
  const desk = readFileSync(join(skill, "references", "desk.md"), "utf8");
  for (const name of [...exported("direct.js").filter((name) => name !== "MOTIONS"), "route", "go", "even", "out", "in", "both"]) assert.ok(names(desk, name), `${name} is not in references/desk.md`);
  // And what the guide's film imports is there.
  const index = readFileSync(join(skill, "kit/index.js"), "utf8") + exported("world/build.js").join(" ") + exported("world/effects.js").join(" ") + things.join(" ");
  for (const file of ["film.js", "people.js"]) {
    for (const name of readFileSync(join(example, file), "utf8").match(/^import \{ (.+) \} from 'kit'/m)![1]!.split(", ")) assert.ok(names(index, name), `${file}: ${name}`);
  }
});

test("everybody can do every move: the same height, no jumps and nothing that isn't a number", async () => {
  const { MOVES, play } = await load("moves.js");
  const { man, ruler, soldier, today, woman } = await load("people.js");
  const { TALL } = await load("stick.js");
  const numbers = (value: unknown): number[] => typeof value === "number" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(numbers) : [];
  for (const who of [man(), woman(), ruler(), soldier(), today()]) {
    assert.ok(Math.abs(who.legs + who.body.h + (who.headH ?? 0.94) - (who.sink ?? 0.12) - TALL) < 1e-6, who.name);
    for (const [name, move] of Object.entries<any>(MOVES)) {
      for (let t = 0; t <= move.dur; t += 1 / 30) assert.ok(numbers(move.f(t, who)).every(Number.isFinite), `${who.name}: ${name} at ${t}`);
    }
  }
  // From one move into the next the hands travel; they never jump.
  const who = man(), both = play([[0, "stand"], [1, "cheer"], [2, "point"]]);
  let last = both.f(0.9, who).arms?.R?.to;
  for (let t = 0.9; t < 2.5; t += 1 / 120) {
    const to = both.f(t, who).arms?.R?.to;
    if (last && to) assert.ok(Math.hypot(to[0] - last[0], to[1] - last[1]) < 0.4, `a jump at ${t.toFixed(2)}`);
    last = to;
  }
  const looks = play([[0, "stand"], [1, "lookdown"], [3, "stand"]]), down = (t: number) => looks.f(t, who).head?.down ?? 0;
  assert.ok(down(2.9) > 0.95 && down(3.5) === 0);
  for (let t = 0.9; t < 3.5; t += 1 / 120) assert.ok(Math.abs(down(t + 1 / 120) - down(t)) < 0.2, `the head jumps at ${t.toFixed(2)}`);
});

test("the film server gives out the kit and the film's folder, and nothing beside them", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  mkdirSync(join(root, "film"));
  writeFileSync(join(root, "film", "film.js"), "");
  writeFileSync(join(root, "secret.txt"), "no");
  const asked = python(["-c", `
import sys; sys.path.insert(0, sys.argv[1])
import film
s = film.Session(sys.argv[2], {})
for path in ('/film/film.js', '/kit/index.js', '/fonts/LibreFranklin-Black.ttf', '/film/../secret.txt', '/kit/../SKILL.md', '/film/', '/etc/passwd', '/scripts/film.py'): print(path, bool(s.file_of(path)))
`, scripts, join(root, "film")], env);
  assert.equal(asked.stdout, "/film/film.js True\n/kit/index.js True\n/fonts/LibreFranklin-Black.ttf True\n/film/../secret.txt False\n/kit/../SKILL.md False\n/film/ False\n/etc/passwd False\n/scripts/film.py False\n", asked.stderr);
  const none = python([join(scripts, "film.py"), "look", join(example, "film.js"), "1"], { ...env, BROWSER_PATH: join(root, "none") });
  assert.match(none.stderr, /BROWSER_PATH is .*none, which is not there/);
  assert.match(python([join(scripts, "film.py"), "draft", join(root, "no.js")], env).stderr, /no\.js is not there/);
});

test("the page and desk.py put two versions of a direction together alike", { skip }, async () => {
  const { merge } = await import(pathToFileURL(join(skill, "studio", "edit.js")).href);
  const note = (id: string, t: number, more = {}) => ({ id, t, text: id, ...more });
  const base = { shots: { a: { shift: 1 }, b: { shift: 1 }, c: { shift: 1 }, d: {} }, comments: [note("n1", 1), note("n2", 2), note("n3", 3)] };
  const mine = { shots: { a: { shift: 2 }, b: { shift: 1 }, d: {}, e: { ok: true } }, comments: [note("n1", 1), note("n3", 3, { text: "mine" }), note("n5", 0.5)] };
  const theirs = { by: "them", shots: { a: { shift: 3 }, b: { shift: 4 }, c: { shift: 1 }, d: {} }, comments: [note("n1", 1, { done: true }), note("n2", 2), note("n3", 3, { text: "theirs" }), note("n4", 4)] };
  const expected = { by: "them", shots: { a: { shift: 2 }, b: { shift: 4 }, d: {}, e: { ok: true } }, comments: [note("n5", 0.5), note("n1", 1, { done: true }), note("n3", 3, { text: "mine" }), note("n4", 4)] };
  assert.deepEqual(merge(base, mine, theirs), expected);
  const merged = python(["-c", "import json, sys; sys.path.insert(0, sys.argv[1]); import desk; print(json.dumps(desk.merge(*json.loads(sys.argv[2]))))", scripts, JSON.stringify([base, mine, theirs])]);
  assert.deepEqual(JSON.parse(merged.stdout), expected, merged.stderr);
});

test("the desk's page is code a browser can read", () => {
  for (const file of readdirSync(join(skill, "studio")).filter((name) => name.endsWith(".js"))) {
    const read = spawnSync(process.execPath, ["--check", "--input-type=module"], { encoding: "utf8", input: readFileSync(join(skill, "studio", file), "utf8") });
    assert.equal(read.status, 0, `${file}: ${read.stderr}`);
  }
});

test("the desk saves only on top of what its page has seen, answers only itself, and a comment draws nothing again", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  const film = join(root, "film");
  mkdirSync(film);
  const run = (...args: string[]) => python([join(scripts, "desk.py"), ...args], env);
  assert.match(run("notes", film).stderr, /has no film\.js/);
  writeFileSync(join(film, "film.js"), "");
  writeFileSync(join(root, "secret.js"), "no");
  const asked = python(["-c", `
import http.client, json, pathlib, socket, sys, threading, time, types; sys.path.insert(0, sys.argv[1])
import desk, film
folder = pathlib.Path(sys.argv[2]).resolve(); s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
threading.Thread(target=desk.serve, args=[types.SimpleNamespace(folder=folder, port=port, quiet=True)], daemon=True).start()
def ask(path, body=None, **more):
    for _ in range(50):
        try: c = http.client.HTTPConnection('127.0.0.1', port); c.request('PUT' if body else 'GET', path, json.dumps(body) if body else None, {k.replace('_', '-'): v for k, v in more.items()}); r = c.getresponse(); return r.status, r.read(), r.headers.get('mark')
        except ConnectionRefusedError: time.sleep(.1)
sys.stdout = open(sys.argv[2] + '/log', 'w'); out = []
out.append([ask(p)[0] for p in ('/', '/studio/app.js', '/kit/direct.js', '/fonts/LibreFranklin-Black.ttf', '/film/film.js', '/film/%2e%2e/secret.js', '/film/../secret.js', '/scripts/desk.py', '/studio/../SKILL.md')])
code, was, mark = ask('/direction'); mine = {'shots': {'one': {'shift': 1}}, 'comments': [{'id': 'c1', 'shot': 'one', 't': 1, 'text': 'too slow'}]}
out.append([code, json.loads(was)])
out.append([ask('/direction', mine, if_match='old')[0], ask('/direction', mine, if_match=mark, origin='http://evil.example')[0], ask('/direction', mine, if_match=mark, host='evil.example')[0], (folder / 'direction.json').exists()])
code, now, new = ask('/direction', mine, if_match=mark, origin=f'http://127.0.0.1:{port}'); out.append([code, json.loads(now) == mine, ask('/direction', {'shots': {}, 'comments': []}, if_match=mark)[0], ask('/direction', {'shots': 1}, if_match=new)[0]])
look = lambda: film.fingerprint(folder, {})
# A page that is being closed can't wait for the answer to the save before: its last one counts after that save, and after no other.
last = {'shots': {'one': {'shift': 1}}, 'comments': [{'id': 'c1', 'shot': 'one', 't': 1, 'text': 'far too slow'}]}
code, _, m2 = ask('/direction', {**mine, 'shots': {'one': {'shift': .5}}}, if_match=new, save='p-1'); out.append([code, ask('/direction', last, if_match=new, save='p-2', after='p-0')[0], ask('/direction', last, if_match=new, save='p-2', after='p-1')[0], json.loads(ask('/direction')[1]) == last])
# Somebody answers a comment while the page is being closed: both are kept. A page that is still there puts them together itself.
code, raw, m3 = ask('/direction'); late = json.loads(raw); late['shots']['two'] = {'shift': 2}; import subprocess
answer = lambda id, text: subprocess.Popen([sys.executable, '-B', sys.argv[1] + '/desk.py', 'answer', str(folder), id, text], stdout=subprocess.DEVNULL)
answer('c1', 'done').wait(); out.append([ask('/direction', late, if_match=m3)[0], ask('/direction', late, if_match='never seen', closing='yes')[0], ask('/direction', late, if_match=m3, closing='yes')[0]])
both = json.loads(ask('/direction')[1]); out.append([both['shots'], both['comments'][0].get('reply')]); m2 = ask('/direction')[2]
# A file that can't be read isn't an empty one, and nothing is saved over it.
good = (folder / 'direction.json').read_bytes(); (folder / 'direction.json').write_text('{"shots": {'); out.append([ask('/direction')[0], ask('/direction', mine, if_match=m2)[0], (folder / 'direction.json').read_text()]); (folder / 'direction.json').write_bytes(good)
# The page hears of new words, not of what it wrote itself.
state = lambda: json.loads(ask('/state')[1])['film']; s1 = state(); (folder / 'direction.json').write_text(json.dumps(mine)); s2 = state(); (folder / 'words.fixed.json').write_text('[]'); out.append([s1 == s2, s2 == state()])
# The page and \`desk.py answer\` write at the same time: every one of both is there in the end.
(folder / 'direction.json').write_text(json.dumps({'shots': {}, 'comments': [{'id': f'a{i}', 'shot': 'one', 't': i, 'text': '?'} for i in range(6)]}))
others = [answer(f'a{i}', 'yes') for i in range(6)]; n = 0
while n < 40:
    _, raw, m = ask('/direction'); d = json.loads(raw); d['shots'][f's{n}'] = {'shift': 1}; n += ask('/direction', d, if_match=m)[0] == 200
codes = [p.wait() for p in others]; d = json.loads((folder / 'direction.json').read_text()); out.append([codes, len(d['shots']), sum(c.get('done', False) for c in d['comments'])])
(folder / 'direction.json').unlink(); a0 = look(); (folder / 'direction.json').write_text(json.dumps({'shots': {'one': {'ok': True}}, 'comments': [{'id': 'c1'}]})); out.append([a0 == look()])
(folder / 'direction.json').write_text(json.dumps(mine)); a = look(); mine['comments'] = []; mine['shots']['one']['ok'] = True; mine['shots']['two'] = {'ok': True}; (folder / 'direction.json').write_text(json.dumps(mine)); b = look(); mine['shots']['one']['shift'] = 2; (folder / 'direction.json').write_text(json.dumps(mine)); out.append([a == b, b == look()])
print(json.dumps(out), file=sys.stderr)
`, scripts, film], env);
  assert.deepEqual(JSON.parse(asked.stderr), [[200, 200, 200, 200, 200, 404, 404, 404, 404], [200, { shots: {}, comments: [] }], [409, 403, 403, false], [200, true, 409, 400],
    [200, 409, 200, true], [409, 409, 200], [{ one: { shift: 1 }, two: { shift: 2 } }, "done"], [500, 500, '{"shots": {'], [true, false], [[0, 0, 0, 0, 0, 0], 40, 6], [true], [true, false]]);

  writeFileSync(join(film, "direction.json"), JSON.stringify({ shots: {}, comments: [{ id: "c1", shot: "one", t: 1, text: "too slow" }, { id: "c2", shot: "one", t: 2, text: "good", done: true }] }));
  assert.match(run("notes", film, "--open").stdout, /2 comments, 1 of them open\n {2}c1 .*too slow\n$/);
  assert.equal(run("answer", film, "c1", "It starts at once now.").status, 0);
  assert.match(run("notes", film).stdout, /0 of them open[^]*\[done\] c1 .*too slow\n {6}answered: It starts at once now\./);
  assert.match(run("answer", film, "c9", "?").stderr, /no comment c9/);
});

test("after a change every part asked for is drawn again, and the rest of the film is kept", { skip }, (t) => {
  const { root, env } = computer(t, PLAN);
  writeFileSync(join(root, "film.js"), "// one");
  const drawn = python(["-c", `
import sys, types; sys.path.insert(0, sys.argv[1])
import pathlib, film
class Drawing:                                                          # a film of 90 frames, drawn without a browser
    def __init__(self, folder, job, on_frame=None): self.about, self.save, self.served = dict(frames=90, fps=30, scenes=[]), on_frame, {folder / 'film.js', folder / 'wall.png'}
    def run(self, seconds=None):
        L = list(self.pick()); print(len(L), end=' ')
        for i in L: self.save(i, b'x')
film.Session, film.encode, film.ff = Drawing, lambda *a: None, lambda: 'ffmpeg'
root = pathlib.Path(sys.argv[2])
def render(start=None, stop=None, again=False): film.draw(types.SimpleNamespace(command='render', film=str(root / 'film.js'), samples=None, scene=None, start=start, stop=stop, again=again, seconds=None, out=None))
sys.stderr = open(sys.argv[2] + '/log', 'w'); out = sys.stdout
class Counts:                                                            # only the counts, not where the film is
    def write(self, s): out.write(s if s.strip().isdigit() or s == ' ' else '')
    def flush(self): out.flush()
sys.stdout = Counts()
(root / 'wall.png').write_bytes(b'stone'); (root / 'cover.jpg').write_bytes(b'one'); render(); (root / 'film.js').write_text('// two'); render(1, 2); render(2, 3); render(1, 2); render(); (root / 'film.js').write_text('// three'); render()
(root / 'cover.jpg').write_bytes(b'two'); render(); (root / 'wall.png').write_bytes(b'wood'); render()          # a picture the film doesn't use, and one it does
render(1, 2, again=True); render(again=True)
`, scripts, root], env);
  assert.equal(drawn.stdout.trim().replace(/ +/g, " "), "90 30 30 0 0 90 0 90 30 90", drawn.stderr);
});

test("long pauses in a recording are closed, and its words stay on their sounds", { skip: skipSound }, () => {
  const result = python(["-c", `
import sys; sys.path.insert(0, sys.argv[1])
import numpy as np, voice as V
SR = V.SR; y = np.zeros(int(4.2 * SR)); W = []
for i, (a, b) in enumerate([(.3, .6), (.7, 1.1), (2.0, 2.4), (3.3, 3.7)]):
    t = np.arange(int((b - a) * SR)) / SR; y[int(a * SR):int(a * SR) + len(t)] = .4 * np.sin(2 * np.pi * (200 + 100 * i) * t)
    W.append(dict(w='w%d' % i, start=a + .05, end=b - .04))          # as a transcriber hears them: a little off
W = V.on_sound(W, y); out, words, cut = V.tighten(W, y, .28, V.holds('w2=.5', W))
gaps = [round(float(q['start'] - p['end']), 2) for p, q in zip(words, words[1:])]
for i, w in enumerate(words):                                          # every word is still its own tone, from its start to its end
    x = out[int((w['start'] + .02) * SR):int((w['end'] - .02) * SR)]; f = np.fft.rfftfreq(len(x), 1 / SR)[np.abs(np.fft.rfft(x)).argmax()]; assert abs(f - 200 - 100 * i) < 5, (i, f)
print(gaps, cut, round(float(words[0]['start']), 2), round(float(len(out) / SR - words[-1]['end']), 1), bool(V.even(out, words).max() <= .71))
`, scripts]);
  assert.equal(result.stdout.trim(), "[0.09, 0.28, 0.5] 2 0.05 0.3 True", result.stderr);
});

test("a recording is never written over by the voice made from it", { skip: skipSound }, (t) => {
  const { root } = computer(t, PLAN);
  for (const [recording, words] of [["voice.wav", "raw.json"], ["mine.wav", "words.json"]] as const) {
    writeFileSync(join(root, recording), "a recording"); writeFileSync(join(root, words), "[]");
    const result = spawnSync("python3", ["-B", join(scripts, "voice.py"), recording, words, "--out", "."], { encoding: "utf8", cwd: root });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /would be written over: choose another folder/);
    assert.deepEqual([readFileSync(join(root, recording), "utf8"), readFileSync(join(root, words), "utf8")], ["a recording", "[]"]);
    for (const file of [recording, words]) rmSync(join(root, file));
  }
});

test("the mix never goes silent, keeps effects under the words and refuses what it doesn't know", { skip: skipSound }, () => {
  const result = python(["-c", `
import sys; sys.path.insert(0, sys.argv[1])
import json, numpy as np, sound as S
n = 6 * S.SR; t = np.arange(n) / S.SR; talk = ((t < 2) | ((t > 3) & (t < 5))) * .3 * np.sin(2 * np.pi * 220 * t) * (1 + .3 * np.sin(2 * np.pi * 5 * t))
S.read = lambda path, channels=1: talk
seen = {}; was = S.report; S.report = lambda voice, fx, bed, air, out, talking: (seen.update(voice=voice, fx=fx, bed=bed, out=out), was(voice, fx, bed, air, out, talking))
S.mix({'voice': 'v.wav', 'tune': {'key': 'D minor', 'seed': 3, 'plan': [[0, 'full'], [3, 'thin']]}, 'air': [['wind', 0, 6]], 'effects': [['thud', 1], ['boom', 2.4]]}, '.', 6)
at = lambda x, s: S.db(S.rms(x[int((s - .05) * S.SR):int((s + .15) * S.SR)]))
print(json.dumps(dict(under=at(seen['voice'], 1) - at(seen['fx'], 1), free=at(seen['fx'], 2.45), quietest=min(at(seen['out'][:, 0], s) for s in np.arange(.1, 5.8, .1)))))
S.mix({'effects': [['kazoo', 1]]}, '.', 6)
`, scripts]);
  const { under, free, quietest } = JSON.parse(result.stdout.split("\n").find((line) => line.startsWith("{")) ?? "{}");
  assert.ok(under >= 8, `the effect is only ${under} dB under the word`);
  assert.ok(free > -30, `between the words an effect is loud (${free} dB)`);
  assert.ok(quietest > -55, `a hole of ${quietest} dB`);
  assert.match(result.stderr, /"kazoo" is neither a file nor one of coin, /);
});

test("the mix reads how loud it is wherever ffmpeg prints it", { skip: skipSound }, (t) => {
  const { root } = computer(t, PLAN);
  const ffmpeg = join(root, "bin/ffmpeg"), measured = `printf '[Parsed_loudnorm_0]\\n{\\n\\t"input_i" : "-20.00"\\n}\\n'`, totals = "echo 'size=N/A time=00:00:04.00'";
  // ffmpeg 7.1 and 9.0 print the totals after the loudness.
  for (const said of [`${totals}; ${measured}`, `${measured}; ${totals}`]) {
    writeFileSync(ffmpeg, `#!/bin/sh\nexec >&2\ncase "$*" in\n  *loudnorm*) ${said} ;;\n  *ebur128*) printf 'Summary:\\n  I: -14.0 LUFS\\n  Peak: -1.9 dBFS\\n' ;;\n  *) echo "$*" > '${join(root, "asked")}' ;;\nesac\n`, { mode: 0o755 });
    const result = python(["-c", "import sys; sys.path.insert(0, sys.argv[1]); import sound; sound.join(None, 'mix.wav', 'short.m4a')", scripts], { FFMPEG: ffmpeg });
    assert.equal(result.stdout.trim(), "short.m4a  -14.0 LUFS, peak -1.9 dB", result.stderr);
    assert.match(readFileSync(join(root, "asked"), "utf8"), /volume=6\.00dB/);
  }
});

test("the example can be drawn as it is", () => {
  const { scenes } = JSON.parse(readFileSync(join(example, "scenes.json"), "utf8"));
  const film = readFileSync(join(example, "film.js"), "utf8");
  for (const { id } of scenes) assert.match(film, new RegExp(`^ {6}id: '${id}', `, "m"));
  for (const file of ["words.fixed.json", "people.js", "sound.json"]) assert.ok(existsSync(join(example, file)));
});
