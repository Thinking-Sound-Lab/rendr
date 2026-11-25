import { isRelease } from "@rendr/core/account";

/** Read again after this long, so a release reaches every rendr command within a minute. */
const FRESH_MS = 60_000;

let known: { version: string | null; at: number } | undefined;

/**
 * The newest rendr command published: `latest` in the downloads (RENDR_DOWNLOAD_URL), as
 * packages/cli/scripts/release.ts last wrote it. Null before the first release, or while it can't be read.
 */
export async function latestCliVersion(): Promise<string | null> {
  if (known && Date.now() - known.at < FRESH_MS) return known.version;
  const downloads = process.env.RENDR_DOWNLOAD_URL;
  let version: string | null = null;
  if (downloads) {
    try {
      const response = await fetch(`${downloads.replace(/\/+$/, "")}/latest`, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
      const text = (await response.text()).trim();
      if (response.ok && isRelease(text)) version = text;
    } catch (error) {
      console.error(`Couldn't read the newest rendr version: ${(error as Error).message}`);
    }
  }
  known = { version, at: Date.now() };
  return version;
}
