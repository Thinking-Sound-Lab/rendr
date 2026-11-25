import { parseArgs } from "node:util";

import { rendrAccount } from "../account.ts";

export const LOGOUT_HELP = `rendr logout: sign this computer out of rendr

Revokes this computer's key on rendr's server and deletes it from ~/.rendr/credentials.json.

Usage
  rendr logout [--json]

Exit codes: 0 signed out (or wasn't signed in), 1 failed, 2 wrong usage
`;

export async function logoutCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length) {
    process.stdout.write(LOGOUT_HELP);
    return values.help ? 0 : 2;
  }
  const account = rendrAccount();
  const result = await account.logout();
  const text = !result.email
    ? "This computer wasn't signed in to rendr."
    : result.reachedServer
      ? `Signed out ${result.email}, and revoked this computer's key.`
      : `Signed out ${result.email} here, but couldn't reach rendr to revoke this computer's key. Revoke it under "Signed-in devices" at ${new URL("/dashboard", account.apiUrl)}.`;
  process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : `${text}\n`);
  return 0;
}
