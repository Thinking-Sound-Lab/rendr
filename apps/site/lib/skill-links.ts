/** Public pages share these destinations. Only the download route can issue a temporary Dodo link. */
export const SKILL_THANKS = "/product/3d-animation-skill/thanks";
export const SKILL_DOWNLOAD = "/dashboard/skill";
export const BUY_SKILL = "/welcome/plan?buy=skill";
/** Their card beside the plans, which says what's in the purchase. */
export const BUY_CARD = "/pricing#plan-skill";

export const SKILL_LINKS = {
  buy: { label: "Buy the skills", href: BUY_SKILL },
  download: { label: "Download the skills", href: SKILL_DOWNLOAD },
  included: { label: "Included in your plan", href: "/dashboard?tab=mcp#computer" },
  billing: { label: "Check your plan", href: "/dashboard?tab=billing" },
  processing: { label: "Check payment", href: SKILL_THANKS },
  unavailable: { label: "Check purchase", href: SKILL_THANKS },
} as const;

export type SkillAction = keyof typeof SKILL_LINKS;
