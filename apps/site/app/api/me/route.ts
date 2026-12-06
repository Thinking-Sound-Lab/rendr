import { describeMe } from "@rendr/core/account";

import { accountServices } from "../../../lib/accounts";
import { answer } from "../../../lib/api";

export const dynamic = "force-dynamic";

/** `rendr whoami`: the account behind the key, and its balance. */
export async function GET(request: Request) {
  return answer(request, () => describeMe(accountServices(), request.headers.get("authorization")));
}
