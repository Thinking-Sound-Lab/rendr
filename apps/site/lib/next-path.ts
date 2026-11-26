const HERE = "https://rendr.invalid";

/**
 * Where to go after signing in: a path on this site, never another site. Resolved the way the browser and
 * `new URL` will resolve it (which drop tabs and newlines, so "/\t/evil.example" means //evil.example), then
 * kept only if it stays here.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return "/dashboard";
  let url: URL;
  try {
    url = new URL(next, HERE);
  } catch {
    return "/dashboard";
  }
  return url.origin === HERE ? `${url.pathname}${url.search}${url.hash}` : "/dashboard";
}

/** A query parameter's value. Next.js gives a repeated one as a list: the first counts. */
export function param(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
