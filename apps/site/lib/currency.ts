import type { Currency } from "@rendr/core/account";

/** The currencies the pages with prices are built in, as their path names them (`app/home/[currency]`). */
export const PAGE_CURRENCIES = ["usd", "inr"] as const;

/** The currency a built page's path segment names. */
export function pageCurrency(segment: string): Currency {
  return segment === "inr" ? "INR" : "USD";
}

/**
 * The prices to show a visitor, on the home page, the pricing page and the dashboard alike: rupees if Vercel places
 * them in India, dollars elsewhere. Only for showing: Dodo decides what a checkout charges, from its billing address.
 * Read only on Vercel, which sets the country header itself; anywhere else a client could write it.
 */
export function visitorCurrency(headers: Pick<Headers, "get">): Currency {
  return process.env.VERCEL && headers.get("x-vercel-ip-country")?.toUpperCase() === "IN" ? "INR" : "USD";
}

/** The home page built for this visitor's currency, which `middleware.ts` serves at "/". */
export function homePath(headers: Pick<Headers, "get">): string {
  return `/home/${visitorCurrency(headers).toLowerCase()}`;
}

/**
 * What middleware.ts does with a request for a page that's built once per currency: serve the visitor's own at "/" and
 * "/pricing", and send the /home/... addresses they're built at back there, so each page has one address. Anything else
 * isn't one of these pages.
 */
export function homeRoute(pathname: string, headers: Pick<Headers, "get">): { rewrite: string } | { redirect: "/" | "/pricing" } | undefined {
  if (pathname === "/") return { rewrite: homePath(headers) };
  if (pathname === "/pricing") return { rewrite: `${homePath(headers)}/pricing` };
  if (pathname === "/pricing/" || /^\/home\/[^/]+\/pricing\/?$/.test(pathname)) return { redirect: "/pricing" };
  if (pathname === "/home" || pathname.startsWith("/home/")) return { redirect: "/" };
  return undefined;
}
