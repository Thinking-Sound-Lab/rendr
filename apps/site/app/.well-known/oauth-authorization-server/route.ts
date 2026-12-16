import { mcpMetadata } from "@rendr/core/account";
import { siteOrigin } from "../../../lib/site.ts";

export async function GET() {
  return Response.json(mcpMetadata(await siteOrigin()));
}
