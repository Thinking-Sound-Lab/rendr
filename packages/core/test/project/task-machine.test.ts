import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";

import { taskScript } from "@rendr/core";

/* Runs cloud/gpu-task.sh's program against a stand-in for the bucket. No GPU, and nothing is installed at the runner paths. */

function standIn(root: string): Server {
  return createServer((request, response) => {
    const file = join(root, decodeURIComponent(request.url!));
    const body: Buffer[] = [];
    request.on("data", (part: Buffer) => body.push(part));
    request.on("end", () => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(body));
      response.end();
    });
  });
}

const dir = mkdtempSync(join(tmpdir(), "rendr-task-machine-"));
const store = standIn(join(dir, "store"));
let taskUrl = "";

test("the task program records that the model runner is missing", async () => {
  await new Promise<void>((resolve) => store.listen(0, "127.0.0.1", resolve));
  taskUrl = `http://127.0.0.1:${(store.address() as AddressInfo).port}/task`;
  const script = taskScript({ taskUrl: "https://rendr-1.s3.us-east-1.amazonaws.com/jobs/tasks/t-20261118-100000-abcd", kind: "model" });
  const body = script.match(/cat > \/opt\/rendr-task\.py <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/)?.[1];
  assert.ok(body);
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn("python3", ["-I", "-c", body!, taskUrl, "model"], { stdio: "ignore" });
    child.on("error", reject).on("exit", resolve);
  });
  assert.equal(code, 0);
  assert.equal(
    readFileSync(join(dir, "store", "task", "status"), "utf8"),
    "failed the GPU image has no model runner yet (PyTorch and a model runner are not installed)",
  );
});

after(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
