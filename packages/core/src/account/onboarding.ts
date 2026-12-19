/**
 * Where a person heard of rendr: asked once, after their first sign-in, before they choose a plan
 * (apps/site/app/(account)/welcome). The keys are what's stored, in `accounts.heard_from`, whose check in
 * supabase/migrations/*_heard_from.sql lists the same ones: change both together. The labels are what the chips say.
 */
export const HEARD_FROM = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
  google: "Google search",
  other: "Other",
} as const;

export type HeardFrom = keyof typeof HEARD_FROM;

export function isHeardFrom(value: unknown): value is HeardFrom {
  return typeof value === "string" && Object.hasOwn(HEARD_FROM, value);
}
