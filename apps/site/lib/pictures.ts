import { readFileSync } from "node:fs";
import { join } from "node:path";

/** How big a JPEG or PNG is, from its first bytes. */
export function sizeOf(file: Buffer): { width: number; height: number } | undefined {
  if (file.length > 24 && file.readUInt32BE(0) === 0x89504e47) return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  if (file.length < 4 || file.readUInt16BE(0) !== 0xffd8) return undefined;
  // A JPEG is a list of segments, each with its length. Its size is in the one that starts the frame.
  for (let at = 2; at + 9 < file.length; at += 2 + file.readUInt16BE(at + 2)) {
    const marker = file[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) };
  }
  return undefined;
}

/** The size of a picture in public/, so its page keeps its place while it loads. Run while the site is built, in apps/site. */
export function pictureSize(path: string): { width: number; height: number } {
  const size = sizeOf(readFileSync(join(process.cwd(), "public", path)));
  if (!size) throw new Error(`public${path} isn't a JPEG or a PNG.`);
  return size;
}
