import { startDeviceLogin } from "@rendr/core/account";

import { accountServices } from "../../../lib/accounts";
import { answer, body } from "../../../lib/api";
import { clientAddress, siteOrigin } from "../../../lib/site";

/** `rendr login` starts a sign-in here. */
export async function POST(request: Request) {
  return answer(request, async () => startDeviceLogin(accountServices(), await body(request), await siteOrigin(), await clientAddress()));
}
