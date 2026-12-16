import { formatAudioRates, planSummary } from "@rendr/core/account";
import { parseArgs } from "node:util";

import { rendrAccount } from "../account.ts";

export const WHOAMI_HELP = `rendr whoami: who this computer is signed in to rendr as, and the account's balance

Usage
  rendr whoami [--json]

Exit codes: 0 signed in, 1 not signed in (run \`rendr login\`) or failed, 2 wrong usage
`;

export async function whoamiCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length) {
    process.stdout.write(WHOAMI_HELP);
    return values.help ? 0 : 2;
  }
  const me = await rendrAccount().whoami();
  const plan = planSummary(me);
  // An older server doesn't say whether a GPU can start: say nothing then.
  const low = me.canStart === false ? ` rendr starts a GPU machine with ${me.minimumToStart} or more: top up at ${me.topUpUrl}.` : "";
  const audio = me.audioRates ? ` ${formatAudioRates(me.audioRates)}` : "";
  process.stdout.write(values.json ? `${JSON.stringify(me, null, 2)}\n` : `Signed in to rendr as ${me.email}. ${plan ?? `Balance: ${me.balance}.${low}`}${audio}\n`);
  return 0;
}
