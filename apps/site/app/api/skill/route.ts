import { accountStore } from "../../../lib/accounts.ts";
import { skillAccess, skillAction } from "../../../lib/skill.ts";
import { currentUser } from "../../../lib/user.ts";

/** The static pricing and product pages only need the action, never a receipt, account id or signed link. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await currentUser();
  if (!user) return Response.json({ action: "buy" }, { headers });
  const { state } = await skillAccess(user.id);
  const account = state === "none" ? await accountStore().account(user.id) : undefined;
  return Response.json({ action: skillAction(state, account?.subscription) }, { headers });
}
