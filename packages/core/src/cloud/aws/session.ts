import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

import { CloudError } from "../errors.ts";

export interface AwsSettings {
  region: string;
  /** AWS CLI profile; unset uses the default chain. */
  profile?: string;
}

/**
 * Tags on everything rendr creates, so it only ever finds and changes its own resources. On rendr's GPU server,
 * customers' machines also carry their customer (`user`, a Supabase user id) and the launch that started them
 * (`launch`, also EC2's idempotency token, so a retried start can't start a second machine).
 */
export const TAGS = { role: "rendr:role", setup: "rendr:setup", job: "rendr:job", user: "rendr:user", launch: "rendr:launch", imageVersion: "rendr:image-version" } as const;
/** GPU machines, rendr's image and the security group. */
export const GPU_ROLE = "gpu";
export const GPU_NAME = "rendr-gpu";
/** The temporary machine that's set up and saved as the image. */
export const SETUP_ROLE = "gpu-setup";
export const SETUP_NAME = "rendr-gpu-setup";
/** Machines started for a render job, and the job's storage. */
export const JOB_ROLE = "gpu-job";
export const JOB_NAME = "rendr-job";
/** The bucket the website's installer downloads the rendr command from. */
export const DOWNLOADS_ROLE = "downloads";

/** Options shared by every AWS client: the region, and the user's own sign-in (SSO, keys, …). */
export function clientOptions(settings: AwsSettings) {
  return {
    region: settings.region,
    credentials: fromNodeProviderChain(settings.profile ? { profile: settings.profile } : {}),
  };
}

const SIGN_IN_ERRORS = new Set([
  "CredentialsProviderError",
  "TokenProviderError",
  "ExpiredToken",
  "ExpiredTokenException",
  "UnrecognizedClientException",
  "InvalidClientTokenId",
  "AuthFailure",
]);
const PERMISSION_ERRORS = new Set(["UnauthorizedOperation", "AccessDenied", "AccessDeniedException"]);

/** Turns AWS errors people can fix into CloudErrors that say how. Anything else passes through. */
export function explainAwsError(error: unknown, settings: AwsSettings, action: string): unknown {
  const name = (error as { name?: unknown } | null)?.name;
  const message = error instanceof Error ? error.message : String(error);

  if ((typeof name === "string" && SIGN_IN_ERRORS.has(name)) || /\bsso\b|token .*expired|could not load credentials/i.test(message)) {
    const login = settings.profile ? `aws sso login --profile ${settings.profile}` : "aws sso login";
    return new CloudError("sign-in", `Your AWS sign-in has expired or is missing. Run \`${login}\`, then try again.`);
  }
  if (typeof name === "string" && PERMISSION_ERRORS.has(name)) {
    return new CloudError("permission", `Your AWS sign-in isn't allowed to ${action}. Use a profile that can, or ask the account's admin.`);
  }
  if (name === "InsufficientInstanceCapacity") {
    return new CloudError("no-capacity", "AWS has no free GPU machines of this type in this zone right now. Try again in a few minutes.");
  }
  if (name === "VcpuLimitExceeded" || name === "InstanceLimitExceeded") {
    return new CloudError("quota", "Your AWS quota for GPU machines is used up. Stop other GPU machines, or ask AWS for a higher quota.");
  }
  return error;
}

/** Runs one AWS request, explaining errors people can fix. */
export async function call<T>(settings: AwsSettings, action: string, request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw explainAwsError(error, settings, action);
  }
}
