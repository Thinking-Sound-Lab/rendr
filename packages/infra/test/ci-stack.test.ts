import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";

import { CiStack, DEPLOY_ROLE_NAME } from "../lib/ci-stack.ts";

/* eslint-disable @typescript-eslint/no-explicit-any -- CloudFormation JSON */
type Json = any;

const ACCOUNT = "123456789012";
const FEATURE_FLAGS = JSON.parse(readFileSync(new URL("../cdk.json", import.meta.url), "utf8")).context;
const PROVIDER = `arn:aws:iam::${ACCOUNT}:oidc-provider/token.actions.githubusercontent.com`;

const IMMUTABLE = "repo:Thinking-Sound-Lab@230501294/rendr@1462871091";

/** `subjectPrefix` null: none given. */
function role(oidcProviderArn?: string, subjectPrefix: string | null = IMMUTABLE): Json {
  const app = new App({ context: FEATURE_FLAGS });
  const stack = new CiStack(app, "RendrCi", {
    env: { account: ACCOUNT, region: "us-east-1" },
    repository: "Thinking-Sound-Lab/rendr",
    environment: "production",
    oidcProviderArn,
    subjectPrefix: subjectPrefix ?? undefined,
  });
  const resources: Record<string, Json> = Template.fromStack(stack).toJSON().Resources;
  // Making a provider adds CDK's own role for its custom resource; the deploy role is the one by that name.
  const roles = Object.entries(resources).filter(([, resource]) => resource.Type === "AWS::IAM::Role" && resource.Properties.RoleName === DEPLOY_ROLE_NAME);
  assert.equal(roles.length, 1);
  const [roleId, deploy] = roles[0]!;
  const policies = Object.values(resources).filter((resource) => resource.Type === "AWS::IAM::Policy" && resource.Properties.Roles.some((one: Json) => one.Ref === roleId));
  return { role: deploy.Properties, statements: policies.flatMap((policy) => policy.Properties.PolicyDocument.Statement), resources };
}

test("only the repository's production deploy job can take GitHub's deploy role", () => {
  const { role: deploy, resources } = role(PROVIDER);
  assert.equal(deploy.RoleName, DEPLOY_ROLE_NAME);
  const [trust] = deploy.AssumeRolePolicyDocument.Statement;
  assert.equal(trust.Action, "sts:AssumeRoleWithWebIdentity");
  assert.equal(trust.Principal.Federated, PROVIDER, "the account's existing provider, not a second one");
  assert.deepEqual(trust.Condition, {
    StringEquals: {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      // As GitHub names a repository on immutable subjects: by its owner's and its own ids.
      "token.actions.githubusercontent.com:sub": `${IMMUTABLE}:environment:production`,
    },
  });
  assert.equal(Object.values(resources).some((resource: Json) => resource.Type === "Custom::AWSCDKOpenIdConnectProvider"), false);
});

test("the subject is the repository's plain name unless it's given, and must name that repository", () => {
  const [trust] = role(PROVIDER, null).role.AssumeRolePolicyDocument.Statement;
  assert.equal(trust.Condition.StringEquals["token.actions.githubusercontent.com:sub"], "repo:Thinking-Sound-Lab/rendr:environment:production");
  for (const wrong of ["repo:Someone-Else@1/rendr@2", "repo:Thinking-Sound-Lab@230501294/other@1", "repo:Thinking-Sound-Lab/rendr:*", "Thinking-Sound-Lab/rendr"]) {
    assert.throws(() => role(PROVIDER, wrong), /subjectPrefix must name Thinking-Sound-Lab\/rendr/, wrong);
  }
});

test("the deploy role can take CDK's roles, read GPU images and publish the rendr command, and nothing else", () => {
  const { statements } = role(PROVIDER);
  const bySid = Object.fromEntries(statements.map((statement: Json) => [statement.Sid, statement]));
  assert.deepEqual(Object.keys(bySid).sort(), ["CdkDeploy", "CliDownloads", "CliDownloadsBucket", "GpuImageCheck"]);
  assert.equal(bySid.CdkDeploy.Action, "sts:AssumeRole");
  assert.equal(bySid.CdkDeploy.Resource, `arn:aws:iam::${ACCOUNT}:role/cdk-hnb659fds-*-${ACCOUNT}-us-east-1`);
  assert.equal(bySid.GpuImageCheck.Action, "ec2:DescribeImages");
  assert.deepEqual([bySid.CliDownloads.Action].flat().sort(), ["s3:GetObject", "s3:PutObject"]);
  assert.equal(bySid.CliDownloads.Resource, `arn:aws:s3:::rendr-downloads-${ACCOUNT}-us-east-1/cli/*`);
  for (const statement of statements) {
    for (const action of [statement.Action].flat()) assert.doesNotMatch(action, /^(iam|s3):\*|^\*$|DeleteBucket|DeleteObject/, `${statement.Sid}: ${action}`);
  }
});

test("without an existing provider, the stack makes GitHub's", () => {
  const { role: deploy, resources } = role();
  assert.equal(Object.values(resources).some((resource: Json) => resource.Type === "Custom::AWSCDKOpenIdConnectProvider"), true);
  assert.ok(deploy.AssumeRolePolicyDocument.Statement[0].Principal.Federated.Ref, "trusts the provider it made");
});
