import { App } from "aws-cdk-lib";

import { GpuStack } from "../lib/gpu-stack.ts";

/*
 * cdk deploy -c domain=gpu.rendr.example -c siteUrl=https://rendr.example -c supabaseUrl=https://abcd.supabase.co
 *
 * Optional:
 *   -c certificateArn=arn:aws:acm:...   otherwise the stack requests one, validated by DNS
 *   -c availabilityZones=us-east-1a,us-east-1b   where the load balancer and server run (README: not use1-az3)
 *   -c account=123456789012   otherwise the account you're signed in to
 *   -c region=us-east-1   the default
 *   -c vpcId=vpc-...   the default VPC, otherwise looked up; with availabilityZones and
 *   -c publicSubnetIds=subnet-1,subnet-2 (one per zone, in order) too, nothing is looked up
 */

const app = new App();

function context(name: string): string | undefined {
  const value: unknown = app.node.tryGetContext(name);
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
});

app.synth();
