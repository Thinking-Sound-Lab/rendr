# packages/infra

The AWS CDK app (`lib/gpu-stack.ts`) for rendr's GPU server, deployed in rendr's own AWS account. It creates:

- the data bucket `rendr-data-<account>-<region>`, which is private, has no bucket policy beyond requiring TLS, and is kept if the stack is deleted;
- the role `rendr-machine-storage`, which issues each machine credentials for its own customer's folders only;
- the secrets `rendr/supabase-secret-key` (you fill it in) and `rendr/machine-token-secret` (generated);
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

   Later deploys leave the value alone. Restart the tasks the same way after changing either secret. If you rotate
   `rendr/machine-token-secret`, machines that are already running stop getting storage credentials.

6. Point DNS at the load balancer with a CNAME from `gpu.rendr.example` to the `LoadBalancerDns` output. Then check:
   `curl https://gpu.rendr.example/health`.

## If the first deploy fails

CloudFormation rolls the stack back but keeps the bucket and both secrets, because they're retained. Their fixed names
then block the next attempt. Before retrying, delete them (the bucket is still empty):

```bash
aws s3 rb s3://rendr-data-<account>-us-east-1
aws secretsmanager delete-secret --region us-east-1 --secret-id rendr/supabase-secret-key --force-delete-without-recovery
aws secretsmanager delete-secret --region us-east-1 --secret-id rendr/machine-token-secret --force-delete-without-recovery
```

`cdk destroy` likewise removes everything except these three.

## Cost

These are the fixed monthly costs in us-east-1 at on-demand prices. GPU machines, S3 storage and data transfer are
billed per use on top.

| Item | Per month |
| --- | --- |
| Load balancer: $0.0225/h, plus a little LCU use | ~$17–19 |
| Fargate: 2 tasks × (0.25 vCPU, 0.5 GB, ARM64) | ~$14.50 |
| Public IPv4 at $3.65 each: 2 for the tasks + 1 per load balancer zone | ~$14.60 with two zones ($29.20 with all six) |
| Secrets Manager (2), CloudWatch Logs (30 days), ECR images | ~$1–2 |
| **Total** | **about $47–50** with two zones |

The load balancer and the two tasks alone come to about $32. A single task (`desiredCount: 1`) saves about $11 a month,
but then a crash or a zone outage takes the server down until ECS replaces the task.
