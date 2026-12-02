const HERE = "https://rendr.invalid";

/**
 * Where to go after signing in: a path on this site, never another site. Resolved the way the browser and
 * `new URL` will resolve it (which drop tabs and newlines, so "/\t/evil.example" means //evil.example), then
 * kept only if it stays here. The path it returns is resolved again by the redirect, so it mustn't start with
 * two slashes either: "/.//evil.example" resolves here to the path "//evil.example", which is another site.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next) return "/dashboard";
  let url: URL;
  try {
    url = new URL(next, HERE);
  } catch {
    return "/dashboard";
  }
  const path = `${url.pathname}${url.search}${url.hash}`;
  return url.origin === HERE && !/^\/[/\\]/.test(path) ? path : "/dashboard";
}

/** A query parameter's value. Next.js gives a repeated one as a list: the first counts. */
export function param(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
