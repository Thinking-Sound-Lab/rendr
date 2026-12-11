/*
 * The storage proxy on each GPU machine (cloud/storage-proxy.py, which rendr's image runs as the systemd service
 * rendr-storage-proxy, installed by cloud/bootstrap.sh). Machine programs reach their files at STORAGE_PROXY_ADDRESS
 * with plain HTTP, as `${address}/${key}` with keys like `projects/p-1/scene.blend`. The proxy adds the customer's id
 * (scope.ts) and signs each request to S3 with credentials rendr's server gives this one machine, which reach only that
 * customer's folders. So the programs never hold or see an AWS key, and one customer's machine can't reach another's
 * files whatever runs on it.
 *
 * Contract with packages/server: when it starts a machine, the server puts storagePreamble() at the top of its startup
 * script. That writes STORAGE_ENV_FILE, restarts the proxy and waits until it has credentials. The proxy then asks
 * `${RENDR_SERVER}${MACHINE_CREDENTIALS_PATH}` (POST, `Authorization: Bearer ${RENDR_MACHINE_TOKEN}`) for
 * MachineCredentials, and again before they expire. While it has none it answers 503, never 403 or 404, which machine
 * programs would take for a file that isn't there yet.
 */

export const STORAGE_PROXY_PORT = 8091;
/** What `JobStorage.prepare` answers on rendr's server: the address machines reach their files at. */
export const STORAGE_PROXY_ADDRESS = `http://127.0.0.1:${STORAGE_PROXY_PORT}`;
export const STORAGE_ENV_FILE = "/etc/rendr/storage.env";
export const MACHINE_CREDENTIALS_PATH = "/v1/machine/credentials";

/** What rendr's server answers a machine asking for credentials. */
export interface MachineCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  /** ISO 8601. The proxy asks again 10 minutes before. */
  expiration: string;
  bucket: string;
  region: string;
  /** The customer the machine belongs to: their folder in each top folder. */
  uid: string;
}

const TOKEN = /^[A-Za-z0-9_-]{20,200}$/;
const SERVER = /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/;

/**
 * The lines rendr's server puts at the top of a machine's startup script: they give the proxy its server and this
 * machine's token, then wait (up to 2 minutes) for the proxy to have credentials, so the program after them finds its
 * files from its first request.
 */
export function storagePreamble({ server, token }: { server: string; token: string }): string {
  if (!SERVER.test(server)) throw new Error(`Not a server address for machines: ${server}`);
  if (!TOKEN.test(token)) throw new Error("Not a machine token");
  return [
    "# rendr: this machine's storage (cloud/storage-proxy.py), put here by rendr's server.",
    "install -d -m 700 /etc/rendr",
    `(umask 077 && printf 'RENDR_SERVER=%s\\nRENDR_MACHINE_TOKEN=%s\\n' '${server}' '${token}' > ${STORAGE_ENV_FILE})`,
    "systemctl restart rendr-storage-proxy.service",
    `for _ in $(seq 1 120); do curl -sf ${STORAGE_PROXY_ADDRESS}/ready >/dev/null && break; sleep 1; done`,
    "",
  ].join("\n");
}

/**
 * `script` with the preamble right after its first line (its #! line). A machine with no script of its own (a plain
 * GPU machine) gets one that is only the preamble.
 */
export function withStoragePreamble(script: string | undefined, options: { server: string; token: string }): string {
  const preamble = storagePreamble(options);
  if (!script) return `#!/bin/bash\n${preamble}`;
  const newline = script.indexOf("\n");
  if (!script.startsWith("#!") || newline < 0) throw new Error("A startup script starts with its #! line");
  return `${script.slice(0, newline + 1)}${preamble}${script.slice(newline + 1)}`;
}
