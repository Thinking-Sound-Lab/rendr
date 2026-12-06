import { revokeOwnKey } from "@rendr/core/account";

import { accountServices } from "../../../lib/accounts";
import { answer } from "../../../lib/api";

/** `rendr logout`: revokes the key it's sent with. */
export async function POST(request: Request) {
  return answer(request, () => revokeOwnKey(accountServices(), request.headers.get("authorization")));
}
