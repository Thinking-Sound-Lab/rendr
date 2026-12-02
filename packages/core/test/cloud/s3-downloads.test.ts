import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";

import type { S3Client } from "@aws-sdk/client-s3";
import type { STSClient } from "@aws-sdk/client-sts";

import { CloudError, S3Downloads, type CliRelease } from "@rendr/core";

import { FakeClock } from "./fakes.ts";

const BUCKET = "rendr-downloads-111-us-east-1";
const sts = { send: async () => ({ Account: "111" }) } as unknown as STSClient;

function awsError(name: string, status: number, message = name) {
  return Object.assign(new Error(message), { name, $metadata: { httpStatusCode: status } });
}

/** S3 as the downloads bucket sees it. */
/** `blockPublic`: how many times S3 refuses the public-read policy (Infinity: the account blocks it). */
function s3(options: { bucket?: "none" | "ours" | "untagged" | "other-account"; blockPublic?: number; files?: string[] } = {}) {
  let refusals = options.blockPublic ?? 0;
  let bucket = options.bucket ?? "none";
  const objects = new Map<string, { body: string; contentType?: string; cacheControl?: string }>((options.files ?? []).map((key) => [key, { body: "x" }]));
  const calls: Array<{ name: string; input: Record<string, any> }> = [];
  const client = {
    async send(command: { input: Record<string, any>; constructor: { name: string } }) {
      const name = command.constructor.name.replace(/Command$/, "");
      const input = command.input;
      calls.push({ name, input });
      if (input.Bucket !== undefined) assert.equal(input.Bucket, BUCKET);
      switch (name) {
        case "HeadBucket":
          if (bucket === "none") throw awsError("NotFound", 404);
          if (bucket === "other-account") throw awsError("Forbidden", 403);
          return {};
        case "GetBucketTagging":
          if (bucket === "untagged") throw awsError("NoSuchTagSet", 404);
          return { TagSet: [{ Key: "rendr:role", Value: "downloads" }] };
        case "CreateBucket":
          bucket = "untagged";
          return {};
        case "PutBucketTagging":
          assert.deepEqual(input.Tagging.TagSet, [{ Key: "rendr:role", Value: "downloads" }]);
          bucket = "ours";
          return {};
        case "PutPublicAccessBlock":
        case "PutBucketPolicy":
          if (name === "PutBucketPolicy" && refusals-- > 0) {
            throw awsError("AccessDenied", 403, "... because public policies are blocked by the BlockPublicPolicy block public access setting.");
          }
          return {};
        case "ListObjectsV2":
          return { KeyCount: Math.min(objects.size, input.MaxKeys ?? 1000) };
        case "GetObject": {
          const object = objects.get(input.Key);
          if (!object) throw awsError("NoSuchKey", 404);
          return { Body: { transformToString: async () => object.body } };
        }
        case "PutObject": {
          const body = typeof input.Body === "string" ? input.Body : Buffer.concat(await (input.Body as Readable).toArray()).toString();
          assert.equal(Buffer.byteLength(body), input.ContentLength);
          objects.set(input.Key, { body, contentType: input.ContentType, cacheControl: input.CacheControl });
          return {};
        }
        default:
          throw new Error(`unexpected ${name}`);
      }
    },
  };
  return { client: client as unknown as S3Client, objects, calls, names: () => calls.map((call) => call.name) };
}

function release(version = "0.2.0", sums = "aaa  rendr-0.2.0-darwin-arm64.tar.gz\n"): CliRelease {
  const dir = mkdtempSync(join(tmpdir(), "rendr-release-"));
  writeFileSync(join(dir, "rendr-0.2.0-darwin-arm64.tar.gz"), "archive bytes");
  writeFileSync(join(dir, "SHA256SUMS.txt"), sums);
  return { version, dir, archives: ["rendr-0.2.0-darwin-arm64.tar.gz"] };
}

test("the first release makes the bucket, lets anyone read cli/* only, and moves latest last", async () => {
  const fake = s3();
  const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, new FakeClock());
  const build = release();

  const plan = await downloads.plan(build);
  assert.equal(plan.createBucket, true);
  assert.equal(plan.url, `https://${BUCKET}.s3.us-east-1.amazonaws.com/cli`);
  assert.deepEqual(
    plan.uploads.map((upload) => upload.key),
    ["cli/0.2.0/rendr-0.2.0-darwin-arm64.tar.gz", "cli/0.2.0/SHA256SUMS.txt", "cli/latest"],
  );
  // Planning only reads.
  assert.deepEqual(fake.names(), ["HeadBucket"]);

  await downloads.publish(build);
  // A new bucket is private before it's tagged, and opened for the policy only once it's rendr's.
  const setUp = fake.names().filter((name) => name === "CreateBucket" || name.startsWith("PutBucket") || name === "PutPublicAccessBlock");
  assert.deepEqual(setUp, ["CreateBucket", "PutPublicAccessBlock", "PutBucketTagging", "PutPublicAccessBlock", "PutBucketPolicy"]);
  const [first, last] = fake.calls.filter((call) => call.name === "PutPublicAccessBlock").map((call) => call.input.PublicAccessBlockConfiguration);
  assert.deepEqual(first, { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true });
  assert.deepEqual(last, { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: false, RestrictPublicBuckets: false });
  const policy = JSON.parse(fake.calls.find((call) => call.name === "PutBucketPolicy")?.input.Policy);
  const allow = policy.Statement.filter((statement: { Effect: string }) => statement.Effect === "Allow");
  assert.deepEqual(allow, [{ Sid: "AnyoneDownloadsTheRendrCommand", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${BUCKET}/cli/*` }]);
  assert.ok(policy.Statement.some((statement: { Effect: string; Condition?: unknown }) => statement.Effect === "Deny" && statement.Condition));

  const puts = fake.calls.filter((call) => call.name === "PutObject").map((call) => call.input.Key);
  assert.deepEqual(puts, ["cli/0.2.0/rendr-0.2.0-darwin-arm64.tar.gz", "cli/0.2.0/SHA256SUMS.txt", "cli/latest"]);
  assert.deepEqual(fake.objects.get("cli/latest"), { body: "0.2.0\n", contentType: "text/plain; charset=utf-8", cacheControl: "no-cache" });
  assert.equal(fake.objects.get("cli/0.2.0/rendr-0.2.0-darwin-arm64.tar.gz")?.body, "archive bytes");
  assert.equal(fake.objects.get("cli/0.2.0/rendr-0.2.0-darwin-arm64.tar.gz")?.cacheControl, "public, max-age=31536000, immutable");
});

test("publishing the same build again only moves latest; a different build under the same version is refused", async () => {
  const fake = s3({ bucket: "ours" });
  const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, new FakeClock());
  await downloads.publish(release());

  const again = await downloads.plan(release());
  assert.equal(again.alreadyPublished, true);
  assert.equal(again.current, "0.2.0");
  assert.deepEqual(again.uploads.map((upload) => upload.key), ["cli/latest"]);

  await assert.rejects(downloads.plan(release("0.2.0", "bbb  rendr-0.2.0-darwin-arm64.tar.gz\n")), /already published with other files.*Raise the version/);
});

test("a bucket of that name that isn't rendr's downloads is left alone", async () => {
  for (const bucket of ["untagged", "other-account"] as const) {
    const fake = s3({ bucket, files: ["someone-elses.txt"] });
    const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, new FakeClock());
    await assert.rejects(downloads.publish(release()), (error: Error) => error instanceof CloudError && error.code === "permission");
    assert.ok(!fake.names().some((name) => name.startsWith("Put") || name === "CreateBucket"));
  }
});

test("an account that blocks public buckets gets told what to change", async () => {
  const fake = s3({ blockPublic: Infinity });
  const clock = new FakeClock();
  const started = clock.now();
  const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, clock);
  await assert.rejects(downloads.publish(release()), /Block Public Access is on.*Block Public Access settings for this account.*publish again in a minute/);
  assert.ok(!fake.names().includes("PutObject"));
  assert.equal(fake.names().filter((name) => name === "PutBucketPolicy").length, 6);
  assert.equal(clock.now() - started, 5 * 5_000);
});

test("a policy refused while the bucket's own setting takes effect is tried again", async () => {
  const fake = s3({ blockPublic: 2 });
  const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, new FakeClock());
  await downloads.publish(release());
  assert.equal(fake.names().filter((name) => name === "PutBucketPolicy").length, 3);
  assert.equal(fake.objects.get("cli/latest")?.body, "0.2.0\n");
});

test("a bucket a publish made but couldn't tag is taken over while it's empty", async () => {
  const fake = s3({ bucket: "untagged" });
  const downloads = new S3Downloads(fake.client, sts, { region: "us-east-1" }, new FakeClock());
  const plan = await downloads.plan(release());
  assert.equal(plan.createBucket, false);
  assert.equal(plan.adoptBucket, true);
  await downloads.publish(release());
  assert.ok(fake.names().includes("PutBucketTagging"));
  assert.ok(!fake.names().includes("CreateBucket"));
  assert.equal(fake.objects.get("cli/latest")?.body, "0.2.0\n");
});
