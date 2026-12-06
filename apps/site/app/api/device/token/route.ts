import { pollDeviceLogin } from "@rendr/core/account";

import { accountServices } from "../../../../lib/accounts";
import { answer, body } from "../../../../lib/api";

/** `rendr login` asks here whether its sign-in is approved, and gets its key once it is. */
export async function POST(request: Request) {
  return answer(request, async () => pollDeviceLogin(accountServices(), await body(request)));
}
