import { cookies } from "next/headers";

import { safeNext } from "./next-path.ts";
import { CHECKOUT_NEXT } from "./onboarding.ts";

/** Remembers where the checkout just started goes once it's paid (CHECKOUT_NEXT), for the paywall it returns to. */
export async function rememberCheckout(next: string | undefined): Promise<void> {
  (await cookies()).set(CHECKOUT_NEXT.name, safeNext(next), {
    path: CHECKOUT_NEXT.path, maxAge: CHECKOUT_NEXT.maxAge, httpOnly: true, sameSite: "lax", secure: true,
  });
}
