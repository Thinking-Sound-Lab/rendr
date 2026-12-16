import { mcpResource } from "@rendr/core/account";
import { siteOrigin } from "../../../lib/site.ts";

export async function GET() {
  return Response.json(mcpResource(await siteOrigin()));
}
