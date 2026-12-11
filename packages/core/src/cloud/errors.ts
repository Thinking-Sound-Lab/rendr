export type CloudErrorCode =
  | "not-set-up"
  | "already-set-up"
  | "image-outdated"
  | "setup-incomplete"
  | "busy"
  | "sign-in"
  | "permission"
  | "quota"
  | "no-capacity"
  | "no-default-network"
  | "not-offered"
  | "timeout"
  | "scene-not-ready"
  | "no-such-job"
  | "no-such-project"
  | "download-failed"
  | "unreachable"
  | "outdated"
  | "server"
  | "update-failed"
  | "invalid"
  | "balance"
  | "storage-quota"
  | "not-found";

/**
 * A cloud problem the user can act on. The message says what to do, and the CLI, the MCP tools and the
 * app show it as is.
 */
export class CloudError extends Error {
  readonly code: CloudErrorCode;

  constructor(code: CloudErrorCode, message: string) {
    super(message);
    this.name = "CloudError";
    this.code = code;
  }
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `error` with `note` after its message, keeping its code when it's a CloudError. */
export function withNote(error: unknown, note: string): Error {
  const message = `${errorText(error)} ${note}`;
  return error instanceof CloudError ? new CloudError(error.code, message) : new Error(message, { cause: error });
}
