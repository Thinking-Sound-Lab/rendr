import {
  CreateSecurityGroupCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcsCommand,
  type EC2Client,
} from "@aws-sdk/client-ec2";

import { CloudError } from "../errors.ts";
import type { DefaultNetwork, Placement } from "../machine.ts";
import { call, GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

/** The region's default VPC, used as it is. rendr adds only a security group with no inbound rules. */
export class DefaultVpc implements DefaultNetwork {
  #ec2: EC2Client;
  #settings: AwsSettings;

  constructor(ec2: EC2Client, settings: AwsSettings) {
    this.#ec2 = ec2;
    this.#settings = settings;
  }

  async placements(machineType: string): Promise<Placement[]> {
    const region = this.#settings.region;
    const vpcs = await this.#read(() =>
      this.#ec2.send(new DescribeVpcsCommand({ Filters: [{ Name: "is-default", Values: ["true"] }] })),
    );
    const vpcId = vpcs.Vpcs?.[0]?.VpcId;
    if (!vpcId) {
      throw new CloudError(
        "no-default-network",
        `There's no default VPC in ${region}. Create it with \`aws ec2 create-default-vpc --region ${region}\`, then try again.`,
      );
    }

    const [offerings, subnets] = await Promise.all([
      this.#read(() =>
        this.#ec2.send(
          new DescribeInstanceTypeOfferingsCommand({
            LocationType: "availability-zone",
            Filters: [{ Name: "instance-type", Values: [machineType] }],
          }),
        ),
      ),
      this.#read(() =>
        this.#ec2.send(
          new DescribeSubnetsCommand({
            Filters: [
              { Name: "vpc-id", Values: [vpcId] },
              { Name: "default-for-az", Values: ["true"] },
            ],
          }),
        ),
      ),
    ]);
    const zones = new Set((offerings.InstanceTypeOfferings ?? []).map((offering) => offering.Location));
    const placements = (subnets.Subnets ?? [])
      .filter((subnet) => subnet.SubnetId && subnet.AvailabilityZone && zones.has(subnet.AvailabilityZone))
      .sort((a, b) => a.AvailabilityZone!.localeCompare(b.AvailabilityZone!))
      .map((subnet) => ({ networkId: vpcId, subnetId: subnet.SubnetId!, zone: subnet.AvailabilityZone! }));
    if (!placements.length) {
      throw new CloudError("not-offered", `AWS doesn't offer ${machineType} in any zone of your default VPC in ${region}.`);
    }
    return placements;
  }

  async findFirewall(networkId: string): Promise<string | undefined> {
    const result = await this.#read(() =>
      this.#ec2.send(
        new DescribeSecurityGroupsCommand({
          Filters: [
            { Name: "vpc-id", Values: [networkId] },
            { Name: "group-name", Values: [GPU_NAME] },
          ],
        }),
      ),
    );
    return result.SecurityGroups?.[0]?.GroupId;
  }

  async createFirewall(networkId: string): Promise<string> {
    // A new security group allows all outgoing traffic and no incoming traffic, which is what we want.
    const result = await call(this.#settings, "create security groups", () =>
      this.#ec2.send(
        new CreateSecurityGroupCommand({
          GroupName: GPU_NAME,
          Description: "rendr GPU machines. No inbound rules: the machines only connect out.",
          VpcId: networkId,
          TagSpecifications: [
            {
              ResourceType: "security-group",
              Tags: [
                { Key: "Name", Value: GPU_NAME },
                { Key: TAGS.role, Value: GPU_ROLE },
              ],
            },
          ],
        }),
      ),
    );
    if (!result.GroupId) throw new Error("AWS created the security group but returned no id");
    return result.GroupId;
  }

  #read<T>(request: () => Promise<T>): Promise<T> {
    return call(this.#settings, "read your VPC settings", request);
  }
}
