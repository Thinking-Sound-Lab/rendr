import { readFileSync } from "node:fs";

import { App } from "aws-cdk-lib";

import { CiStack } from "../lib/ci-stack.ts";
import { GpuStack } from "../lib/gpu-stack.ts";

/*
 * rendr's production, as committed in production.json (what .github/workflows/release.yml deploys):
 *   cdk deploy RendrGpu -c config=production [-c version=0.1.2]
 *   cdk deploy RendrCi -c config=production      (once, with an admin sign-in: GitHub's deploy role)
 *
 * Or every setting by hand, each -c overriding the config's:
 *   cdk deploy -c domain=gpu.rendr.example -c siteUrl=https://rendr.example -c supabaseUrl=https://abcd.supabase.co
 *
 * Optional:
 *   -c certificateArn=arn:aws:acm:...   otherwise the stack requests one, validated by DNS
 *   -c availabilityZones=us-east-1a,us-east-1b   where the load balancer and server run (README: not use1-az3)
 *   -c account=123456789012   otherwise the account you're signed in to
 *   -c region=us-east-1   the default
 *   -c vpcId=vpc-...   the default VPC, otherwise looked up; with availabilityZones and
 *   -c publicSubnetIds=subnet-1,subnet-2 (one per zone, in order) too, nothing is looked up
 *   -c version=0.1.2   the release, which the server reports (/health)
 *   -c posthogApiKey=phc_... [-c posthogHost=https://eu.i.posthog.com]   usage analytics to PostHog (or posthogApiKey in production.json)
 *   -c githubRepository=owner/name -c githubEnvironment=production [-c githubOidcProviderArn=...]
 *     [-c githubSubjectPrefix=repo:owner@id/name@id]   adds RendrCi (the prefix for a repository on immutable subjects)
 */

const app = new App();

/** A config file beside this folder's package.json, named by -c config=<name>: its settings are the defaults. */
function config(): Record<string, unknown> {
  const name: unknown = app.node.tryGetContext("config");
  if (name === undefined || name === null || name === "") return {};
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`-c config= takes a name like production, not ${String(name)}`);
  return JSON.parse(readFileSync(new URL(`../${name}.json`, import.meta.url), "utf8")) as Record<string, unknown>;
}

const defaults = config();

function context(name: string): string | undefined {
  const value: unknown = app.node.tryGetContext(name) ?? defaults[name];
  return value === undefined || value === null || value === "" ? undefined : String(value);
}

function required(name: string, example: string): string {
  const value = context(name);
  if (!value) throw new Error(`Pass -c ${name}=..., e.g. -c ${name}=${example}`);
  return value;
}

function list(name: string): string[] | undefined {
  const value = context(name);
  return value?.split(",").map((part) => part.trim()).filter(Boolean);
}

const account = context("account") ?? process.env.CDK_DEFAULT_ACCOUNT;
if (!account) throw new Error("No AWS account: sign in to AWS (cdk finds the account), or pass -c account=123456789012.");
const region = context("region") ?? "us-east-1";

new GpuStack(app, "RendrGpu", {
  env: { account, region },
  description: "rendr's GPU server, its data bucket and machine storage role",
  domain: required("domain", "gpu.rendr.example"),
  siteUrl: required("siteUrl", "https://rendr.example"),
  supabaseUrl: required("supabaseUrl", "https://abcd.supabase.co"),
  certificateArn: context("certificateArn"),
  vpcId: context("vpcId"),
  availabilityZones: list("availabilityZones"),
  publicSubnetIds: list("publicSubnetIds"),
  version: context("version"),
  posthogApiKey: context("posthogApiKey"),
  posthogHost: context("posthogHost"),
});

const repository = context("githubRepository");
if (repository) {
  new CiStack(app, "RendrCi", {
    env: { account, region },
    description: "The role GitHub Actions deploys rendr with",
    repository,
    environment: context("githubEnvironment") ?? "production",
    oidcProviderArn: context("githubOidcProviderArn"),
    subjectPrefix: context("githubSubjectPrefix"),
  });
}

app.synth();
