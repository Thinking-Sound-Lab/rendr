import { checkClientVersion, LATEST_HEADER, VERSION_HEADER, type RouteResult } from "@rendr/core/account";

import { latestCliVersionNow } from "./versions";

/**
 * Runs a route of rendr's API, answering JSON, and a message rather than a page when something breaks. A rendr
 * command too old for the server is refused first (except where `refuseOld` is false: what `rendr update` needs);
 * every answer says the newest rendr, so commands can say "Run `rendr update`".
 */
export async function answer(
  request: Request,
  route: () => Promise<RouteResult<unknown>>,
  options: { refuseOld?: boolean } = {},
): Promise<Response> {
  const headers: Record<string, string> = { "cache-control": "no-store" };
  const latest = latestCliVersionNow();
  if (latest) headers[LATEST_HEADER] = latest;
  try {
    const refusal = options.refuseOld === false ? undefined : checkClientVersion(request.headers.get(VERSION_HEADER));
    const result = refusal ?? (await route());
    return Response.json(result.body, { status: result.status, headers });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "rendr's server had a problem. Try again in a minute." }, { status: 500, headers });
  }
}

/** The request's JSON body, or undefined when it has none. */
export async function body(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
