import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

import { CLI_TARGETS } from "@rendr/core/account";

import { installScript } from "../lib/install-script.ts";

/** The target the installer picks on a system whose `uname -s` and `uname -m` say these. */
function pickedTarget(script: string, system: string, machine: string): { target: string; status: number | null } {
  // Only the part that picks the target: stop before it downloads anything.
  const picking = script.slice(0, script.indexOf("version=$(curl"));
  const fakeUname = `uname() { if [ "$1" = -s ]; then echo ${system}; else echo ${machine}; fi; }\n`;
  const run = spawnSync("sh", ["-c", picking.replace("set -eu\n", `set -eu\n${fakeUname}`) + 'echo "$target"\n'], { encoding: "utf8" });
  return { target: run.stdout.trim(), status: run.status };
}

test("the installer picks every system rendr is built for, and no other", () => {
  const script = installScript("https://downloads.example/cli");
  assert.equal(spawnSync("sh", ["-n"], { input: script }).status, 0);
  for (const [target, unames] of Object.entries(CLI_TARGETS)) {
    for (const uname of unames) {
      const [system = "", machine = ""] = uname.split("-");
      assert.deepEqual(pickedTarget(script, system, machine), { target, status: 0 }, uname);
    }
  }
  assert.equal(pickedTarget(script, "FreeBSD", "amd64").status, 1);
});

test("without its downloads set up, the installer says so", () => {
  for (const downloads of [undefined, "http://downloads.example/cli", "https://downloads.example/cli'; rm -rf ~"]) {
    assert.match(installScript(downloads), /can't be installed from this site yet/);
  }
});
