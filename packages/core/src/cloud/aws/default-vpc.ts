import {
  CreateSecurityGroupCommand,
  CreateVpcEndpointCommand,
  DescribeInstanceTypeOfferingsCommand,
  DescribeRouteTablesCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcEndpointsCommand,
  DescribeVpcsCommand,
  type EC2Client,
} from "@aws-sdk/client-ec2";

import { CloudError } from "../errors.ts";
import type { DefaultNetwork, Placement } from "../machine.ts";
import { call, GPU_NAME, GPU_ROLE, TAGS, type AwsSettings } from "./session.ts";

/**
 * The region's default VPC, used as it is. rendr adds only a security group with no inbound rules and, for
 * render jobs, an S3 gateway endpoint (free) on the main route table.
 */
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

  async storageRoute(networkId: string): Promise<string> {
    const serviceName = `com.amazonaws.${this.#settings.region}.s3`;
    const [tables, endpoints] = await Promise.all([
      this.#read(() =>
        this.#ec2.send(
          new DescribeRouteTablesCommand({
            Filters: [
              { Name: "vpc-id", Values: [networkId] },
              { Name: "association.main", Values: ["true"] },
            ],
          }),
        ),
      ),
      this.#read(() =>
        this.#ec2.send(
          new DescribeVpcEndpointsCommand({
            Filters: [
              { Name: "vpc-id", Values: [networkId] },
              { Name: "service-name", Values: [serviceName] },
              { Name: "vpc-endpoint-type", Values: ["Gateway"] },
              { Name: "vpc-endpoint-state", Values: ["pending", "available"] },
            ],
          }),
        ),
      ),
    ]);
    const mainTable = tables.RouteTables?.[0]?.RouteTableId;
    if (!mainTable) throw new Error(`The default VPC ${networkId} has no main route table`);
    // A route table takes one S3 endpoint. If one is already there, the machines' traffic goes through it.
    const existing = endpoints.VpcEndpoints?.find((endpoint) => endpoint.RouteTableIds?.includes(mainTable))?.VpcEndpointId;
    if (existing) return existing;

    const created = await call(this.#settings, "create VPC endpoints", () =>
      this.#ec2.send(
        new CreateVpcEndpointCommand({
          VpcEndpointType: "Gateway",
          VpcId: networkId,
          ServiceName: serviceName,
          RouteTableIds: [mainTable],
          TagSpecifications: [
            {
              ResourceType: "vpc-endpoint",
              Tags: [
                { Key: "Name", Value: GPU_NAME },
                { Key: TAGS.role, Value: GPU_ROLE },
              ],
            },
          ],
        }),
      ),
    );
    const id = created.VpcEndpoint?.VpcEndpointId;
    if (!id) throw new Error("AWS created the S3 endpoint but returned no id");
    return id;
  }

  #read<T>(request: () => Promise<T>): Promise<T> {
    return call(this.#settings, "read your VPC settings", request);
  }
}
