import { describeVersions } from "@rendr/core/account";

import { answer } from "../../../lib/api";
import { latestCliVersion } from "../../../lib/versions";

export const dynamic = "force-dynamic";

/** `rendr update`: the newest rendr published, and the oldest this server still serves. */
export async function GET(request: Request) {
  // Never refused: a rendr too old for the other routes asks here how to update.
  return answer(request, async () => describeVersions(await latestCliVersion()), { refuseOld: false });
}
