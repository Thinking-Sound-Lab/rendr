export type CloudErrorCode =
  | "not-set-up"
  | "already-set-up"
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
  | "invalid";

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
