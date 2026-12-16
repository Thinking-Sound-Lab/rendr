# packages/infra

The AWS CDK app (`lib/gpu-stack.ts`) for rendr's GPU server, deployed in rendr's own AWS account. It creates:

- the data bucket `rendr-data-<account>-<region>`, which is private, has no bucket policy beyond requiring TLS, and is kept if the stack is deleted;
- the role `rendr-machine-storage`, which issues each machine credentials for its own customer's folders only;
- the secrets `rendr/supabase-secret-key` (you fill it in), `rendr/machine-token-secret` (generated) and `rendr/elevenlabs` (disabled until configured),
- the server: 2 ARM64 Fargate tasks in the default VPC's public subnets (no NAT), behind an HTTPS load balancer.

The server starts the EC2 GPU machines itself. Before customers can use it, run `rendr gpu setup` once with your own
AWS sign-in, in the same account and region. That creates the GPU image and the `rendr-gpu` security group. The server
can only find these two things; it isn't allowed to create them.

## First deploy

All commands run from the repo root, in us-east-1. Docker must be running, because `cdk deploy` builds the server's
ARM64 image (natively on an Apple silicon Mac).

1. Bootstrap CDK in the account, once:

   ```bash
   pnpm --filter @rendr/infra exec cdk bootstrap aws://<account>/us-east-1
   ```

2. Pick two zones for the load balancer and server. Leave out the zone whose id is `use1-az3`, because Fargate runs no
   ARM64 tasks there. Two zones also cost less than six, since each zone uses a paid public IPv4 address.

   ```bash
   aws ec2 describe-availability-zones --region us-east-1 --query 'AvailabilityZones[].[ZoneName,ZoneId]' --output text
   ```

3. Get a certificate for the server's domain. DNS isn't in Route 53, so validation is by hand. The easiest way is to
   request the certificate first:

   ```bash
   aws acm request-certificate --region us-east-1 --domain-name gpu.rendr.example --validation-method DNS
   aws acm describe-certificate --region us-east-1 --certificate-arn <arn> --query 'Certificate.DomainValidationOptions[].ResourceRecord'
   ```

   Add that CNAME record at your DNS host and wait until the certificate's status is `ISSUED`. Then pass the ARN with
   `-c certificateArn=<arn>`.

   You can also leave `certificateArn` out and let the stack request the certificate. In that case the deploy pauses
   until the certificate is validated. While it waits, copy the record from the ACM console (or the stack's events) to
   your DNS.

4. Build the server, then deploy:

   ```bash
   pnpm server:build
   pnpm --filter @rendr/infra exec cdk deploy \
     -c domain=gpu.rendr.example -c siteUrl=https://rendr.example -c supabaseUrl=https://<project>.supabase.co \
     -c availabilityZones=us-east-1a,us-east-1b -c certificateArn=<arn>
   ```

   For later deploys, run the same two commands; `cdk diff` with the same flags shows what would change. Optional
   flags: `-c account=<id>` (default: the account you're signed in to), `-c region=<region>` (default: us-east-1),
   `-c vpcId=<id>` (default: the default VPC, looked up).

5. Fill in the Supabase secret key. Until you do, the secret holds a placeholder: the server starts with it but can't
   reach Supabase. Put the key in a file so it stays out of your shell history. ECS reads secrets only when a task
   starts, so restart the tasks afterwards:

   ```bash
   aws secretsmanager put-secret-value --region us-east-1 --secret-id rendr/supabase-secret-key --secret-string file://supabase-key.txt
   aws ecs update-service --region us-east-1 --cluster <ClusterName> --service <ServiceName> --force-new-deployment
   ```

   Later deploys leave the value alone. Restart the tasks the same way after changing any secret. If you rotate
   `rendr/machine-token-secret`, machines that are already running stop getting storage credentials.

6. Point DNS at the load balancer with a CNAME from `gpu.rendr.example` to the `LoadBalancerDns` output. Then check:
   `curl https://gpu.rendr.example/health`.

## Managed audio

The GPU server uses Rendr’s ElevenLabs account. Audio is disabled by default. After deploying the stack, edit the `rendr/elevenlabs` secret in AWS Secrets Manager. Set both JSON string fields together, `apiKey` for the Rendr-owned key and `voiceId` for a voice available to that account. Use a restricted key with access to speech, sound effects and music and set a provider spending limit. Keep the key out of the repo, customer machines, client settings and chat. Restart the ECS tasks as in step 5 after setup or rotation. Set both fields to `disabled` and restart to turn off generation.

Use the optional `voices` object in that same secret to enable curated narrators. Map only styles you have selected and tested with Rendr’s account. Each style needs a distinct ID. The example uses placeholders. Replace them before enabling audio. Set `voiceId` to one of the configured IDs to mark that style as the default. Keeping only `apiKey` and `voiceId` offers the original single narrator.

```json
{
  "apiKey": "<server-only key>",
  "voiceId": "<documentary voice ID>",
  "voices": {
    "jeremy": "<Jeremy Friendly Guy Next Door professional voice ID>",
    "deep-male": "<documentary voice ID>",
    "energetic-male": "<explainer voice ID>",
    "cinematic-male": "<drama voice ID>",
    "calm-female": "<education voice ID>",
    "energetic-female": "<social video voice ID>",
    "suspenseful-male": "<mystery voice ID>"
  }
}
```

Narration uses Eleven v4 with word timestamps. Map `jeremy` to the professional voice for the short-form preset. Confirm the account can generate timed v4 speech before rollout. A catalog lookup only confirms configuration.

ECS injects the full secret into the server as `RENDR_ELEVENLABS_CONFIG`. After restarting, check the public styles and default with `rendr audio voices` while signed in. This reads the configuration without contacting ElevenLabs. The director selects a style from that list for each production. A direct narration call with no style uses the default.

For local development, copy `packages/server/.env.example` to `packages/server/.env` if missing and limit permissions to the owner. `pnpm server` loads that file. Shell variables take precedence. Set `ELEVENLABS_API_KEY` and `RENDR_ELEVENLABS_VOICE_ID` for a single voice. Set the optional `RENDR_ELEVENLABS_VOICES` to the single-line JSON map of styles to IDs from the example. The combined `RENDR_ELEVENLABS_CONFIG` takes precedence over these individual fields. A missing key or default voice disables audio. Keep this file local. Deployment uses the server secret. Use the simulated provider tests in `packages/server/test` to check the flow without spending provider credits.

New clips require enough credits or prepaid balance and a claimed assignment containing the right checkpoint. Rendr pays ElevenLabs and charges the customer for each new clip, in monthly credits on a plan or prepaid dollars without one (`AUDIO_CREDITS` and `AUDIO_CREDIT_MICROS` in `packages/core/src/account/subscriptions.ts`). A failed clip is refunded. The server allows 10 new provider attempts per account per UTC day by default. Set `RENDR_AUDIO_DAILY_LIMIT` on the server to a positive integer to adjust this. Failed calls also count. Identical clips within a production reuse cached results without consuming another attempt. The private result cache and attempt records expire under the seven-day jobs lifecycle. Local takes remain under `~/.rendr/productions/<id>/audio/`.

## Optional MPFB character tools

New GPU image builds attempt to install MPFB 2.0.18 from the official Blender extension archive after verifying the pinned SHA-256. The image build starts a fresh headless Blender and checks that MPFB can create a mesh and bind a default rig. Only a successful check creates `/opt/rendr-mpfb-ready`. Check the setup log for `RENDR_CHECK mpfb=ok`. A failed optional check leaves the basic GPU workflow available, so the minimum image version stays at 2. An existing image gains this feature only after a separate admin image update.

Cloud project steps still start with factory settings and auto-execution disabled. A character script can check the marker, call `addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)` for that process, then import `HumanService` from `bl_ext.user_default.mpfb.services`. Do not save user preferences. The test covers the built-in rig only. Additional asset packs, Rigify and a headless BlenderKit client are not provisioned by this step.

## Releases from GitHub

Production's settings are committed in `production.json`, so `-c config=production` deploys exactly what's live
(`cdk deploy RendrGpu -c config=production`). Every merge to `main` is a release (`.github/workflows/release.yml`):
after the checks pass on `main`, it tags the next version (`packages/cli/scripts/next-version.ts`), applies the
database migrations, checks that rendr's GPU image is new enough (`packages/server/scripts/check-image.ts`; it never
builds one, which costs money), deploys `RendrGpu` with `-c version=<version>`, deploys the website on Vercel, publishes
the rendr command at that version and creates a GitHub release. Pull requests run the same checks
(`.github/workflows/checks.yml`), which `main`'s branch protection requires.

The workflow reaches AWS through the role `rendr-github-deploy` (the `RendrCi` stack): only a job in the repository's
`production` environment can take it, and it can only take CDK's bootstrap roles, read GPU images and publish the rendr
command. Its trust names the repository as GitHub's tokens do: this one is on GitHub's immutable subjects, which name it
by its owner's and its own ids (`githubSubjectPrefix` in `production.json`, the `sub_claim_prefix` of
`gh api repos/Thinking-Sound-Lab/rendr/actions/oidc/customization/sub`). A token that doesn't match is refused with
"Not authorized to perform sts:AssumeRoleWithWebIdentity". Set up once:

1. Deploy `RendrCi` with an admin sign-in (the role can't change itself):
   `pnpm --filter @rendr/infra exec cdk deploy RendrCi -c config=production`.
2. In GitHub, the environment `production`, deployable only from `main`, with:
   - variables `AWS_DEPLOY_ROLE_ARN` (the stack's `DeployRoleArn` output), `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`;
   - secrets `SUPABASE_DB_URL` (the session pooler's URL, password included) and `VERCEL_TOKEN`.
3. Tag the release that's live, so the next is one patch above it (`git tag v0.1.0 && git push origin v0.1.0`).
4. Protect `main`: require the `checks` job.

Each deploy is checked before the next starts: the server's `/health`, the website's footer and the downloads'
`cli/latest` must say the new version. A run that fails stops before the rest; its version is used up, and `Run
workflow` on the release workflow (or the next merge) releases again at the next version. Only `main`'s tip is ever
released, so re-running an older run can't put older code back. Releases run one at a time, and merges that land while
one runs go out together in the next, whose GitHub release lists every pull request since the last version.

## If the first deploy fails

CloudFormation rolls the stack back but keeps the bucket and all three secrets, because they're retained. Their fixed names
then block the next attempt. Before retrying, delete them (first confirm the bucket is empty and the secrets are unused):

```bash
aws s3 rb s3://rendr-data-<account>-us-east-1
aws secretsmanager delete-secret --region us-east-1 --secret-id rendr/supabase-secret-key --force-delete-without-recovery
aws secretsmanager delete-secret --region us-east-1 --secret-id rendr/machine-token-secret --force-delete-without-recovery
aws secretsmanager delete-secret --region us-east-1 --secret-id rendr/elevenlabs --force-delete-without-recovery
```

`cdk destroy` likewise removes everything except these four.

## Cost

These are the fixed monthly costs in us-east-1 at on-demand prices. GPU machines, S3 storage and data transfer are
billed per use on top.

| Item | Per month |
| --- | --- |
| Load balancer: $0.0225/h, plus a little LCU use | ~$17–19 |
| Fargate: 2 tasks × (0.25 vCPU, 0.5 GB, ARM64) | ~$14.50 |
| Public IPv4 at $3.65 each: 2 for the tasks + 1 per load balancer zone | ~$14.60 with two zones ($29.20 with all six) |
| Secrets Manager (3), CloudWatch Logs (30 days), ECR images | ~$1–2 |
| **Total** | **about $47–50** with two zones |

The load balancer and the two tasks alone come to about $32. A single task (`desiredCount: 1`) saves about $11 a month,
but then a crash or a zone outage takes the server down until ECS replaces the task.
