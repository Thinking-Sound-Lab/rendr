import { subscriptionsEnabled } from "../../../lib/subscriptions.ts";
import { describeMe } from "@rendr/core/account";

import { accountServices } from "../../../lib/accounts";
import { answer } from "../../../lib/api";
import { siteOrigin } from "../../../lib/site";

export const dynamic = "force-dynamic";

/** `rendr whoami`: the account behind the key, its balance, and whether rendr would start a GPU machine for it. */
export async function GET(request: Request) {
  return answer(request, async () => describeMe(accountServices(), request.headers.get("authorization"), await siteOrigin(), subscriptionsEnabled()));
}
