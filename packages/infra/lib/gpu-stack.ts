import path from "node:path";

import { Annotations, ArnFormat, CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, Token, type StackProps } from "aws-cdk-lib";
import { Certificate, CertificateValidation, type ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import { SecurityGroup, SubnetType, Vpc, type IVpc } from "aws-cdk-lib/aws-ec2";
import { Platform } from "aws-cdk-lib/aws-ecr-assets";
import {
  Cluster,
  ContainerImage,
  CpuArchitecture,
  FargateService,
  FargateTaskDefinition,
  LogDrivers,
  OperatingSystemFamily,
  Secret as ContainerSecret,
} from "aws-cdk-lib/aws-ecs";
import { ApplicationLoadBalancer, ApplicationProtocol, ListenerCertificate } from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { ArnPrincipal, Effect, PolicyDocument, PolicyStatement, Role } from "aws-cdk-lib/aws-iam";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption, ObjectOwnership } from "aws-cdk-lib/aws-s3";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

/*
 * rendr's GPU server and what it works with, in rendr's own AWS account: the data bucket every customer's files live in
 * (each under their own folder, see packages/core/src/cloud/scope.ts), the role machines' storage credentials are made
 * from, and the server itself on Fargate behind an HTTPS load balancer. The server reads the environment set here in
 * packages/server/src/settings.ts.
 *
 * Machines themselves (EC2, from rendr's image) are started by the server, not by this stack. The image and the
 * machines' security group (`rendr-gpu`) come from `rendr gpu setup`, run once by the owner with their own sign-in.
 */

/** The session tag the server puts on each machine's credentials: the customer's id. */
export const USER_TAG = "rendr-user";
/** IAM fills this in from the session tag. A plain string, so nothing in CDK or CloudFormation substitutes it. */
const USER = "${aws:PrincipalTag/" + USER_TAG + "}";
/** Customers' ids are UUIDs (scope.ts refuses anything else). */
const UUID_LIKE = "????????-????-????-????-????????????";
/** Matches packages/core/src/cloud/aws/session.ts (TAGS.role, GPU_ROLE) and idle-alarm.ts. */
const ROLE_TAG = "rendr:role";
const IMAGE_ROLE = "gpu";
const ALARM_PREFIX = "rendr-gpu-idle-";

export const MACHINE_ROLE_NAME = "rendr-machine-storage";
export const SUPABASE_SECRET_NAME = "rendr/supabase-secret-key";
export const ELEVENLABS_SECRET_NAME = "rendr/elevenlabs";
export const MACHINE_TOKEN_SECRET_NAME = "rendr/machine-token-secret";
/** What the Supabase secret holds until the owner fills it in. The server starts with it, but can't reach Supabase. */
export const SECRET_PLACEHOLDER = "fill-in-the-supabase-secret-key";
const PORT = 8080;

const SERVER_DIR = path.join(import.meta.dirname, "../../server");

export interface GpuStackProps extends StackProps {
  /** The server's host name, without https://, e.g. gpu.rendr.example. */
  domain: string;
  /** The website, e.g. https://rendr.example. */
  siteUrl: string;
  /** Supabase, e.g. https://abcd.supabase.co. */
  supabaseUrl: string;
  /** An ACM certificate for `domain` in this region. Without one, the stack requests one, validated by DNS. */
  certificateArn?: string;
  /** The region's default VPC. Without it, the stack looks it up, which needs AWS credentials at synth. */
  vpcId?: string;
  /**
   * The zones the load balancer and server run in (at least two); all of the VPC's when not given. In us-east-1, leave
   * out the zone whose id is use1-az3: Fargate runs no ARM64 tasks there. Each zone also costs the load balancer a
   * public IPv4 address.
   */
  availabilityZones?: string[];
  /** The VPC's public subnets in `availabilityZones`, in that order. With vpcId and the zones, nothing is looked up. */
  publicSubnetIds?: string[];
  /** The release being deployed (the vX.Y.Z tag without the v), which the server reports. Each one starts new tasks. */
  version?: string;
  /** PostHog's project API key (phc_…), for usage analytics. It can only send events, so it isn't kept as a secret. */
  posthogApiKey?: string;
  /** PostHog's ingestion address; the server's default is its US region. */
  posthogHost?: string;
}

export class GpuStack extends Stack {
  readonly bucket: Bucket;
  readonly machineRole: Role;
  readonly service: FargateService;
  readonly loadBalancer: ApplicationLoadBalancer;

  constructor(scope: Construct, id: string, props: GpuStackProps) {
    super(scope, id, props);
    if (Token.isUnresolved(this.account) || Token.isUnresolved(this.region)) {
      throw new Error("GpuStack needs an explicit env (account and region): its bucket's name and policies include them.");
    }
    if (!/^[a-z0-9.-]+$/i.test(props.domain)) throw new Error(`domain must be a host name like gpu.rendr.example, not ${props.domain}`);
    for (const [name, url] of [["siteUrl", props.siteUrl], ["supabaseUrl", props.supabaseUrl]] as const) {
      if (!/^https:\/\/\S+$/.test(url)) throw new Error(`${name} must be an https:// address, not ${url}`);
    }

    const vpc = defaultVpc(this, props);
    const vpcArn = this.formatArn({ service: "ec2", resource: "vpc", resourceName: vpc.vpcId });
    // The default VPC has no private subnets: the load balancer and the server use its public ones, so no NAT.
    const subnets = { subnetType: SubnetType.PUBLIC, availabilityZones: props.availabilityZones };
    if (!props.availabilityZones && this.region === "us-east-1") {
      Annotations.of(this).addWarningV2(
        "rendr:zones",
        "The server runs in every zone of the default VPC. Fargate runs no ARM64 tasks in use1-az3: pass -c availabilityZones=<two zones> (packages/infra/README.md).",
      );
    }

    // ---- Storage ----

    this.bucket = new Bucket(this, "Data", {
      bucketName: `rendr-data-${this.account}-${this.region}`,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      objectOwnership: ObjectOwnership.BUCKET_OWNER_ENFORCED,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [
        { id: "jobs-expire", prefix: "jobs/", expiration: Duration.days(7), abortIncompleteMultipartUploadAfter: Duration.days(1) },
        { id: "projects-abort-uploads", prefix: "projects/", abortIncompleteMultipartUploadAfter: Duration.days(7) },
      ],
      // No other bucket policy: nothing reaches this bucket without credentials. (The CLI's old bucket let unsigned
      // requests in through the VPC's S3 endpoint; machines here sign theirs with credentials from the machine role.)
    });
    const bucket = this.bucket;

    const supabaseSecret = new Secret(this, "SupabaseSecretKey", {
      secretName: SUPABASE_SECRET_NAME,
      description: "Supabase's secret key, for rendr's GPU server. The owner fills it in (packages/infra/README.md).",
      // A placeholder, not empty: ECS can't start a task whose secret has no value, which would fail the first deploy.
      // CloudFormation only writes it when this text changes, so the value the owner puts in stays.
      secretStringValue: SecretValue.unsafePlainText(SECRET_PLACEHOLDER),
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const elevenLabs = new Secret(this, "ElevenLabs", {
      secretName: ELEVENLABS_SECRET_NAME,
      description: "Rendr audio. Set apiKey and voiceId to enable ElevenLabs. Optionally map narrator styles in voices.",
      secretStringValue: SecretValue.unsafePlainText(JSON.stringify({ apiKey: "disabled", voiceId: "disabled" })),
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const machineTokenSecret = new Secret(this, "MachineTokenSecret", {
      secretName: MACHINE_TOKEN_SECRET_NAME,
      description: "rendr's GPU server makes each machine's token from this (an HMAC of the launch id).",
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // ---- The server ----

    const cluster = new Cluster(this, "Cluster", { vpc });
    const taskDefinition = new FargateTaskDefinition(this, "Task", {
      cpu: 256,
      memoryLimitMiB: 512,
      runtimePlatform: { cpuArchitecture: CpuArchitecture.ARM64, operatingSystemFamily: OperatingSystemFamily.LINUX },
    });
    const taskRole = taskDefinition.taskRole;

    this.machineRole = new Role(this, "MachineStorage", {
      roleName: MACHINE_ROLE_NAME,
      description: "Each GPU machine's storage credentials: only its own customer's folders, only from rendr's VPC.",
      // The server assumes this role for each machine, tagging the session with the machine's customer (USER_TAG).
      assumedBy: new ArnPrincipal(taskRole.roleArn).withSessionTags().withConditions({
        StringLike: { [`aws:RequestTag/${USER_TAG}`]: UUID_LIKE },
      }),
      inlinePolicies: {
        "own-customer-folders": new PolicyDocument({
          statements: [
            new PolicyStatement({
              sid: "OwnFiles",
              actions: ["s3:GetObject", "s3:PutObject"],
              resources: [bucket.arnForObjects(`jobs/${USER}/*`), bucket.arnForObjects(`projects/${USER}/*`)],
              conditions: { StringEquals: { "aws:SourceVpc": vpc.vpcId } },
            }),
            new PolicyStatement({
              sid: "ListOwnFolders",
              actions: ["s3:ListBucket"],
              resources: [bucket.bucketArn],
              conditions: {
                StringEquals: { "aws:SourceVpc": vpc.vpcId },
                StringLike: { "s3:prefix": [`jobs/${USER}/*`, `projects/${USER}/*`] },
              },
            }),
            new PolicyStatement({
              sid: "StandardStorageOnly",
              effect: Effect.DENY,
              actions: ["s3:PutObject"],
              resources: [bucket.arnForObjects("*")],
              conditions: {
                StringNotEquals: { "s3:x-amz-storage-class": "STANDARD" },
                Null: { "s3:x-amz-storage-class": "false" },
              },
            }),
          ],
        }),
      },
    });

    for (const statement of serverPermissions(this, { vpcArn, bucket, machineRole: this.machineRole })) {
      taskDefinition.addToTaskRolePolicy(statement);
    }

    const logGroup = new LogGroup(this, "ServerLogs", { retention: RetentionDays.ONE_MONTH, removalPolicy: RemovalPolicy.DESTROY });
    taskDefinition.addContainer("server", {
      // Run `pnpm server:build` first: the image holds only packages/server/dist (see its Dockerfile).
      image: ContainerImage.fromAsset(SERVER_DIR, { platform: Platform.LINUX_ARM64 }),
      logging: LogDrivers.awsLogs({ streamPrefix: "server", logGroup }),
      portMappings: [{ containerPort: PORT }],
      environment: {
        RENDR_REGION: this.region,
        RENDR_DATA_BUCKET: bucket.bucketName,
        RENDR_MACHINE_ROLE_ARN: this.machineRole.roleArn,
        RENDR_PUBLIC_URL: `https://${props.domain}`,
        RENDR_SITE_URL: props.siteUrl,
        SUPABASE_URL: props.supabaseUrl,
        PORT: String(PORT),
        ...(props.version ? { RENDR_VERSION: props.version } : {}),
        ...(props.posthogApiKey ? { POSTHOG_API_KEY: props.posthogApiKey } : {}),
        ...(props.posthogHost ? { POSTHOG_HOST: props.posthogHost } : {}),
      },
      secrets: {
        SUPABASE_SECRET_KEY: ContainerSecret.fromSecretsManager(supabaseSecret),
        RENDR_MACHINE_TOKEN_SECRET: ContainerSecret.fromSecretsManager(machineTokenSecret),
        RENDR_ELEVENLABS_CONFIG: ContainerSecret.fromSecretsManager(elevenLabs),
      },
    });

    const loadBalancerGroup = new SecurityGroup(this, "LoadBalancerFirewall", {
      vpc,
      description: "rendr GPU server load balancer: HTTPS, and HTTP redirected to it, from anywhere",
      allowAllOutbound: false,
    });
    const serverGroup = new SecurityGroup(this, "ServerFirewall", {
      vpc,
      description: "rendr GPU server: reachable only from its load balancer",
      allowAllOutbound: true,
    });

    this.service = new FargateService(this, "Service", {
      cluster,
      taskDefinition,
      desiredCount: 2,
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      // A public address lets tasks reach AWS and Supabase without a NAT; the firewall lets nothing in but the load balancer.
      vpcSubnets: subnets,
      assignPublicIp: true,
      securityGroups: [serverGroup],
      circuitBreaker: { enable: true, rollback: true },
      healthCheckGracePeriod: Duration.seconds(60),
    });

    this.loadBalancer = new ApplicationLoadBalancer(this, "LoadBalancer", {
      vpc,
      internetFacing: true,
      vpcSubnets: subnets,
      securityGroup: loadBalancerGroup,
      // Status calls wait up to 90 s; the default 60 s would cut them off.
      idleTimeout: Duration.seconds(120),
      dropInvalidHeaderFields: true,
    });

    const certificate: ICertificate = props.certificateArn
      ? Certificate.fromCertificateArn(this, "Certificate", props.certificateArn)
      : new Certificate(this, "Certificate", {
          domainName: props.domain,
          // DNS isn't in Route 53: the owner adds the validation record by hand (README).
          validation: CertificateValidation.fromDns(),
        });

    const https = this.loadBalancer.addListener("Https", {
      port: 443,
      protocol: ApplicationProtocol.HTTPS,
      certificates: [ListenerCertificate.fromCertificateManager(certificate)],
      open: true,
    });
    // Opens the server's firewall to the load balancer on PORT, and only that.
    https.addTargets("Server", {
      port: PORT,
      protocol: ApplicationProtocol.HTTP,
      targets: [this.service],
      deregistrationDelay: Duration.seconds(30),
      healthCheck: { path: "/health", healthyHttpCodes: "200", interval: Duration.seconds(15), healthyThresholdCount: 2 },
    });
    this.loadBalancer.addRedirect({
      sourceProtocol: ApplicationProtocol.HTTP,
      sourcePort: 80,
      targetProtocol: ApplicationProtocol.HTTPS,
      targetPort: 443,
    });

    // ---- Outputs ----

    new CfnOutput(this, "LoadBalancerDns", {
      value: this.loadBalancer.loadBalancerDnsName,
      description: `Point a CNAME for ${props.domain} at this.`,
    });
    new CfnOutput(this, "DataBucketName", { value: bucket.bucketName });
    new CfnOutput(this, "MachineRoleArn", { value: this.machineRole.roleArn });
    new CfnOutput(this, "SupabaseSecretName", { value: SUPABASE_SECRET_NAME, description: "Fill in Supabase's secret key here." });
    new CfnOutput(this, "ElevenLabsSecretName", { value: ELEVENLABS_SECRET_NAME });
    new CfnOutput(this, "MachineTokenSecretName", { value: MACHINE_TOKEN_SECRET_NAME });
    // For `aws ecs update-service --force-new-deployment`, which restarts the server with new secret values.
    new CfnOutput(this, "ClusterName", { value: cluster.clusterName });
    new CfnOutput(this, "ServiceName", { value: this.service.serviceName });
    new CfnOutput(this, "CertificateArn", {
      value: certificate.certificateArn,
      description: props.certificateArn ? "The certificate you gave." : `Add its DNS validation record for ${props.domain} (ACM console).`,
    });
  }
}

/** The region's default VPC, used as it is: public subnets, no NAT. */
function defaultVpc(scope: Construct, props: GpuStackProps): IVpc {
  const { vpcId, availabilityZones, publicSubnetIds } = props;
  if (vpcId && availabilityZones?.length && publicSubnetIds?.length) {
    const vpc = Vpc.fromVpcAttributes(scope, "Vpc", { vpcId, availabilityZones, publicSubnetIds });
    Annotations.of(vpc).acknowledgeWarning("@aws-cdk/aws-ec2:noSubnetRouteTableId", "Nothing here reads the subnets' route tables.");
    return vpc;
  }
  return Vpc.fromLookup(scope, "Vpc", vpcId ? { vpcId } : { isDefault: true });
}

/**
 * What the server does in AWS (packages/core/src/cloud/aws, as the server uses it), and no more where IAM can say so.
 *
 * Not granted, on purpose: s3:CreateBucket, s3:PutBucketPolicy, s3:PutLifecycleConfiguration (or any other bucket
 * setting). This stack owns the bucket, its policy and its lifecycle, so no rendr build, old or new, can reopen the
 * bucket to unsigned requests or change when files expire. Nor ec2:CreateSecurityGroup, ec2:CreateImage or
 * iam:PassRole: `rendr gpu setup` makes the image and the security group, and machines get no instance role.
 */
function serverPermissions(stack: Stack, { vpcArn, bucket, machineRole }: { vpcArn: string; bucket: Bucket; machineRole: Role }): PolicyStatement[] {
  const ec2 = (resource: string, resourceName = "*") => stack.formatArn({ service: "ec2", resource, resourceName });
  const instances = ec2("instance");
  const volumes = ec2("volume");
  // AMI ARNs have no account.
  const images = stack.formatArn({ service: "ec2", account: "", resource: "image", resourceName: "*" });
  const alarm = (name: string) => stack.formatArn({ service: "cloudwatch", resource: "alarm", resourceName: name, arnFormat: ArnFormat.COLON_RESOURCE_NAME });

  return [
    new PolicyStatement({
      sid: "ReadEc2",
      // Describe calls can't be limited to resources.
      actions: [
        "ec2:DescribeInstances",
        "ec2:DescribeImages",
        "ec2:DescribeVpcs",
        "ec2:DescribeSubnets",
        "ec2:DescribeInstanceTypeOfferings",
        "ec2:DescribeSecurityGroups",
        "ec2:DescribeRouteTables",
        "ec2:DescribeVpcEndpoints",
        "ec2:DescribeInstanceStatus",
      ],
      resources: ["*"],
    }),

    // The S3 gateway endpoint on the default VPC's main route table (DefaultVpc.storageRoute): machines reach the
    // bucket through it, which is what the machine role's aws:SourceVpc condition checks.
    new PolicyStatement({
      sid: "CreateS3EndpointInVpc",
      actions: ["ec2:CreateVpcEndpoint"],
      resources: [vpcArn, ec2("route-table")],
    }),
    new PolicyStatement({
      sid: "CreateS3EndpointOnly",
      actions: ["ec2:CreateVpcEndpoint"],
      resources: [ec2("vpc-endpoint")],
      conditions: { StringEquals: { "ec2:VpceServiceName": `com.amazonaws.${stack.region}.s3` } },
    }),
    new PolicyStatement({
      sid: "TagS3EndpointAtCreation",
      actions: ["ec2:CreateTags"],
      resources: [ec2("vpc-endpoint")],
      conditions: { StringEquals: { "ec2:CreateAction": "CreateVpcEndpoint" } },
    }),

    // Starting machines: only from rendr's image (tagged rendr:role=gpu by `rendr gpu setup`), only into the default
    // VPC, and only tagged rendr:role, so the server can delete them again (and nothing else).
    new PolicyStatement({
      sid: "RunFromRendrImage",
      actions: ["ec2:RunInstances"],
      resources: [images],
      conditions: { StringEquals: { [`aws:ResourceTag/${ROLE_TAG}`]: IMAGE_ROLE } },
    }),
    new PolicyStatement({
      sid: "RunTaggedInstances",
      actions: ["ec2:RunInstances"],
      resources: [instances],
      conditions: { Null: { [`aws:RequestTag/${ROLE_TAG}`]: "false" } },
    }),
    new PolicyStatement({
      sid: "RunInRendrVpc",
      actions: ["ec2:RunInstances"],
      resources: [ec2("subnet"), ec2("security-group")],
      conditions: { StringEquals: { "ec2:Vpc": vpcArn } },
    }),
    new PolicyStatement({
      sid: "RunWithDisksAndNetwork",
      actions: ["ec2:RunInstances"],
      resources: [volumes, ec2("network-interface")],
    }),
    new PolicyStatement({
      sid: "TagMachinesAtLaunch",
      actions: ["ec2:CreateTags"],
      resources: [instances, volumes],
      conditions: { StringEquals: { "ec2:CreateAction": "RunInstances" } },
    }),
    new PolicyStatement({
      sid: "DeleteRendrMachines",
      actions: ["ec2:TerminateInstances"],
      resources: [instances],
      conditions: { Null: { [`aws:ResourceTag/${ROLE_TAG}`]: "false" } },
    }),

    // Each machine's backstop alarm (CloudWatchIdleAlarm), whose action is arn:aws:automate:<region>:ec2:terminate.
    new PolicyStatement({
      sid: "IdleAlarms",
      actions: ["cloudwatch:PutMetricAlarm", "cloudwatch:DeleteAlarms"],
      resources: [alarm(`${ALARM_PREFIX}*`)],
    }),
    new PolicyStatement({
      sid: "ListAlarms",
      // A list call, filtered by name prefix in the request: IAM can't narrow it to the prefix. It only reads.
      actions: ["cloudwatch:DescribeAlarms"],
      resources: [alarm("*")],
    }),
    // CloudWatch carries out EC2 alarm actions with the service-linked role AWSServiceRoleForCloudWatchEvents, and
    // PutMetricAlarm with an EC2 action needs iam:CreateServiceLinkedRole (it makes the role the first time). The
    // caller needs no ec2:TerminateInstances for the alarm's sake; the service-linked role does the terminating.
    new PolicyStatement({
      sid: "AlarmActionsRole",
      actions: ["iam:CreateServiceLinkedRole"],
      resources: [
        stack.formatArn({
          service: "iam",
          region: "",
          resource: "role",
          resourceName: "aws-service-role/events.amazonaws.com/AWSServiceRoleForCloudWatchEvents*",
        }),
      ],
      conditions: { StringEquals: { "iam:AWSServiceName": "events.amazonaws.com" } },
    }),

    new PolicyStatement({
      sid: "DataFiles",
      actions: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
      resources: [bucket.arnForObjects("*")],
    }),
    new PolicyStatement({
      sid: "DataListing",
      actions: ["s3:ListBucket", "s3:ListBucketMultipartUploads"],
      resources: [bucket.bucketArn],
    }),

    // Machines' storage credentials, tagged with their customer.
    new PolicyStatement({
      sid: "MachineCredentials",
      actions: ["sts:AssumeRole", "sts:TagSession"],
      resources: [machineRole.roleArn],
    }),
    new PolicyStatement({
      sid: "WhoAmI",
      actions: ["sts:GetCallerIdentity"],
      resources: ["*"],
    }),
  ];
}
