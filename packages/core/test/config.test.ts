import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { DEFAULT_CONFIG, loadConfig } from "@rendr/core";

const dir = mkdtempSync(join(tmpdir(), "rendr-config-"));
after(() => rmSync(dir, { recursive: true, force: true }));

function configFile(contents: string): string {
  const file = join(dir, `${Math.random()}.json`);
  writeFileSync(file, contents);
  return file;
}

test("without a config file the defaults apply", () => {
  assert.deepEqual(loadConfig(join(dir, "missing.json"), {}), DEFAULT_CONFIG);
});

test("the config file overrides defaults, and environment variables override the file", () => {
  const file = configFile(JSON.stringify({ awsProfile: "work", idleStopMinutes: 20, machine: "g6e.xlarge" }));
  const config = loadConfig(file, { RENDR_AWS_PROFILE: "personal" });
  assert.equal(config.awsProfile, "personal");
  assert.equal(config.idleStopMinutes, 20);
  assert.equal(config.machine, "g6e.xlarge");
  assert.equal(config.region, "us-east-1");
});

test("unknown settings and bad values are errors, not silently ignored", () => {
  assert.throws(() => loadConfig(configFile('{"awsProfil": "x"}'), {}), /unknown setting "awsProfil"/);
  assert.throws(() => loadConfig(configFile('{"machine": "p5.48xlarge"}'), {}), /"machine" has an invalid value/);
  assert.throws(() => loadConfig(configFile('{"idleStopMinutes": -1}'), {}), /invalid value/);
  assert.throws(() => loadConfig(configFile("{oops"), {}), /isn't valid JSON/);
});

test("rendr's address must be https, except on this computer", () => {
  const missing = join(dir, "missing.json");
  assert.equal(loadConfig(missing, { RENDR_API_URL: "https://rendr.example" }).apiUrl, "https://rendr.example");
  assert.equal(loadConfig(missing, { RENDR_API_URL: "http://localhost:3000" }).apiUrl, "http://localhost:3000");
  assert.equal(loadConfig(missing, { RENDR_API_URL: "http://127.0.0.1:3456" }).apiUrl, "http://127.0.0.1:3456");
  assert.throws(() => loadConfig(missing, { RENDR_API_URL: "http://rendr.example" }), /must be an https address/);
  assert.throws(() => loadConfig(configFile(JSON.stringify({ apiUrl: "http://rendr.example" })), {}), /"apiUrl" has an invalid value/);
});
