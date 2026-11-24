import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { execFileSync } from "node:child_process";

import { LORA_BASE_MODEL, taskScript } from "@rendr/core";

/* Runs cloud/gpu-task.sh's program, and the model runner and LoRA trainer it calls, against a stand-in for
 * the bucket. Torch, diffusers and peft are stand-ins too: the test has no GPU. Nothing is skipped. */

const runners = join(import.meta.dirname, "../../cloud");
const dir = mkdtempSync(join(tmpdir(), "rendr-task-machine-"));
const fakes = join(dir, "fakes");
const modelRunner = join(dir, "model-runner");
const loraTrain = join(dir, "lora-train");
const fakeLog = join(dir, "fake.log");
const store = standIn(join(dir, "store"));
let taskRoot = "";

function standIn(root: string): Server {
  return createServer((request, response) => {
    const file = join(root, decodeURIComponent(request.url!));
    if (request.method === "GET") {
      if (!existsSync(file)) return void response.writeHead(403).end();
      return void response.end(readFileSync(file));
    }
    const body: Buffer[] = [];
    request.on("data", (part: Buffer) => body.push(part));
    request.on("end", () => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.concat(body));
      response.end();
    });
  });
}

function program(kind: "model" | "lora"): string {
  const script = taskScript({ taskUrl: "https://rendr-1.s3.us-east-1.amazonaws.com/jobs/tasks/t-20261118-100000-abcd", kind });
  const body = script.match(/cat > \/opt\/rendr-task\.py <<'PYTHON'\n([\s\S]*?)\nPYTHON\n/)?.[1];
  assert.ok(body);
  return body.replaceAll("/opt/rendr/model-runner", modelRunner).replaceAll("/opt/rendr/lora-train", loraTrain);
}

function writeTask(id: string, record: unknown, files: Record<string, string | Buffer> = {}): string {
  const folder = join(dir, "store", "jobs", "tasks", id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "task.json"), JSON.stringify(record));
  for (const [name, contents] of Object.entries(files)) {
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  return `${taskRoot}/jobs/tasks/${id}`;
}

function stored(id: string, name: string): Buffer {
  return readFileSync(join(dir, "store", "jobs", "tasks", id, name));
}

/** The orchestrator, as the machine runs it. Its child is the real runner, with the stand-in libraries. */
function run(id: string, kind: "model" | "lora", body = program(kind)): Promise<string> {
  writeFileSync(fakeLog, "");
  return new Promise((resolve, reject) => {
    const log = openSync(join(dir, `${id}.log`), "w");
    const child = spawn("python3", ["-I", "-c", body, `${taskRoot}/jobs/tasks/${id}`, kind], {
      env: { ...process.env, PYTHONPATH: fakes, RENDR_FAKE_LOG: fakeLog },
      stdio: ["ignore", log, log],
    });
    child.on("error", reject).on("exit", () => {
      closeSync(log);
      resolve(readFileSync(join(dir, `${id}.log`), "utf8"));
    });
  });
}

describe("gpu task programs on a stand-in machine", { concurrency: 1 }, () => {
  test("before", async () => {
    copyFileSync(join(runners, "model-runner"), modelRunner);
    copyFileSync(join(runners, "lora-train"), loraTrain);
    chmodSync(modelRunner, 0o755);
    chmodSync(loraTrain, 0o755);
    writeFakes(fakes);
    await new Promise<void>((resolve) => store.listen(0, "127.0.0.1", resolve));
    taskRoot = `http://127.0.0.1:${(store.address() as AddressInfo).port}`;
  });

  test("a model run invokes the runner with the model and prompt and records the image", async () => {
    writeTask("model", { kind: "model", model: "org/model", prompt: "a red cube" });
    const machineLog = await run("model", "model");
    assert.equal(machineLog, "", machineLog);
    assert.equal(stored("model", "status").toString("utf8"), "done");
    assert.equal(stored("model", "output.png").subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    const log = stored("model", "log").toString("utf8");
    assert.match(log, /running org\/model/);
    assert.match(log, /uploaded output\.png/);
    assert.match(readFileSync(fakeLog, "utf8"), /prompt=a red cube\nsteps=30/);
  });

  test("a model that does not fit the GPU is recorded as a failure", async () => {
    writeTask("oom", { kind: "model", model: "too-big/model", prompt: "a huge scene" });
    await run("oom", "model");
    const status = stored("oom", "status").toString("utf8");
    assert.match(status, /^failed /);
    assert.match(status, /does not fit on this GPU/);
    assert.equal(existsSync(join(dir, "store", "jobs", "tasks", "oom", "output.png")), false);
  });

  test("a LoRA train receives the uploaded dataset and writes the weights", async () => {
    writeTask(
      "lora",
      {
        kind: "lora",
        name: "style",
        data: "/local/images",
        base: LORA_BASE_MODEL,
        steps: 2,
        datasetFiles: ["dataset/a.png", "dataset/a.txt"],
      },
      { "dataset/a.png": "not-empty", "dataset/a.txt": "red cube style\n" },
    );
    const machineLog = await run("lora", "lora");
    assert.equal(machineLog, "", machineLog);
    assert.equal(stored("lora", "status").toString("utf8"), "done");
    assert.match(stored("lora", "weights/adapter_config.json").toString("utf8"), /LORA/);
    assert.ok(stored("lora", "weights/adapter_model.safetensors").length > 0);
    const notes = readFileSync(fakeLog, "utf8");
    assert.match(notes, new RegExp(`load UNet ${LORA_BASE_MODEL.replaceAll("/", "\\/")} unet`));
    assert.match(notes, /caption=red cube style/);
    assert.match(stored("lora", "log").toString("utf8"), /training style on/);
  });

  test("a LoRA dataset that arrives as a zip is unpacked before training", async () => {
    const zip = join(dir, "images.zip");
    execFileSync("python3", [
      "-c",
      `import zipfile; z = zipfile.ZipFile(${JSON.stringify(zip)}, "w"); z.writestr("shot.png", b"png-bytes"); z.writestr("shot.txt", "zip caption"); z.close()`,
    ]);
    writeTask(
      "zip",
      { kind: "lora", name: "packed", base: LORA_BASE_MODEL, steps: 1, datasetFiles: ["dataset/images.zip"] },
      { "dataset/images.zip": readFileSync(zip) },
    );
    const machineLog = await run("zip", "lora");
    assert.equal(machineLog, "", machineLog);
    assert.equal(stored("zip", "status").toString("utf8"), "done");
    assert.match(readFileSync(fakeLog, "utf8"), /caption=zip caption/);
    assert.ok(stored("zip", "weights/adapter_model.safetensors").length > 0);
  });

  test("an https dataset that is not https, and a missing runner, are failures", async () => {
    writeTask("remote", { kind: "lora", name: "style", data: "http://example.com/set.zip", steps: 1 });
    await run("remote", "lora");
    assert.match(stored("remote", "status").toString("utf8"), /no dataset/);

    const missing = program("model").replaceAll(modelRunner, join(dir, "no-such-runner"));
    writeTask("missing", { kind: "model", model: "org/model", prompt: "hi" });
    await run("missing", "model", missing);
    assert.match(stored("missing", "status").toString("utf8"), /no model runner/);
  });

  test("after", () => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

function writeFakes(root: string): void {
  const file = (name: string, source: string) => {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  };
  file(
    "PIL/Image.py",
    `import builtins

class Resampling:
    LANCZOS = 1

class _Image:
    def __init__(self, path):
        with builtins.open(path, "rb") as handle:
            self.raw = handle.read()
        if not self.raw:
            raise OSError(path)
    def convert(self, mode):
        return self
    def resize(self, size, resample=None):
        return self
    def __array__(self, dtype=None, copy=None):
        import numpy as np
        return np.zeros((512, 512, 3), dtype=np.uint8)

def open(path):
    return _Image(path)
`,
  );
  file("PIL/__init__.py", "from . import Image\n");
  file(
    "torch.py",
    `import os

def note(line):
    path = os.environ.get("RENDR_FAKE_LOG")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(line + "\\n")

class Tensor:
    def __init__(self, shape):
        self.shape = tuple(shape)
    def to(self, device):
        return self
    def __mul__(self, other):
        return self
    def backward(self):
        return None
    def item(self):
        return 0.0

def tensor(data, device=None):
    return Tensor(data.shape)

def randn_like(other):
    return Tensor(other.shape)

def randint(low, high, size, device=None):
    return Tensor(size)

class no_grad:
    def __enter__(self):
        return None
    def __exit__(self, *args):
        return False

float16 = "float16"
float32 = "float32"

class cuda:
    @staticmethod
    def is_available():
        return True

class functional:
    @staticmethod
    def mse_loss(pred, target):
        return Tensor(())

class nn:
    functional = functional

class AdamW:
    def __init__(self, params, lr):
        self.params = list(params)
        if not self.params:
            raise ValueError("no trainable weights")
    def step(self):
        return None
    def zero_grad(self):
        return None

class optim:
    AdamW = AdamW
`,
  );
  file(
    "diffusers.py",
    `import os

def note(line):
    path = os.environ.get("RENDR_FAKE_LOG")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(line + "\\n")

class _Param:
    requires_grad = True

class _Out:
    def __init__(self, sample):
        self.sample = sample
    def __getitem__(self, index):
        return self.sample

class Module:
    def __init__(self):
        self._params = [_Param()]
        self.config = type("C", (), {"scaling_factor": 0.18215, "num_train_timesteps": 1000})()
    def to(self, device):
        return self
    def requires_grad_(self, value):
        for param in self._params:
            param.requires_grad = value
        return self
    def parameters(self):
        return iter(self._params)
    def train(self):
        return self
    def encode(self, pixels):
        sample = type("S", (), {"sample": lambda self: Tensorish()})()
        return type("E", (), {"latent_dist": sample})()
    def __call__(self, *args, **kwargs):
        return _Out(Tensorish())
    def save_pretrained(self, path):
        os.makedirs(path, exist_ok=True)
        with open(os.path.join(path, "adapter_config.json"), "w", encoding="utf-8") as handle:
            handle.write('{"peft_type": "LORA"}\\n')
        with open(os.path.join(path, "adapter_model.safetensors"), "wb") as handle:
            handle.write(b"lora-weights")
    def add_noise(self, latents, noise, timesteps):
        return Tensorish(latents.shape)

class Tensorish:
    def __init__(self, shape=(1, 4, 64, 64)):
        self.shape = tuple(shape)
    def to(self, device):
        return self
    def __mul__(self, other):
        return self

def _loader(label):
    class Loaded(Module):
        @classmethod
        def from_pretrained(cls, base, subfolder=None, **kwargs):
            note(f"load {label} {base} {subfolder}")
            return cls()
    Loaded.__name__ = label
    return Loaded

AutoencoderKL = _loader("VAE")
UNet2DConditionModel = _loader("UNet")
DDPMScheduler = _loader("Scheduler")

class _Picture:
    def save(self, path):
        png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc00000000301010018dd8db40000000049454e44ae426082")
        with open(path, "wb") as handle:
            handle.write(png)

class Pipeline:
    def __init__(self, model):
        self.model = model
    def to(self, device):
        if self.model == "too-big/model":
            raise RuntimeError("CUDA out of memory. Tried to allocate 80.00 GiB")
        return self
    def enable_model_cpu_offload(self):
        if self.model == "too-big/model":
            raise RuntimeError("CUDA out of memory")
        return self
    def __call__(self, prompt, num_inference_steps=None):
        note(f"prompt={prompt}\\nsteps={num_inference_steps}")
        return type("R", (), {"images": [_Picture()]})()

class AutoPipelineForText2Image:
    @staticmethod
    def from_pretrained(model, torch_dtype=None, variant=None):
        note(f"pipeline {model} variant={variant}")
        if variant == "fp16":
            raise OSError("no fp16 variant")
        return Pipeline(model)
`,
  );
  file(
    "transformers.py",
    `import os

def note(line):
    path = os.environ.get("RENDR_FAKE_LOG")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(line + "\\n")

class _Ids:
    def __init__(self):
        self.shape = (1, 77)
    def to(self, device):
        return self

class Tokenizer:
    model_max_length = 77
    @classmethod
    def from_pretrained(cls, base, subfolder=None):
        note(f"load Tokenizer {base} {subfolder}")
        return cls()
    def __call__(self, text, padding=None, max_length=None, truncation=None, return_tensors=None):
        note(f"caption={text}")
        return type("B", (), {"input_ids": _Ids()})()

class TextEncoder:
    @classmethod
    def from_pretrained(cls, base, subfolder=None):
        note(f"load Text {base} {subfolder}")
        return cls()
    def to(self, device):
        return self
    def requires_grad_(self, value):
        return self
    def __call__(self, ids):
        class Hidden:
            shape = (1, 77, 768)
            def to(self, device):
                return self
        return (Hidden(),)

CLIPTokenizer = Tokenizer
CLIPTextModel = TextEncoder
`,
  );
  file(
    "peft.py",
    `class LoraConfig:
    def __init__(self, r, lora_alpha, target_modules):
        self.r = r
        self.target_modules = target_modules

def get_peft_model(model, config):
    class Param:
        requires_grad = True
    model._params.append(Param())
    return model
`,
  );
}
