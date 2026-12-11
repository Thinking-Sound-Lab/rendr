import assert from "node:assert/strict";
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";

import { bootstrapScript, coreDir } from "@rendr/core";

import { scopeKey } from "../../src/cloud/scope.ts";
import {
  MACHINE_CREDENTIALS_PATH,
  STORAGE_ENV_FILE,
  STORAGE_PROXY_PORT,
  storagePreamble,
  withStoragePreamble,
  type MachineCredentials,
} from "../../src/cloud/storage-proxy.ts";

/*
 * Runs cloud/storage-proxy.py, the proxy on each GPU machine, on this computer between a stand-in for rendr's server
 * (it hands out credentials) and a stand-in for S3 that checks every request's Signature Version 4 as AWS does, so a
 * request the proxy signs wrong is turned down here as it would be on AWS.
 */

function runs(command: string, args: string[]): boolean {
  try {
    execFileSync(command, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const skip = runs("python3", ["--version"]) ? false : "python3 isn't installed";
const PROXY = join(coreDir(), "cloud", "storage-proxy.py");
const BUCKET = "rendr-123456789012-eu-west-2";
const REGION = "eu-west-2";
const UID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const OPTIONS = { blenderVersion: "5.2.2", idleStopMinutes: 15, maxRunHours: 6 };

// ---- Signature Version 4, as S3 checks it (AWS's "Signature Calculations for the Authorization Header") ----

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function hmac(key: string | Buffer, text: string): Buffer {
  return createHmac("sha256", key).update(text).digest();
}

/** S3's encoding of a key in a path: each segment encoded once, only A-Za-z0-9-._~ left as they are. */
function uriEncode(key: string): string {
  return key
    .split("/")
    .map((segment) =>
      [...Buffer.from(segment, "utf8")]
        .map((byte) => (/[A-Za-z0-9\-._~]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`))
        .join(""),
    )
    .join("/");
}

function canonicalRequest(method: string, uri: string, headers: Record<string, string>, signed: string[], payload: string): string {
  const lines = signed.map((name) => `${name}:${(headers[name] ?? "").trim().replace(/\s+/g, " ")}\n`).join("");
  return [method, uri, "", lines, signed.join(";"), payload].join("\n");
}

function signature(secret: string, amzDate: string, region: string, canonical: string): string {
  const day = amzDate.slice(0, 8);
  const toSign = ["AWS4-HMAC-SHA256", amzDate, `${day}/${region}/s3/aws4_request`, sha256(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), "s3"), "aws4_request");
  return createHmac("sha256", key).update(toSign).digest("hex");
}

// ---- The stand-ins ----

/** Credentials rendr's server stand-in has handed out, by access key id: the S3 stand-in checks requests against them. */
const issued = new Map<string, MachineCredentials>();
/** What the server stand-in answers each machine token: credentials, or an HTTP status to refuse with. */
const answers = new Map<string, () => MachineCredentials | number>();
/** How many times each token has asked. */
const asked = new Map<string, number>();
let issuedCount = 0;

function credentials(minutes: number): MachineCredentials {
  issuedCount += 1;
  return {
    accessKeyId: `ASIATEST${issuedCount}`,
    // Real secrets and tokens have +, / and =.
    secretAccessKey: randomBytes(30).toString("base64"),
    sessionToken: `${randomBytes(60).toString("base64")}+/=`,
    expiration: new Date(Date.now() + minutes * 60_000).toISOString(),
    bucket: BUCKET,
    region: REGION,
    uid: UID,
  };
}

function rendrServer(request: IncomingMessage, response: ServerResponse): void {
  request.resume();
  const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1] ?? "";
  const answer = answers.get(token);
  if (request.method !== "POST" || request.url !== MACHINE_CREDENTIALS_PATH || !answer) return void response.writeHead(401).end();
  asked.set(token, (asked.get(token) ?? 0) + 1);
  const given = answer();
  if (typeof given === "number") return void response.writeHead(given).end();
  issued.set(given.accessKeyId, given);
  response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(given));
}

interface Stored {
  data: Buffer;
  etag: string;
  type: string | undefined;
  modified: string;
}

interface Seen {
  method: string;
  path: string;
  key: string;
  accessKeyId: string;
  headers: IncomingHttpHeaders;
}

const objects = new Map<string, Stored>();
/** Keys S3 turns down even for a good signature (403), and keys it answers 404 for. */
const denied = new Set<string>();
const gone = new Set<string>();
/** Every request S3 let in, and how much of each upload has arrived so far. */
const seen: Seen[] = [];
const arrived = new Map<string, number>();

function s3Error(response: ServerResponse, status: number, code: string, message = code): void {
  response.writeHead(status, { "Content-Type": "application/xml" }).end(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`);
}

/** Why S3 would turn the request down, or the access key id it was signed with. */
function verify(request: IncomingMessage): { accessKeyId: string } | { refused: string } {
  const header = (name: string) => (typeof request.headers[name] === "string" ? (request.headers[name] as string) : "");
  const auth = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([a-z0-9;-]+), Signature=([0-9a-f]{64})$/.exec(
    header("authorization"),
  );
  if (!auth) return { refused: "no Signature Version 4 authorization" };
  const [, accessKeyId = "", day, region, signedHeaders = "", given] = auth;
  const creds = issued.get(accessKeyId);
  if (!creds) return { refused: "unknown access key" };
  if (region !== creds.region) return { refused: "wrong region" };
  const amzDate = header("x-amz-date");
  if (!/^\d{8}T\d{6}Z$/.test(amzDate) || amzDate.slice(0, 8) !== day) return { refused: "bad x-amz-date" };
  const when = Date.parse(`${amzDate.slice(0, 4)}-${amzDate.slice(4, 6)}-${amzDate.slice(6, 8)}T${amzDate.slice(9, 11)}:${amzDate.slice(11, 13)}:${amzDate.slice(13, 15)}Z`);
  if (Math.abs(Date.now() - when) > 15 * 60_000) return { refused: "request time too skewed" };
  const signed = signedHeaders.split(";");
  if ([...signed].sort().join(";") !== signedHeaders) return { refused: "signed headers out of order" };
  for (const required of ["host", "x-amz-content-sha256", "x-amz-date", "x-amz-security-token"]) {
    if (!signed.includes(required)) return { refused: `${required} isn't signed` };
  }
  if (header("x-amz-security-token") !== creds.sessionToken) return { refused: "wrong security token" };
  if (header("x-amz-content-sha256") !== "UNSIGNED-PAYLOAD") return { refused: "the proxy doesn't sign bodies" };
  if (new Date(creds.expiration).getTime() < Date.now()) return { refused: "expired token" };
  const path = request.url ?? "";
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return { refused: "bad encoding" };
  }
  // The path must be the key encoded once, as the signature's canonical URI is: no double encoding, nothing left raw.
  if (path.includes("?") || path !== uriEncode(decoded)) return { refused: `path isn't S3's encoding: ${path}` };
  const headers = Object.fromEntries(signed.map((name) => [name, header(name)]));
  const expected = signature(creds.secretAccessKey, amzDate, creds.region, canonicalRequest(request.method ?? "", path, headers, signed, "UNSIGNED-PAYLOAD"));
  return expected === given ? { accessKeyId } : { refused: "signature doesn't match" };
}

/** S3, path-style: /<bucket>/<key>. Machines can't list, so a missing file is 403. */
function s3(request: IncomingMessage, response: ServerResponse): void {
  const checked = verify(request);
  if ("refused" in checked) {
    request.resume();
    return s3Error(response, 403, "SignatureDoesNotMatch", checked.refused);
  }
  const prefix = `/${BUCKET}/`;
  if (!request.url?.startsWith(prefix)) return s3Error(response, 404, "NoSuchBucket");
  const key = decodeURIComponent(request.url.slice(prefix.length));
  seen.push({ method: request.method ?? "", path: request.url, key, accessKeyId: checked.accessKeyId, headers: request.headers });
  if (denied.has(key)) {
    request.resume();
    return s3Error(response, 403, "AccessDenied");
  }
  if (gone.has(key)) return s3Error(response, 404, "NoSuchKey");
  if (request.method === "PUT") {
    if (request.headers["transfer-encoding"] || request.headers["content-length"] === undefined) {
      request.resume();
      return s3Error(response, 411, "MissingContentLength");
    }
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => {
      parts.push(part);
      arrived.set(key, (arrived.get(key) ?? 0) + part.length);
    });
    request.on("end", () => {
      const data = Buffer.concat(parts);
      if (data.length !== Number(request.headers["content-length"])) return s3Error(response, 400, "IncompleteBody");
      const etag = `"${createHash("md5").update(data).digest("hex")}"`;
      objects.set(key, { data, etag, type: request.headers["content-type"], modified: new Date().toUTCString() });
      response.writeHead(200, { ETag: etag }).end();
    });
    return;
  }
  const object = objects.get(key);
  if (!object) return s3Error(response, 403, "AccessDenied");
  const headers: Record<string, string> = { ETag: object.etag, "Last-Modified": object.modified, "Content-Type": object.type ?? "binary/octet-stream" };
  const ifMatch = request.headers["if-match"];
  if (ifMatch !== undefined && ifMatch !== object.etag) return s3Error(response, 412, "PreconditionFailed");
  if (request.headers["if-none-match"] === object.etag) return void response.writeHead(304, { ETag: object.etag }).end();
  const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range ?? "");
  if (range) {
    const [first, last] = [Number(range[1]), Math.min(Number(range[2]), object.data.length - 1)];
    const part = object.data.subarray(first, last + 1);
    response.writeHead(206, { ...headers, "Content-Length": part.length, "Content-Range": `bytes ${first}-${last}/${object.data.length}` });
    return void response.end(part);
  }
  response.writeHead(200, { ...headers, "Content-Length": object.data.length });
  response.end(object.data);
}

// ---- The proxy and its clients ----

let dir = "";
let server: Server;
let storage: Server;
let serverUrl = "";
let s3Url = "";
const proxies: ChildProcess[] = [];

interface Proxy {
  url: string;
  log: () => string;
}

function listen(handler: (request: IncomingMessage, response: ServerResponse) => void): Promise<{ server: Server; url: string }> {
  const listener = createServer(handler);
  return new Promise((resolve) => listener.listen(0, "127.0.0.1", () => resolve({ server: listener, url: `http://127.0.0.1:${(listener.address() as AddressInfo).port}` })));
}

/** The proxy as the image runs it, on a port of its choosing, reading its server and token from envFile. */
async function startProxy(envFile: string): Promise<Proxy> {
  const child = spawn("python3", ["-I", PROXY], {
    env: { PATH: process.env.PATH, RENDR_PROXY_PORT: "0", RENDR_STORAGE_ENV: envFile, RENDR_S3_ENDPOINT: s3Url },
    stdio: ["ignore", "ignore", "pipe"],
  });
  proxies.push(child);
  let log = "";
  const port = await new Promise<string>((resolve, reject) => {
    child.stderr!.on("data", (part: Buffer) => {
      log += part.toString();
      const listening = /listening on 127\.0\.0\.1:(\d+)/.exec(log);
      if (listening) resolve(listening[1]!);
    });
    child.on("exit", (code) => reject(new Error(`the proxy exited with ${code}: ${log}`)));
  });
  return { url: `http://127.0.0.1:${port}`, log: () => log };
}

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

function call(proxy: Proxy, method: string, path: string, options: { headers?: Record<string, string>; body?: Buffer } = {}): Promise<Answer> {
  const { headers = {}, body } = options;
  return new Promise((resolve, reject) => {
    const url = new URL(proxy.url);
    const sent = body ? { "Content-Length": String(body.length), ...headers } : headers;
    const request = httpRequest({ host: url.hostname, port: url.port, method, path, headers: sent, agent: false }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(parts) }));
    });
    request.on("error", reject);
    request.end(body);
  });
}

async function until(what: string, check: () => boolean | Promise<boolean>, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function token(): string {
  return randomBytes(24).toString("base64url");
}

/** The env file a machine's startup script writes, written by the preamble's own line. */
function writeEnvFile(path: string, machineToken: string): void {
  const line = storagePreamble({ server: serverUrl, token: machineToken })
    .split("\n")
    .find((each) => each.includes(STORAGE_ENV_FILE) && each.includes("printf"));
  assert.ok(line);
  execFileSync("bash", ["-c", line.replace(STORAGE_ENV_FILE, path)]);
}

/** The proxy most tests use: credentials for an hour. */
let proxy: Proxy;
let mainCreds: MachineCredentials;

before(async () => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "rendr-storage-proxy-"));
  ({ server, url: serverUrl } = await listen(rendrServer));
  ({ server: storage, url: s3Url } = await listen(s3));
  const machineToken = token();
  mainCreds = credentials(60);
  answers.set(machineToken, () => mainCreds);
  writeEnvFile(join(dir, "main.env"), machineToken);
  proxy = await startProxy(join(dir, "main.env"));
  await until("the proxy to get credentials", async () => (await call(proxy, "GET", "/ready")).status === 200);
});

after(async () => {
  for (const child of proxies) child.kill();
  await Promise.all([server, storage].filter(Boolean).map((each) => new Promise((resolve) => each.close(resolve))));
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// ---- Tests ----

test("the S3 stand-in checks signatures as AWS's own example computes them", { skip }, async () => {
  // AWS's worked example for S3: GET /test.txt with a Range header, from "Signature Calculations for the Authorization
  // Header: Transferring Payload in a Single Chunk".
  const empty = sha256("");
  const headers = { host: "examplebucket.s3.amazonaws.com", range: "bytes=0-9", "x-amz-content-sha256": empty, "x-amz-date": "20130524T000000Z" };
  const canonical = canonicalRequest("GET", "/test.txt", headers, ["host", "range", "x-amz-content-sha256", "x-amz-date"], empty);
  assert.equal(signature("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "20130524T000000Z", "us-east-1", canonical), "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  assert.equal(uriEncode("a b+c/é~(x)"), "a%20b%2Bc/%C3%A9~%28x%29");
  // And it turns down a request that isn't signed.
  const unsigned = await call({ url: s3Url, log: () => "" }, "GET", `/${BUCKET}/projects/${UID}/p-1/project.json`);
  assert.equal(unsigned.status, 403);
});

test("the proxy puts the customer's id after the top folder, and forwards only the headers S3 should get", { skip }, async () => {
  const put = await call(proxy, "PUT", "/jobs/j-1/chunks/0.status", {
    body: Buffer.from("rendering"),
    headers: { "Content-Type": "text/plain", "x-amz-acl": "public-read", "x-amz-meta-owner": "someone", Authorization: "Bearer nope" },
  });
  assert.equal(put.status, 200);
  assert.ok(put.headers.etag);
  const stored = seen.at(-1)!;
  assert.equal(stored.key, `jobs/${UID}/j-1/chunks/0.status`);
  assert.equal(stored.key, scopeKey(UID, "jobs/j-1/chunks/0.status"));
  assert.equal(stored.accessKeyId, mainCreds.accessKeyId);
  assert.equal(stored.headers["x-amz-acl"], undefined);
  assert.equal(stored.headers["x-amz-meta-owner"], undefined);
  assert.equal(objects.get(stored.key)?.data.toString(), "rendering");

  objects.set(scopeKey(UID, "projects/p-1/project.json"), { data: Buffer.from('{"id":"p-1"}'), etag: '"1"', type: "application/json", modified: new Date().toUTCString() });
  const got = await call(proxy, "GET", "/projects/p-1/project.json");
  assert.equal(got.status, 200);
  assert.equal(got.body.toString(), '{"id":"p-1"}');
  assert.equal(seen.at(-1)!.key, `projects/${UID}/p-1/project.json`);
});

test("the proxy refuses keys outside the customer's folders, without asking S3", { skip }, async () => {
  const before = seen.length;
  const paths = [
    "/other/x",
    "/jobs",
    "/jobs/",
    "/projects//x",
    "/projects/p-1/",
    "/projects/../jobs/x",
    "/projects/p-1/../../jobs/x",
    "/projects/p-1/%2E%2E/x",
    "/projects/a%2F..%2Fb",
    "/projects/p-1/./x",
    "/projects/p-1/x?acl",
    "/projects/p-1/%E9", // not UTF-8
    "/projects/a%5Cb", // a backslash
    "/projects/a%00b",
  ];
  for (const path of paths) {
    assert.equal((await call(proxy, "GET", path)).status, 400, path);
  }
  assert.equal((await call(proxy, "PUT", "/../projects/p-1/x", { body: Buffer.from("x") })).status, 400);
  assert.equal(seen.length, before);
  // The same rule as scope.ts.
  for (const key of ["other/x", "jobs", "projects//x", "projects/../jobs/x", "projects/p-1/./x", "projects/a\\b"]) {
    assert.throws(() => scopeKey(UID, key), key);
  }
});

test("the proxy keeps spaces, unicode and + in keys, signed as S3 expects", { skip }, async () => {
  const name = "my scene+v2 (final) ünï 😀 ~'.blend";
  const key = `projects/p-1/files/shots/${name}`;
  const body = randomBytes(1000);
  // As project-machine.py sends it (Python's quote, which encodes ( ) and ').
  const quoted = `/projects/p-1/files/shots/${encodeURIComponent(name).replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
  assert.equal((await call(proxy, "PUT", quoted, { body })).status, 200);
  const put = seen.at(-1)!;
  assert.equal(put.key, scopeKey(UID, key));
  assert.equal(put.path, `/${BUCKET}/projects/${UID}/p-1/files/shots/my%20scene%2Bv2%20%28final%29%20%C3%BCn%C3%AF%20%F0%9F%98%80%20~%27.blend`);
  assert.deepEqual(objects.get(scopeKey(UID, key))?.data, body);
  // A client that leaves ( ) and ' as they are reaches the same file: the proxy encodes them for S3.
  const loose = await call(proxy, "GET", `/projects/p-1/files/shots/${encodeURIComponent(name)}`);
  assert.equal(loose.status, 200);
  assert.deepEqual(loose.body, body);
  assert.equal(seen.at(-1)!.path, put.path);
});

test("the proxy passes S3's conditional and range answers through", { skip }, async () => {
  const data = Buffer.from(Array.from({ length: 100 }, (_, i) => i));
  const put = await call(proxy, "PUT", "/projects/p-1/scene.blend", { body: data, headers: { "Content-Type": "application/x-blender" } });
  assert.equal(put.status, 200);
  const etag = put.headers.etag!;

  const unchanged = await call(proxy, "GET", "/projects/p-1/scene.blend", { headers: { "If-None-Match": etag } });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers.etag, etag);
  assert.equal(unchanged.body.length, 0);

  const changed = await call(proxy, "GET", "/projects/p-1/scene.blend", { headers: { "If-None-Match": '"older"' } });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.body, data);
  assert.equal(changed.headers["content-length"], "100");
  assert.equal(changed.headers["content-type"], "application/x-blender");
  assert.ok(changed.headers["last-modified"]);

  assert.equal((await call(proxy, "GET", "/projects/p-1/scene.blend", { headers: { "If-Match": '"older"' } })).status, 412);
  assert.equal((await call(proxy, "GET", "/projects/p-1/scene.blend", { headers: { "If-Match": etag } })).status, 200);

  const part = await call(proxy, "GET", "/projects/p-1/scene.blend", { headers: { Range: "bytes=10-19" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers["content-range"], "bytes 10-19/100");
  assert.equal(part.headers["content-length"], "10");
  assert.deepEqual(part.body, data.subarray(10, 20));

  const head = await call(proxy, "HEAD", "/projects/p-1/scene.blend");
  assert.equal(head.status, 200);
  assert.equal(head.headers["content-length"], "100");
  assert.equal(head.headers.etag, etag);
  assert.equal(head.body.length, 0);
});

test("the proxy streams an upload to S3 with its Content-Length, never chunked", { skip }, async () => {
  const data = randomBytes(3 * 1024 * 1024);
  const key = scopeKey(UID, "jobs/j-1/frames/0001.exr");
  const url = new URL(proxy.url);
  const answer = new Promise<number>((resolve, reject) => {
    const request = httpRequest(
      { host: url.hostname, port: url.port, method: "PUT", path: "/jobs/j-1/frames/0001.exr", headers: { "Content-Length": String(data.length) }, agent: false },
      (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode ?? 0));
      },
    );
    request.on("error", reject);
    // The first megabyte, then the rest only once S3 has some of it: the proxy passes the body on as it comes.
    request.write(data.subarray(0, 1024 * 1024));
    until("the first part to reach S3", () => (arrived.get(key) ?? 0) >= 256 * 1024, 10_000).then(
      () => request.end(data.subarray(1024 * 1024)),
      (error: Error) => {
        request.destroy();
        reject(error);
      },
    );
  });
  assert.equal(await answer, 200);
  const put = seen.at(-1)!;
  assert.equal(put.key, key);
  assert.equal(put.headers["content-length"], String(data.length));
  assert.equal(put.headers["transfer-encoding"], undefined);
  assert.ok(objects.get(key)?.data.equals(data));
});

test("the machine programs' own clients work through it: curl's uploads and ready check, urllib's uploads and 304s", { skip }, async () => {
  const run = promisify(execFile);
  const env = { PATH: process.env.PATH };
  const file = join(dir, "machine.log");
  const data = randomBytes(2 * 1024 * 1024); // big enough for curl to send Expect: 100-continue
  writeFileSync(file, data);
  // As the job scripts upload their own logs, and as the preamble waits.
  await run("curl", ["-sf", "--noproxy", "*", "-T", file, `${proxy.url}/jobs/j-1/chunks/0.machine.log`], { env });
  assert.ok(objects.get(scopeKey(UID, "jobs/j-1/chunks/0.machine.log"))?.data.equals(data));
  await run("curl", ["-sf", "--noproxy", "*", `${proxy.url}/ready`], { env });

  // project-machine.py's put_file, then fetch_scene asking whether the scene changed.
  const program = [
    "import os, sys, urllib.error, urllib.request",
    "urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))",
    "url, path = sys.argv[1] + '/projects/p-1/scene.blend', sys.argv[2]",
    "with open(path, 'rb') as file:",
    "    put = urllib.request.Request(url, data=file, method='PUT', headers={'Content-Length': str(os.path.getsize(path))})",
    "    with urllib.request.urlopen(put) as response:",
    "        etag = response.headers.get('ETag')",
    "try:",
    "    urllib.request.urlopen(urllib.request.Request(url, headers={'If-None-Match': etag}))",
    "except urllib.error.HTTPError as error:",
    "    print(error.code)",
  ].join("\n");
  const { stdout } = await run("python3", ["-I", "-c", program, proxy.url, file], { env });
  assert.equal(stdout.trim(), "304");
  assert.ok(objects.get(scopeKey(UID, "projects/p-1/scene.blend"))?.data.equals(data));
});

test("the proxy passes S3's 403 and 404 through once it has credentials", { skip }, async () => {
  assert.equal((await call(proxy, "GET", "/projects/p-1/runs/r-9/status")).status, 403); // missing, and machines can't list
  denied.add(scopeKey(UID, "projects/p-1/locked"));
  const locked = await call(proxy, "GET", "/projects/p-1/locked");
  assert.equal(locked.status, 403);
  assert.match(locked.body.toString(), /AccessDenied/);
  assert.equal((await call(proxy, "PUT", "/projects/p-1/locked", { body: Buffer.from("x") })).status, 403);
  gone.add(scopeKey(UID, "projects/p-1/gone"));
  assert.equal((await call(proxy, "GET", "/projects/p-1/gone")).status, 404);
});

test("without credentials the proxy answers 503, never 403 or 404, until rendr's server gives some", { skip }, async () => {
  // A machine whose server hands out credentials that have already expired: those count as none.
  const staleToken = token();
  answers.set(staleToken, () => credentials(-1));
  writeEnvFile(join(dir, "stale.env"), staleToken);
  const stale = await startProxy(join(dir, "stale.env"));

  // A machine whose startup script hasn't written its env file yet.
  const machineToken = token();
  const envFile = join(dir, "late.env");
  const late = await startProxy(envFile);
  const all503 = async (each: Proxy) => {
    assert.equal((await call(each, "GET", "/ready")).status, 503);
    assert.equal((await call(each, "GET", "/projects/p-1/project.json")).status, 503);
    assert.equal((await call(each, "HEAD", "/projects/p-1/scene.blend")).status, 503);
    assert.equal((await call(each, "PUT", "/projects/p-1/runs/r-1/status", { body: Buffer.from("done") })).status, 503);
    assert.equal((await call(each, "GET", "/other/x")).status, 503);
  };
  await all503(late);

  // Then its server turns it down for a while.
  answers.set(machineToken, () => 503);
  writeEnvFile(envFile, machineToken);
  await until("the proxy to ask rendr's server", () => (asked.get(machineToken) ?? 0) >= 1);
  await all503(late);

  answers.set(machineToken, () => credentials(60));
  await until("the proxy to get credentials", async () => (await call(late, "GET", "/ready")).status === 200);
  assert.equal((await call(late, "GET", "/projects/p-1/runs/r-1/status")).status, 403); // now S3's answer

  assert.ok((asked.get(staleToken) ?? 0) >= 2, "it keeps asking while its credentials have expired");
  await all503(stale);
  // Nor does it log a secret or a machine token.
  const secrets = [...[...issued.values()].flatMap((each) => [each.secretAccessKey, each.sessionToken]), ...answers.keys()];
  assert.doesNotMatch(late.log() + stale.log() + proxy.log(), new RegExp(secrets.map(literal).join("|")));
});

test("the proxy asks again for credentials that expire within 10 minutes", { skip }, async () => {
  const machineToken = token();
  const short = credentials(5);
  const long = credentials(60);
  let current = short;
  answers.set(machineToken, () => current);
  writeEnvFile(join(dir, "short.env"), machineToken);
  const refreshing = await startProxy(join(dir, "short.env"));
  await until("the proxy to get credentials", async () => (await call(refreshing, "GET", "/ready")).status === 200);
  objects.set(scopeKey(UID, "projects/p-2/project.json"), { data: Buffer.from("{}"), etag: '"2"', type: undefined, modified: new Date().toUTCString() });
  assert.equal((await call(refreshing, "GET", "/projects/p-2/project.json")).status, 200);
  assert.equal(seen.at(-1)!.accessKeyId, short.accessKeyId);

  // Still valid for 5 minutes, so it serves with them while it asks again.
  await until("the proxy to ask again", () => (asked.get(machineToken) ?? 0) >= 2);
  current = long;
  await until("requests signed with the new credentials", async () => {
    assert.equal((await call(refreshing, "GET", "/projects/p-2/project.json")).status, 200);
    return seen.at(-1)!.accessKeyId === long.accessKeyId;
  });
  // An hour left: it doesn't ask again for now.
  const count = asked.get(machineToken);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(asked.get(machineToken), count);
});

test("the storage preamble goes right after the #! line, and refuses values that could break it", () => {
  const options = { server: "https://api.rendr.example", token: "a".repeat(20) + "-_B9" };
  const preamble = storagePreamble(options);
  assert.ok(preamble.endsWith("\n"));
  assert.match(preamble, /systemctl restart rendr-storage-proxy\.service/);
  assert.ok(preamble.includes(`'https://api.rendr.example' '${options.token}' > ${STORAGE_ENV_FILE}`));
  assert.ok(preamble.includes(`http://127.0.0.1:${STORAGE_PROXY_PORT}/ready`));

  const script = "#!/bin/bash\nset -uo pipefail\necho hi\n";
  assert.equal(withStoragePreamble(script, options), `#!/bin/bash\n${preamble}set -uo pipefail\necho hi\n`);
  assert.equal(withStoragePreamble(undefined, options), `#!/bin/bash\n${preamble}`);
  assert.equal(withStoragePreamble("", options), `#!/bin/bash\n${preamble}`);
  execFileSync("bash", ["-n"], { input: withStoragePreamble(script, options) });
  assert.throws(() => withStoragePreamble("set -e\necho hi\n", options), /#! line/);
  assert.throws(() => withStoragePreamble("#!/bin/bash", options), /#! line/);

  for (const token of ["short", "a".repeat(19), "a".repeat(201), `${"a".repeat(20)}'; reboot; '`, `${"a".repeat(20)} b`, `${"a".repeat(20)}\n`]) {
    assert.throws(() => storagePreamble({ ...options, token }), /machine token/, JSON.stringify(token));
  }
  for (const server of ["ftp://api.rendr.example", "https://api.rendr.example/v1", "https://api.rendr.example'; reboot; '", "https://api.rendr.example:80a", "api.rendr.example", "https://user@api.rendr.example"]) {
    assert.throws(() => storagePreamble({ ...options, server }), /server address/, server);
    assert.throws(() => withStoragePreamble(script, { ...options, server }), /server address/, server);
  }
});

test("the image runs the proxy that's in cloud/, as the service the preamble restarts, at the address it waits on", () => {
  const bootstrap = bootstrapScript(OPTIONS);
  assert.ok(Buffer.byteLength(bootstrap) < 16 * 1024, `${Buffer.byteLength(bootstrap)} bytes is over EC2's 16 KB`);
  const embedded = /base64 -d <<'PROXY' \| gunzip > \/opt\/rendr\/storage-proxy\.py\n([A-Za-z0-9+/=]+)\nPROXY\n/.exec(bootstrap);
  assert.ok(embedded, "the bootstrap writes the proxy");
  const program = readFileSync(PROXY, "utf8");
  assert.equal(gunzipSync(Buffer.from(embedded[1]!, "base64")).toString("utf8"), program);
  assert.match(bootstrap, /^ExecStart=\/usr\/bin\/python3 \/opt\/rendr\/storage-proxy\.py$/m);
  assert.match(bootstrap, /^cat > \/etc\/systemd\/system\/rendr-storage-proxy\.service <<'UNIT'$/m);
  assert.match(bootstrap, /^systemctl enable .*\brendr-storage-proxy\.service\b/m);
  assert.match(storagePreamble({ server: "https://api.rendr.example", token: "a".repeat(20) }), /restart rendr-storage-proxy\.service/);
  // The proxy's defaults are the contract's.
  assert.ok(program.includes(`"RENDR_PROXY_PORT", "${STORAGE_PROXY_PORT}"`));
  assert.ok(program.includes(`"RENDR_STORAGE_ENV", "${STORAGE_ENV_FILE}"`));
  assert.ok(program.includes(`"${MACHINE_CREDENTIALS_PATH}"`));
});

function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
