import { isRelease } from "@rendr/core/account";
import { after } from "next/server";

/** Read again after this long, so a release reaches every rendr command within a minute or two. */
const FRESH_MS = 60_000;

let known: { version: string | null; at: number } | undefined;
let reading: Promise<string | null> | undefined;

/**
 * The newest rendr command published: `latest` in the downloads (RENDR_DOWNLOAD_URL), as
 * packages/cli/scripts/release.ts last wrote it. Null before the first release, or while it can't be read.
 */
export async function latestCliVersion(): Promise<string | null> {
  if (known && Date.now() - known.at < FRESH_MS) return known.version;
  return read();
}

/**
 * The newest version as last read, at once, for the header on every API answer: an answer never waits on S3.
 * When it's old, it's read again after the response is sent.
 */
export function latestCliVersionNow(): string | null {
  if (!known || Date.now() - known.at >= FRESH_MS) after(() => read().then(() => undefined));
  return known?.version ?? null;
}

function read(): Promise<string | null> {
  reading ??= (async () => {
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
  })().finally(() => {
    reading = undefined;
  });
  return reading;
}
