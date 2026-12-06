import { loadConfig, RendrAccount } from "@rendr/core";

import { sawLatestVersion, VERSION } from "./version.ts";

/** This computer's sign-in to rendr's server: ~/.rendr/credentials.json, or a key in RENDR_API_KEY. */
export function rendrAccount(): RendrAccount {
  return new RendrAccount({
    apiUrl: loadConfig().apiUrl,
    apiKey: process.env.RENDR_API_KEY,
    clientVersion: VERSION,
    onLatestVersion: sawLatestVersion,
  });
}
