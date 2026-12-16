import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";

import { loadSettings } from "../../server/src/settings.ts";
import { ELEVENLABS_SECRET_NAME, GpuStack, MACHINE_ROLE_NAME, MACHINE_TOKEN_SECRET_NAME, SUPABASE_SECRET_NAME, type GpuStackProps } from "../lib/gpu-stack.ts";

/* Synthesizes the stack with no AWS credentials and no lookups: the VPC is given, and the server's image asset is only
 * hashed and staged (docker runs at deploy). cdk.json's feature flags apply, as they do for `cdk deploy`. */

const ACCOUNT = "123456789012";
const VPC_ID = "vpc-0123456789abcdef0";
const PRINCIPAL_TAG = "${aws:PrincipalTag/rendr-user}";
const FEATURE_FLAGS = JSON.parse(readFileSync(new URL("../cdk.json", import.meta.url), "utf8")).context;
const SETTINGS_SOURCE = readFileSync(new URL("../../server/src/settings.ts", import.meta.url), "utf8");

/* eslint-disable @typescript-eslint/no-explicit-any -- CloudFormation JSON */
type Json = any;
interface Statement {
  Sid?: string;
  Effect: "Allow" | "Deny";
  Action: string | string[];
  Resource?: Json;
  Principal?: Json;
  Condition?: Record<string, Record<string, Json>>;
}

function synth(props: Partial<GpuStackProps> = {}): Template {
  const app = new App({ context: FEATURE_FLAGS });
  const stack = new GpuStack(app, "RendrGpu", {
    env: { account: ACCOUNT, region: "us-east-1" },
    domain: "gpu.rendr.example",
    siteUrl: "https://rendr.example",
    supabaseUrl: "https://abcd.supabase.co",
    vpcId: VPC_ID,
    availabilityZones: ["us-east-1a", "us-east-1b"],
    publicSubnetIds: ["subnet-0aaaaaaaaaaaaaaa1", "subnet-0bbbbbbbbbbbbbbb2"],
    ...props,
  });
  return Template.fromStack(stack);
}

const template = synth();
const resources: Record<string, Json> = template.toJSON().Resources;

function only(type: string, filter: (resource: Json) => boolean = () => true): [string, Json] {
  const found = Object.entries(resources).filter(([, resource]) => resource.Type === type && filter(resource));
  assert.equal(found.length, 1, `expected one ${type}, found ${found.length}`);
  return found[0]!;
}

const actions = (statement: Statement) => [statement.Action].flat();
const [taskDefinitionId, taskDefinition] = only("AWS::ECS::TaskDefinition");
const taskRoleId: string = taskDefinition.Properties.TaskRoleArn["Fn::GetAtt"][0];
const container = taskDefinition.Properties.ContainerDefinitions[0];
const [machineRoleId, machineRole] = only("AWS::IAM::Role", (role) => role.Properties.RoleName === MACHINE_ROLE_NAME);
const machineStatements: Statement[] = machineRole.Properties.Policies.flatMap((policy: Json) => policy.PolicyDocument.Statement);
const taskStatements: Statement[] = Object.values(resources)
  .filter((resource) => resource.Type === "AWS::IAM::Policy" && resource.Properties.Roles.some((role: Json) => role.Ref === taskRoleId))
  .flatMap((policy) => policy.Properties.PolicyDocument.Statement);

describe("GpuStack", () => {
  it("keeps the data bucket private, encrypted and retained, with jobs/ expiring", () => {
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      UpdateReplacePolicy: "Retain",
      Properties: Match.objectLike({
        BucketName: `rendr-data-${ACCOUNT}-us-east-1`,
        PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
        BucketEncryption: { ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } }] },
        LifecycleConfiguration: {
          Rules: Match.arrayWith([
            Match.objectLike({ Prefix: "jobs/", ExpirationInDays: 7, AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 }, Status: "Enabled" }),
            Match.objectLike({ Prefix: "projects/", AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 }, Status: "Enabled" }),
          ]),
        },
      }),
    });
    template.hasResourceProperties("AWS::S3::Bucket", {
      LifecycleConfiguration: { Rules: Match.arrayWith([Match.objectLike({ Prefix: "projects/", ExpirationInDays: Match.absent() })]) },
    });
  });

  it("lets nothing into the bucket without credentials: its only open statement is the SSL deny", () => {
    const statements: Statement[] = Object.values(resources)
      .filter((resource) => resource.Type === "AWS::S3::BucketPolicy")
      .flatMap((policy) => policy.Properties.PolicyDocument.Statement);
    const open = statements.filter((statement) => statement.Principal === "*" || statement.Principal?.AWS === "*");
    assert.equal(open.length, 1);
    assert.equal(open[0]!.Effect, "Deny");
    assert.deepEqual(open[0]!.Condition, { Bool: { "aws:SecureTransport": "false" } });
    assert.ok(statements.every((statement) => statement.Effect === "Deny"), "the bucket policy allows nothing");
    assert.doesNotMatch(JSON.stringify(statements), /sourcevpce?\b/i);
  });

  it("trusts only the server's task role to assume the machine role, with a customer session tag", () => {
    const trust: Statement[] = machineRole.Properties.AssumeRolePolicyDocument.Statement;
    assert.equal(trust.length, 1);
    const [statement] = trust;
    assert.equal(statement!.Effect, "Allow");
    assert.deepEqual(actions(statement!).sort(), ["sts:AssumeRole", "sts:TagSession"]);
    assert.deepEqual(statement!.Principal, { AWS: { "Fn::GetAtt": [taskRoleId, "Arn"] } });
    assert.ok(statement!.Condition?.StringLike?.["aws:RequestTag/rendr-user"], "the session must carry the customer's tag");
  });

  it("scopes machines' credentials to their customer's folders, from rendr's VPC, in standard storage", () => {
    const text = JSON.stringify(machineStatements);
    // The policy variable reaches IAM as written: no Fn::Sub, and no token in its place.
    assert.ok(!text.includes("Fn::Sub"));
    for (const top of ["jobs", "projects"]) {
      assert.ok(text.includes(`/${top}/${PRINCIPAL_TAG}/*`), `objects under ${top}/<customer>/`);
      assert.ok(text.includes(`"${top}/${PRINCIPAL_TAG}/*"`), `listing under ${top}/<customer>/`);
    }

    const allows = machineStatements.filter((statement) => statement.Effect === "Allow");
    assert.deepEqual(allows.flatMap(actions).sort(), ["s3:GetObject", "s3:ListBucket", "s3:PutObject"]);
    for (const statement of allows) {
      assert.deepEqual(statement.Condition?.StringEquals?.["aws:SourceVpc"], VPC_ID, `${statement.Sid} only from rendr's VPC`);
    }
    const list = allows.find((statement) => actions(statement).includes("s3:ListBucket"))!;
    assert.deepEqual(list.Condition?.StringLike?.["s3:prefix"], [`jobs/${PRINCIPAL_TAG}/*`, `projects/${PRINCIPAL_TAG}/*`]);

    const denies = machineStatements.filter((statement) => statement.Effect === "Deny");
    assert.equal(denies.length, 1);
    assert.deepEqual(actions(denies[0]!), ["s3:PutObject"]);
    assert.deepEqual(denies[0]!.Condition, {
      StringNotEquals: { "s3:x-amz-storage-class": "STANDARD" },
      Null: { "s3:x-amz-storage-class": "false" },
    });
  });

  it("gives the server no say over the bucket's settings, and only rendr's machines to delete", () => {
    assert.ok(taskStatements.length > 0);
    const granted = taskStatements.filter((statement) => statement.Effect === "Allow").flatMap(actions);
    for (const forbidden of ["s3:CreateBucket", "s3:PutBucketPolicy", "s3:PutLifecycleConfiguration", "s3:DeleteBucket", "iam:PassRole"]) {
      assert.ok(!granted.includes(forbidden), `${forbidden} isn't granted`);
    }
    assert.deepEqual(granted.filter((action) => action.includes("*")), [], "no wildcard actions");

    const terminate = taskStatements.filter((statement) => actions(statement).includes("ec2:TerminateInstances"));
    assert.equal(terminate.length, 1);
    assert.deepEqual(terminate[0]!.Condition, { Null: { "aws:ResourceTag/rendr:role": "false" } });

    const images = taskStatements.filter((statement) => actions(statement).includes("ec2:RunInstances") && JSON.stringify(statement.Resource).includes(":image/"));
    assert.equal(images.length, 1);
    assert.deepEqual(images[0]!.Condition, { StringEquals: { "aws:ResourceTag/rendr:role": "gpu" } });

    for (const statement of taskStatements.filter((statement) => actions(statement).includes("ec2:CreateTags"))) {
      assert.ok(statement.Condition?.StringEquals?.["ec2:CreateAction"], "tags only at creation");
    }
    const alarms = taskStatements.find((statement) => actions(statement).includes("cloudwatch:PutMetricAlarm"))!;
    assert.match(alarms.Resource, /:alarm:rendr-gpu-idle-\*$/);
    const linkedRole = taskStatements.find((statement) => actions(statement).includes("iam:CreateServiceLinkedRole"))!;
    assert.deepEqual(linkedRole.Condition, { StringEquals: { "iam:AWSServiceName": "events.amazonaws.com" } });
    const assume = taskStatements.find((statement) => actions(statement).includes("sts:AssumeRole"))!;
    assert.deepEqual(actions(assume).sort(), ["sts:AssumeRole", "sts:TagSession"]);
    assert.deepEqual(assume.Resource, { "Fn::GetAtt": [machineRoleId, "Arn"] });
    assert.equal(resources[taskRoleId].Properties.ManagedPolicyArns, undefined);
  });

  it("runs two small ARM64 Fargate tasks in public subnets, rolling back failed deploys", () => {
    template.hasResourceProperties("AWS::ECS::TaskDefinition", {
      RuntimePlatform: { CpuArchitecture: "ARM64", OperatingSystemFamily: "LINUX" },
      Cpu: "256",
      Memory: "512",
      RequiresCompatibilities: ["FARGATE"],
    });
    template.hasResourceProperties("AWS::ECS::Service", {
      TaskDefinition: { Ref: taskDefinitionId },
      LaunchType: "FARGATE",
      DesiredCount: 2,
      NetworkConfiguration: { AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: "ENABLED" }) },
      DeploymentConfiguration: Match.objectLike({ DeploymentCircuitBreaker: { Enable: true, Rollback: true } }),
    });
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
    assert.equal(container.LogConfiguration.LogDriver, "awslogs");
    assert.deepEqual(container.PortMappings, [{ ContainerPort: 8080, Protocol: "tcp" }]);
  });

  it("sets every variable packages/server/src/settings.ts requires, secrets from Secrets Manager", () => {
    const environment: Record<string, Json> = Object.fromEntries(container.Environment.map((entry: Json) => [entry.Name, entry.Value]));
    const secrets: Record<string, Json> = Object.fromEntries(container.Secrets.map((entry: Json) => [entry.Name, entry.ValueFrom]));
    const required = [...SETTINGS_SOURCE.matchAll(/required\(env, "([A-Z0-9_]+)"\)/g)].map((match) => match[1]!);
    assert.ok(required.includes("RENDR_MACHINE_TOKEN_SECRET"));
    for (const name of required) assert.ok(name in environment || name in secrets, `${name} is set`);
    for (const name of [...Object.keys(environment), ...Object.keys(secrets)]) {
      assert.match(SETTINGS_SOURCE, new RegExp(`"${name}"|env\\.${name}\\b`), `settings.ts reads ${name}`);
    }
    assert.deepEqual(Object.keys(secrets).sort(), ["RENDR_ELEVENLABS_CONFIG", "RENDR_MACHINE_TOKEN_SECRET", "SUPABASE_SECRET_KEY"]);

    assert.equal(environment.RENDR_REGION, "us-east-1");
    assert.equal(environment.RENDR_VERSION, undefined, "a deploy without a version leaves the server's default");
    const versioned = Template.fromJSON(synth({ version: "0.1.7" }).toJSON()).toJSON().Resources as Record<string, Json>;
    const [versionedTask] = Object.values(versioned).filter((resource: Json) => resource.Type === "AWS::ECS::TaskDefinition");
    const versionedEnvironment = Object.fromEntries((versionedTask as Json).Properties.ContainerDefinitions[0].Environment.map((entry: Json) => [entry.Name, entry.Value]));
    assert.equal(versionedEnvironment.RENDR_VERSION, "0.1.7", "a release's deploy tells the server which release it is");
    assert.equal(environment.RENDR_PUBLIC_URL, "https://gpu.rendr.example");
    assert.equal(environment.RENDR_SITE_URL, "https://rendr.example");
    assert.equal(environment.SUPABASE_URL, "https://abcd.supabase.co");
    assert.equal(environment.PORT, "8080");
    assert.deepEqual(environment.RENDR_DATA_BUCKET, { Ref: only("AWS::S3::Bucket")[0] });
    assert.deepEqual(environment.RENDR_MACHINE_ROLE_ARN, { "Fn::GetAtt": [machineRoleId, "Arn"] });

    // The server starts with what the task gets (CloudFormation values stand in for what AWS fills in).
    const env = Object.fromEntries(Object.entries({ ...environment, ...secrets }).map(([name, value]) => [name, typeof value === "string" ? value : "x".repeat(48)]));
    env.RENDR_ELEVENLABS_CONFIG = JSON.stringify({ apiKey: "disabled", voiceId: "disabled" });
    const settings = loadSettings(env);
    assert.equal(settings.elevenLabs, undefined);
    const single = { apiKey: "private-test-key", voiceId: "NarratorA" };
    const configured = (config: unknown) => loadSettings({ ...env, RENDR_ELEVENLABS_CONFIG: JSON.stringify(config) }).elevenLabs;
    assert.deepEqual(configured(single), single);
    const catalog = { ...single, voices: { "deep-male": "NarratorA", "calm-female": "NarratorB" } };
    assert.deepEqual(configured(catalog), catalog);
    const local = { ...env, RENDR_ELEVENLABS_CONFIG: "", ELEVENLABS_API_KEY: single.apiKey,
      RENDR_ELEVENLABS_VOICE_ID: single.voiceId, RENDR_ELEVENLABS_VOICES: JSON.stringify(catalog.voices) };
    assert.deepEqual(loadSettings(local).elevenLabs, catalog);
    assert.equal(loadSettings({ ...local, RENDR_ELEVENLABS_VOICE_ID: "" }).elevenLabs, undefined);
    assert.deepEqual(loadSettings({ ...local, RENDR_ELEVENLABS_VOICES: "" }).elevenLabs, single);
    assert.deepEqual(loadSettings({ ...local, RENDR_ELEVENLABS_CONFIG: JSON.stringify(single) }).elevenLabs, single);
    for (const voices of [{ unknown: "id" }, { "deep-male": "../bad" }, { "deep-male": "A", "calm-female": "A" }]) {
      assert.throws(() => configured({ ...single, voices }), /supported style/);
    }
    assert.throws(() => loadSettings({ ...env, RENDR_ELEVENLABS_CONFIG: "private-test-key" }), (e) =>
      e instanceof Error && !e.message.includes("private-test-key"));
    assert.equal(settings.port, 8080);
    assert.equal(settings.publicUrl, "https://gpu.rendr.example");
  });

  it("retains all secrets and starts with managed audio disabled", () => {
    const [supabaseId] = only("AWS::SecretsManager::Secret", (secret) => secret.Properties.Name === SUPABASE_SECRET_NAME);
    const [tokenId, token] = only("AWS::SecretsManager::Secret", (secret) => secret.Properties.Name === MACHINE_TOKEN_SECRET_NAME);
    const [audioId, audio] = only("AWS::SecretsManager::Secret", (secret) => secret.Properties.Name === ELEVENLABS_SECRET_NAME);
    assert.deepEqual(JSON.parse(audio.Properties.SecretString), { apiKey: "disabled", voiceId: "disabled" });
    for (const id of [supabaseId, tokenId, audioId]) assert.equal(resources[id].DeletionPolicy, "Retain");
    assert.deepEqual(token.Properties.GenerateSecretString, { PasswordLength: 48, ExcludePunctuation: true });
    assert.deepEqual(container.Secrets, [
      { Name: "SUPABASE_SECRET_KEY", ValueFrom: { Ref: supabaseId } },
      { Name: "RENDR_MACHINE_TOKEN_SECRET", ValueFrom: { Ref: tokenId } },
      { Name: "RENDR_ELEVENLABS_CONFIG", ValueFrom: { Ref: audioId } },
    ]);
  });

  it("serves HTTPS on 443, redirects 80 to it, and lets only the load balancer reach the server", () => {
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::LoadBalancer", {
      Scheme: "internet-facing",
      LoadBalancerAttributes: Match.arrayWith([{ Key: "idle_timeout.timeout_seconds", Value: "120" }]),
    });
    const [certificateId] = only("AWS::CertificateManager::Certificate");
    template.hasResourceProperties("AWS::CertificateManager::Certificate", { DomainName: "gpu.rendr.example", ValidationMethod: "DNS" });
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", {
      Port: 443,
      Protocol: "HTTPS",
      Certificates: [{ CertificateArn: { Ref: certificateId } }],
      DefaultActions: [Match.objectLike({ Type: "forward" })],
    });
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", {
      Port: 80,
      Protocol: "HTTP",
      DefaultActions: [{ Type: "redirect", RedirectConfig: { Protocol: "HTTPS", Port: "443", StatusCode: "HTTP_301" } }],
    });
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::TargetGroup", { Port: 8080, TargetType: "ip", HealthCheckPath: "/health" });

    const serviceGroupId: string = only("AWS::ECS::Service")[1].Properties.NetworkConfiguration.AwsvpcConfiguration.SecurityGroups[0]["Fn::GetAtt"][0];
    const loadBalancerGroupId: string = only("AWS::ElasticLoadBalancingV2::LoadBalancer")[1].Properties.SecurityGroups[0]["Fn::GetAtt"][0];
    assert.equal(resources[serviceGroupId].Properties.SecurityGroupIngress, undefined);
    const ingress = Object.values(resources).filter((resource) => resource.Type === "AWS::EC2::SecurityGroupIngress");
    assert.deepEqual(
      ingress.map((rule) => rule.Properties),
      [
        {
          Description: "Load balancer to target",
          GroupId: { "Fn::GetAtt": [serviceGroupId, "GroupId"] },
          SourceSecurityGroupId: { "Fn::GetAtt": [loadBalancerGroupId, "GroupId"] },
          IpProtocol: "tcp",
          FromPort: 8080,
          ToPort: 8080,
        },
      ],
    );
    const open = resources[loadBalancerGroupId].Properties.SecurityGroupIngress.map((rule: Json) => [rule.CidrIp, rule.FromPort]);
    assert.deepEqual(open.sort(), [["0.0.0.0/0", 443], ["0.0.0.0/0", 80]]);
  });

  it("uses a certificate it's given instead of requesting one", () => {
    const arn = `arn:aws:acm:us-east-1:${ACCOUNT}:certificate/00000000-0000-0000-0000-000000000000`;
    const given = synth({ certificateArn: arn });
    given.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    given.hasResourceProperties("AWS::ElasticLoadBalancingV2::Listener", { Port: 443, Certificates: [{ CertificateArn: arn }] });
    given.hasOutput("CertificateArn", { Value: arn });
  });

  it("outputs what the owner needs", () => {
    for (const name of ["LoadBalancerDns", "DataBucketName", "MachineRoleArn", "SupabaseSecretName", "MachineTokenSecretName", "CertificateArn", "ClusterName", "ServiceName"]) {
      template.hasOutput(name, {});
    }
    template.hasOutput("SupabaseSecretName", { Value: SUPABASE_SECRET_NAME });
  });
});
