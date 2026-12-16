import { oauthPost } from "../../../lib/remote-mcp.ts";

export function POST(request: Request) {
  return oauthPost(request, "register");
}
