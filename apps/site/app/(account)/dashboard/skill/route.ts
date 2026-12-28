import { skillAccess } from "../../../../lib/skill.ts";
import { SKILL_THANKS } from "../../../../lib/skill-links.ts";
import { currentUser } from "../../../../lib/user.ts";

/** Check again on every click. Dodo's links expire, and the grant may have been revoked since the page loaded. */
export async function GET() {
  const user = await currentUser();
  const access = user && await skillAccess(user.id);
  return new Response(null, {
    status: 303,
    headers: {
      Location: access?.state === "ready" ? access.url : SKILL_THANKS,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
