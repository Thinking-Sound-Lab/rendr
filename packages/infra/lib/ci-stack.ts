import { CfnOutput, Duration, Stack, Token, type StackProps } from "aws-cdk-lib";
import { OpenIdConnectProvider, PolicyStatement, Role, WebIdentityPrincipal, type IOpenIdConnectProvider } from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";

/** The role GitHub Actions deploys rendr with (.github/workflows/release.yml), and its name in the workflow's settings. */
export const DEPLOY_ROLE_NAME = "rendr-github-deploy";
const GITHUB_TOKENS = "token.actions.githubusercontent.com";
/** CDK's bootstrap qualifier: the deploy, publishing and lookup roles `cdk bootstrap` made. */
const CDK_QUALIFIER = "hnb659fds";

export interface CiStackProps extends StackProps {
  /** owner/name of the repository whose releases deploy, e.g. Thinking-Sound-Lab/rendr. */
  repository: string;
  /** The GitHub environment the deploy job runs in; only that job can take the role. */
  environment: string;
  /**
   * How the repository's OIDC tokens name it, before `:environment:…`: `repo:owner/name` by default, or, for a
   * repository on GitHub's immutable subjects, with its owner's and its own ids (`repo:owner@123/name@456`, the
   * `sub_claim_prefix` of GET /repos/{owner}/{name}/actions/oidc/customization/sub). Ids can't be taken over by a
   * repository made later under a reused name.
   */
  subjectPrefix?: string;
  /**
   * The account's GitHub OIDC provider, if it has one already (an account has at most one per URL, and other projects
   * may have made it). Without it, the stack makes one.
   */
  oidcProviderArn?: string;
}

/**
 * What GitHub Actions needs to release rendr, with no long-lived AWS keys: a role only the repository's deploy job can
 * take (its OIDC token names the repository and the environment). It can:
 * - take CDK's bootstrap roles, which deploy the RendrGpu stack (`cdk deploy`);
 * - read rendr's GPU images, to check the image is new enough before deploying the server;
 * - publish the rendr command to its downloads bucket (scripts/release.ts).
 * Deploy this stack once, by hand, with an admin sign-in: the role can't change itself.
 */
export class CiStack extends Stack {
  readonly role: Role;

  constructor(scope: Construct, id: string, props: CiStackProps) {
    super(scope, id, props);
    if (Token.isUnresolved(this.account) || Token.isUnresolved(this.region)) {
      throw new Error("CiStack needs an explicit env (account and region): its policies name them.");
    }
    if (!/^[\w.-]+\/[\w.-]+$/.test(props.repository)) throw new Error(`repository must be owner/name, not ${props.repository}`);
    const [owner, name] = props.repository.split("/");
    const subjectPrefix = props.subjectPrefix ?? `repo:${props.repository}`;
    if (subjectPrefix !== `repo:${props.repository}` && !new RegExp(`^repo:${escape(owner!)}@\\d+/${escape(name!)}@\\d+$`).test(subjectPrefix)) {
      throw new Error(`subjectPrefix must name ${props.repository} (repo:owner/name or repo:owner@id/name@id), not ${subjectPrefix}`);
    }

    const provider: IOpenIdConnectProvider = props.oidcProviderArn
      ? OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, "GitHub", props.oidcProviderArn)
      : new OpenIdConnectProvider(this, "GitHub", { url: `https://${GITHUB_TOKENS}`, clientIds: ["sts.amazonaws.com"] });

    this.role = new Role(this, "Deploy", {
      roleName: DEPLOY_ROLE_NAME,
      description: `Deploys rendr from ${props.repository}'s ${props.environment} environment (GitHub Actions)`,
      maxSessionDuration: Duration.hours(2),
      assumedBy: new WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          [`${GITHUB_TOKENS}:aud`]: "sts.amazonaws.com",
          [`${GITHUB_TOKENS}:sub`]: `${subjectPrefix}:environment:${props.environment}`,
        },
      }),
    });

    this.role.addToPolicy(
      new PolicyStatement({
        sid: "CdkDeploy",
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${this.account}:role/cdk-${CDK_QUALIFIER}-*-${this.account}-${this.region}`],
      }),
    );
    this.role.addToPolicy(new PolicyStatement({ sid: "GpuImageCheck", actions: ["ec2:DescribeImages"], resources: ["*"] }));

    const downloads = `arn:aws:s3:::rendr-downloads-${this.account}-${this.region}`;
    this.role.addToPolicy(
      new PolicyStatement({
        sid: "CliDownloadsBucket",
        actions: ["s3:ListBucket", "s3:GetBucketTagging", "s3:PutBucketPolicy", "s3:PutBucketPublicAccessBlock"],
        resources: [downloads],
      }),
    );
    this.role.addToPolicy(new PolicyStatement({ sid: "CliDownloads", actions: ["s3:GetObject", "s3:PutObject"], resources: [`${downloads}/cli/*`] }));

    new CfnOutput(this, "DeployRoleArn", { value: this.role.roleArn, description: "The workflow's AWS_DEPLOY_ROLE_ARN." });
  }
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
