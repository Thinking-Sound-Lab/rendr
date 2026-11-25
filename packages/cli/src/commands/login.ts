import { parseArgs } from "node:util";

import { DEVICE_LOGIN_MS, type LoginResult } from "@rendr/core";

import { rendrAccount } from "../account.ts";
import { commandWaitLeft } from "../wait.ts";

export const LOGIN_HELP = `rendr login: sign this computer in to rendr

Opens rendr's sign-in page in the browser, where the person approves it (signing in to the website first if
they need to), and waits up to 90 seconds for that. Without a browser it prints the link at once: show it to
the person, then run \`rendr login\` again to finish. The next \`rendr login\` carries on with the same code.
The key it gets is kept in ~/.rendr/credentials.json, readable only by you.

Usage
  rendr login                 Sign in, or say who's signed in already
  rendr login --wait          Wait until the sign-in is approved or its code runs out (10 minutes)

Options
  --no-browser   Print the link instead of opening the browser
  --json         Print the result as JSON (progress messages go to stderr)

Exit codes: 0 signed in, 1 not approved yet or failed (the message says what to do), 2 wrong usage
`;

export async function loginCommand(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      wait: { type: "boolean", default: false },
      "no-browser": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help || positionals.length) {
    process.stdout.write(LOGIN_HELP);
    return values.help ? 0 : 2;
  }

  const result = await rendrAccount().login({
    waitMs: values.wait ? 2 * DEVICE_LOGIN_MS : commandWaitLeft(),
    waitAfterStart: values.wait,
    openBrowser: !values["no-browser"],
    onProgress: (message) => process.stderr.write(`${message}\n`),
  });
  process.stdout.write(values.json ? `${JSON.stringify(result, null, 2)}\n` : `${formatLogin(result)}\n`);
  return result.status === "signed-in" ? 0 : 1;
}

function formatLogin(result: LoginResult): string {
  if (result.status === "signed-in") {
    return result.already
      ? `Already signed in to rendr as ${result.email}. To use another account, run \`rendr logout\` first.`
      : `Signed in to rendr as ${result.email}.`;
  }
  const page = `${result.verificationUrl} (it shows the code ${result.userCode})`;
  return result.browserOpened
    ? `Not approved yet. The sign-in page opened in the browser; if it didn't, open ${page}. Once it's approved, run \`rendr login\` again.`
    : `Open ${page} and approve the sign-in. Then run \`rendr login\` again to finish.`;
}
