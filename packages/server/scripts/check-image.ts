import { EC2Client } from "@aws-sdk/client-ec2";
import { IMAGE_VERSION, readyImage } from "@rendr/core";
import { Ec2Images } from "@rendr/core/aws";

/*
 * Before a release deploys this server: is there a GPU image it will start machines from? The server starts machines
 * only from a ready image at IMAGE_VERSION or newer, so a release that raised IMAGE_VERSION would refuse every start
 * until the admin made one. Exits 1, changing nothing, when there's none.
 *
 *   AWS_REGION=us-east-1 node packages/server/scripts/check-image.ts
 */

const region = process.env.AWS_REGION ?? "us-east-1";
const images = await new Ec2Images(new EC2Client({ region }), { region }).list();
const image = readyImage(images);
if (!image) {
  const newest = images.find((one) => one.state === "ready");
  process.stderr.write(
    `${newest ? `rendr's GPU image ${newest.id} is version ${newest.version}` : "rendr has no ready GPU image"}, and this release's machines need version ${IMAGE_VERSION}. ` +
      "Make one before deploying it (it isn't done here, since it costs money): `rendr gpu setup --update --yes` with the admin's AWS sign-in, then run the release again.\n",
  );
  process.exit(1);
}
process.stdout.write(`GPU image ${image.id} is version ${image.version}; machines need ${IMAGE_VERSION}.\n`);
