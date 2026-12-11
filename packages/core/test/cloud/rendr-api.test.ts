import assert from "node:assert/strict";
import { test } from "node:test";

import { CloudError, GpuApi } from "@rendr/core";

import { FakeClock } from "./fakes.ts";

const ACCOUNT = { withKey: <T>(call: (token: string) => Promise<T>) => call("rendr_test") };
const BUSY = () => Response.json({ error: "That's a lot of requests at once. Slow down and try again.", code: "busy" }, { status: 429 });

/** rendr's GPU server answering with `answers` in turn, on a clock the waits between retries are measured on. */
function api(answers: (() => Response)[]) {
  const clock = new FakeClock();
  const started = clock.now();
  let calls = 0;
  const fetchFn: typeof fetch = async () => answers[Math.min(calls++, answers.length - 1)]!();
  return { api: new GpuApi({ gpuUrl: "https://gpu.test", account: ACCOUNT, fetch: fetchFn, clock }), waited: () => clock.now() - started, calls: () => calls };
}

test("a request the server turns away as busy is sent again after a short wait on the clock", async () => {
  const { api: gpu, waited, calls } = api([BUSY, BUSY, () => Response.json({ files: [] })]);
  assert.deepEqual(await gpu.call("/v1/storage/list", { prefix: "projects/" }), { files: [] });
  assert.equal(calls(), 3);
  assert.equal(waited(), 750);
});

test("one the server keeps turning away gives up after a few seconds, with the server's words", async () => {
  const { api: gpu, waited, calls } = api([BUSY]);
  await assert.rejects(gpu.call("/v1/storage/list", {}), (error) => error instanceof CloudError && error.code === "busy" && /lot of requests/.test(error.message));
  assert.equal(calls(), 6);
  assert.ok(waited() < 10_000, String(waited()));
});

test("other refusals aren't sent again", async () => {
  const { api: gpu, calls } = api([() => Response.json({ error: "Your rendr balance is $4.00.", code: "balance" }, { status: 402 })]);
  await assert.rejects(gpu.call("/v1/machines/launch", {}, { retry: true }), (error) => error instanceof CloudError && error.code === "balance");
  assert.equal(calls(), 1);
});
